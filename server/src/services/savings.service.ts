import { z } from 'zod';
import {
  buildSavingsFlows,
  closeGoalOutcome,
  computePlanDueKey,
  goalTarget,
  planSavingsPurchase,
  savingsBalanceOn,
  SavingsPurchaseError,
} from '../../../shared/domain';
import { getSavingsGoalDetail, listSavingsSummaries } from '../../../shared/queries';
import {
  AppState,
  InstallmentPlan,
  Payment,
  SavingsEntry,
  SavingsGoal,
  SavingsGoalDetailPayload,
  SavingsGoalSummary,
  SavingsPurchaseInput,
  SavingsSchedule,
  SavingsScheduleOverride,
} from '../../../shared/types';
import { BadRequestError, NotFoundError } from '../lib/errors';
import { applyPatch, uid, withId } from '../lib/util';
import {
  savingsCloseSchema,
  savingsEntryCreateSchema,
  savingsEntryPatchSchema,
  savingsGoalCreateSchema,
  savingsGoalPatchSchema,
  savingsOverrideSchema,
  savingsPurchaseSchema,
  savingsScheduleCreateSchema,
  savingsSchedulePatchSchema,
} from '../validation/schemas';
import { ServiceContext } from './context';

type Input<S extends z.ZodType> = z.output<S>;

export class SavingsService {
  constructor(private readonly ctx: ServiceContext) {}

  private get m() {
    return this.ctx.models;
  }

  // ---- Goals --------------------------------------------------------------

  list(): SavingsGoalSummary[] {
    return listSavingsSummaries(this.m.loadState(), this.ctx.today());
  }

  get(id: string): SavingsGoalDetailPayload {
    this.requireGoal(id);
    return getSavingsGoalDetail(this.m.loadState(), id, this.ctx.today());
  }

  private requireGoal(id: string): SavingsGoal {
    const g = this.m.savingsGoals.get(id);
    if (!g) throw new NotFoundError('Savings goal');
    return g;
  }

  /** The expense must exist and the parts must belong to it; a goal needs a target or parts. */
  private normalizeGoal(goal: SavingsGoal): SavingsGoal {
    let { expenseId, partIds } = goal;
    if (expenseId && !this.m.expenses.get(expenseId)) throw new BadRequestError('Expense does not exist');
    if (!expenseId) partIds = [];
    for (const pid of partIds) {
      const part = this.m.parts.get(pid);
      if (!part || part.expenseId !== expenseId) throw new BadRequestError('A linked part does not belong to the expense');
    }
    partIds = [...new Set(partIds)];
    const targetSource = goal.kind === 'target' && goal.targetSource === 'parts' && partIds.length > 0 ? 'parts' : 'custom';
    if (goal.kind === 'target' && targetSource === 'custom' && goal.targetAmount <= 0 && !goal.completedAt) {
      throw new BadRequestError('Enter a target amount, or pick parts to save for');
    }
    return {
      ...goal,
      expenseId: expenseId ?? null,
      partIds,
      targetSource,
      targetDate: goal.kind === 'open' ? null : goal.targetDate ?? null,
    };
  }

  createGoal(data: Input<typeof savingsGoalCreateSchema>): SavingsGoal {
    const { startingAmount, ...fields } = data;
    const goal = this.normalizeGoal(withId<SavingsGoal>(fields, uid('sav')));
    this.ctx.db.transaction(() => {
      this.m.savingsGoals.insert(goal);
      if (startingAmount && startingAmount > 0) {
        this.m.savingsEntries.insert({
          id: uid('sent'),
          goalId: goal.id,
          type: 'deposit',
          date: this.ctx.today(),
          amount: startingAmount,
          name: 'Starting balance',
        });
      }
    });
    return this.m.savingsGoals.get(goal.id)!;
  }

  updateGoal(id: string, patch: Input<typeof savingsGoalPatchSchema>): SavingsGoal {
    const updated = this.normalizeGoal(applyPatch(this.requireGoal(id), patch));
    this.m.savingsGoals.update(updated);
    return this.m.savingsGoals.get(id)!;
  }

  /**
   * Deletes the goal with its schedules and entries. Expense payments made from it are kept
   * (they now count as paid in cash), and projection exclusions pointing at it are removed.
   */
  deleteGoal(id: string): void {
    this.requireGoal(id);
    this.ctx.db.transaction(() => {
      const ids = [
        ...this.m.savingsSchedules.list('goal_id = ?', id).map((s) => s.id),
        ...this.m.savingsEntries.list('goal_id = ?', id).map((e) => e.id),
      ];
      for (const sid of ids) {
        this.m.exclusions.deleteWhere(`source_type IN ('savings_schedule', 'savings_entry') AND source_id = ?`, sid);
      }
      this.m.savingsGoals.delete(id); // children cascade; payments.savings_goal_id is SET NULL
    });
  }

  /** Finish a goal by hand: "reached" if the target was saved by then, otherwise "closed". */
  closeGoal(id: string, data: Input<typeof savingsCloseSchema>): SavingsGoal {
    const goal = this.requireGoal(id);
    if (goal.completedAt) throw new BadRequestError('This goal is already finished');
    const state = this.m.loadState();
    const flows = buildSavingsFlows(goal, this.savingsCtx(state), state, this.ctx.today(), data.date);
    const balance = savingsBalanceOn(flows, data.date);
    this.m.savingsGoals.update({
      ...goal,
      completedAt: data.date,
      outcome: closeGoalOutcome(goal, state.parts, balance),
      targetAmount: goalTarget(goal, state.parts) ?? 0,
    });
    return this.m.savingsGoals.get(id)!;
  }

  /** Back to running. A custom target keeps its amount; a parts target follows the parts again. */
  reopenGoal(id: string): SavingsGoal {
    const goal = this.requireGoal(id);
    this.m.savingsGoals.update({ ...goal, completedAt: null, outcome: null });
    return this.m.savingsGoals.get(id)!;
  }

  /** "Mark as bought": pays for the goal's planned parts with its savings, then finishes it. */
  purchase(id: string, data: Input<typeof savingsPurchaseSchema>): SavingsGoal {
    const goal = this.requireGoal(id);
    const state = this.m.loadState();
    let result;
    try {
      result = planSavingsPurchase(
        goal,
        { date: data.date, mode: data.mode, plan: (data.plan ?? undefined) as SavingsPurchaseInput['plan'] },
        this.savingsCtx(state),
        state,
        this.ctx.today()
      );
    } catch (err) {
      if (err instanceof SavingsPurchaseError) throw new BadRequestError(err.message);
      throw err;
    }

    this.ctx.db.transaction(() => {
      for (const part of result.partUpdates) this.m.parts.update(part);
      for (const p of result.payments) this.m.payments.insert(withId<Payment>(p, uid('pay')));

      if (data.mode === 'plan' && data.plan) {
        const plan: InstallmentPlan = {
          ...withId<InstallmentPlan>({ ...data.plan, expenseId: goal.expenseId! }, uid('plan')),
          charges: [],
        };
        this.m.plans.insert(plan);
        for (const a of plan.partAllocations) {
          const part = this.m.parts.get(a.partId);
          if (part) this.m.parts.update({ ...part, paymentMode: 'installment', isPlanned: false });
        }
        if (result.downPaymentFromSavings > 0) {
          this.m.payments.insert({
            id: uid('pay'),
            date: plan.downPaymentDate ?? data.date,
            amount: result.downPaymentFromSavings,
            targetType: 'plan_due',
            targetId: computePlanDueKey(plan.id, 0),
            savingsGoalId: goal.id,
            note: `From savings: ${goal.name}`,
          });
        }
      }
      this.m.savingsGoals.update(result.goalUpdate);
    });
    return this.m.savingsGoals.get(id)!;
  }

  private savingsCtx(state: AppState) {
    return {
      goals: state.savingsGoals,
      schedules: state.savingsSchedules,
      overrides: state.savingsOverrides,
      entries: state.savingsEntries,
    };
  }

  // ---- Schedules ----------------------------------------------------------

  private requireSchedule(id: string): SavingsSchedule {
    const s = this.m.savingsSchedules.get(id);
    if (!s) throw new NotFoundError('Schedule');
    return s;
  }

  createSchedule(data: Input<typeof savingsScheduleCreateSchema>): SavingsSchedule {
    this.requireGoal(data.goalId);
    const sch = withId<SavingsSchedule>(data, uid('ssch'));
    this.m.savingsSchedules.insert(sch);
    return this.m.savingsSchedules.get(sch.id)!;
  }

  updateSchedule(id: string, patch: Input<typeof savingsSchedulePatchSchema>): SavingsSchedule {
    this.m.savingsSchedules.update(applyPatch(this.requireSchedule(id), patch));
    return this.m.savingsSchedules.get(id)!;
  }

  deleteSchedule(id: string): void {
    this.requireSchedule(id);
    this.ctx.db.transaction(() => {
      this.m.exclusions.deleteWhere(`source_type = 'savings_schedule' AND source_id = ?`, id);
      this.m.savingsSchedules.delete(id);
    });
  }

  upsertOverride(data: Input<typeof savingsOverrideSchema>): SavingsScheduleOverride {
    this.requireSchedule(data.scheduleId);
    const ov = data as SavingsScheduleOverride;
    this.m.savingsOverrides.upsert(ov);
    return this.m.savingsOverrides.get(ov.scheduleId, ov.originalDate)!;
  }

  deleteOverride(scheduleId: string, originalDate: string): void {
    if (!this.m.savingsOverrides.delete(scheduleId, originalDate)) throw new NotFoundError('Change');
  }

  // ---- Entries ------------------------------------------------------------

  private requireEntry(id: string): SavingsEntry {
    const e = this.m.savingsEntries.get(id);
    if (!e) throw new NotFoundError('Entry');
    return e;
  }

  createEntry(data: Input<typeof savingsEntryCreateSchema>): SavingsEntry {
    this.requireGoal(data.goalId);
    const entry = withId<SavingsEntry>(data, uid('sent'));
    this.m.savingsEntries.insert(entry);
    return this.m.savingsEntries.get(entry.id)!;
  }

  updateEntry(id: string, patch: Input<typeof savingsEntryPatchSchema>): SavingsEntry {
    this.m.savingsEntries.update(applyPatch(this.requireEntry(id), patch));
    return this.m.savingsEntries.get(id)!;
  }

  deleteEntry(id: string): void {
    this.requireEntry(id);
    this.ctx.db.transaction(() => {
      this.m.exclusions.deleteWhere(`source_type = 'savings_entry' AND source_id = ?`, id);
      this.m.savingsEntries.delete(id);
    });
  }
}
