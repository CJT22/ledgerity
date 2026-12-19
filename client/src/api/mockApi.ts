import {
  buildSavingsFlows,
  closeGoalOutcome,
  computePlanDueKey,
  detachedGoalTarget,
  diffDaysISO,
  goalTarget,
  partAlreadyPaidPayments,
  partKindChangeProblem,
  PaymentDraft,
  planAlreadyPaidPayments,
  planSavingsPurchase,
  planTermShrinkProblem,
  releaseSeriesValues,
  savingsBalanceOn,
  todayISODate,
} from '@shared/domain';
import { buildCalendar, MAX_CALENDAR_DAYS } from '@shared/calendar';
import { createEmptyState, EXPORT_VERSION } from '@shared/defaults';
import { parseIconImageDataUrl, referencedImageIds } from '@shared/icons';
import { buildReview } from '@shared/review';
import { buildSearchIndex } from '@shared/search';
import { applyUndo, diffStates, iconsInPatch, UNDO_WINDOW_MS, UndoPatch } from '@shared/undo';
import {
  buildDashboard,
  buildExpensesCsv,
  buildProjectionCsv,
  checkAffordabilityForState,
  compareProjections,
  getExpenseDetail,
  getIncomeSourceDetail,
  getSavingsGoalDetail,
  listIncomeSummaries,
  listSavingsSummaries,
  listExpenseSummaries,
  runProjectionById,
} from '@shared/queries';
import {
  AffordabilityParams,
  AffordabilityResult,
  AppState,
  BackupInfo,
  BalanceCheckpoint,
  CalendarData,
  DashboardData,
  Expense,
  ExpenseDetailPayload,
  ExpenseSummary,
  IncomeEntry,
  IncomeSchedule,
  IncomeScheduleOverride,
  IncomeSource,
  IncomeSourceDetailPayload,
  IncomeSourceSummary,
  IncomeValuation,
  InstallmentAdvance,
  InstallmentPlan,
  ISODate,
  LinkedExclusion,
  Money,
  OccurrenceOverride,
  Part,
  WithAlreadyPaid,
  Payment,
  PlanCharge,
  Projection,
  ProjectionComparison,
  ProjectionItem,
  ProjectionResult,
  ReviewData,
  SavingsEntry,
  SavingsGoal,
  SavingsGoalDetailPayload,
  SavingsGoalSummary,
  SavingsPurchaseInput,
  SavingsSchedule,
  SavingsScheduleOverride,
  SearchEntry,
  Settings,
  SystemInfo,
  UndoHandle,
} from '@shared/types';
import { ApiClient, SavingsGoalCreate } from './client';
import { createSeedState } from '@shared/seed';

/**
 * Data from before 2.0.0 could mark an occurrence "done" with an actual amount/date.
 * That tracking was removed; the actual values become the occurrence's amount/date.
 */
function migrateLegacyOverrides(list: OccurrenceOverride[] | undefined): OccurrenceOverride[] {
  return (list ?? []).map((raw) => {
    const { status, actualAmount, actualDate, ...ov } = raw as OccurrenceOverride & {
      status?: 'planned' | 'done';
      actualAmount?: number;
      actualDate?: ISODate;
    };
    return status === 'done'
      ? {
          ...ov,
          plannedAmount: actualAmount ?? ov.plannedAmount,
          movedToDate: actualDate ?? ov.movedToDate,
        }
      : ov;
  });
}

const STORAGE_KEY = 'ledgerity_state_v1';
const DELAY_MS = 140;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

/**
 * In-browser demo backend (localStorage). Used by `npm run dev:mock` so the UI can be
 * explored without the server. Reads go through the same shared queries as the server.
 */
class MockApiClient implements ApiClient {
  readonly isPersistent = false;
  private state: AppState;

  constructor() {
    this.state = this.loadState();
  }

  private loadState(): AppState {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AppState;
        // Version 1 (with accounts) is not compatible: re-seed instead.
        // Version 2 still had "done" tracking: fold actual amounts/dates into the occurrence.
        if (parsed && parsed.settings && parsed.version >= 2 && parsed.version <= EXPORT_VERSION) {
          return {
            ...withIncomeDefaults(parsed),
            settings: {
              ...parsed.settings,
              theme: parsed.settings.theme === 'light' ? 'light' : 'dark',
              lanAccess: parsed.settings.lanAccess ?? false,
              setupComplete: parsed.settings.setupComplete ?? true,
              mainProjectionId: parsed.settings.mainProjectionId ?? null,
            },
          };
        }
      }
    } catch {
      // ignore corrupted storage and re-seed
    }
    const seed = createSeedState();
    this.saveState(seed);
    return seed;
  }

  private saveState(state: AppState): void {
    this.state = state;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }

  private async delay(): Promise<void> {
    await sleep(DELAY_MS);
  }

  /** Recent deletes that can still be undone (this tab only, like the server's undo log). */
  private undoLog = new Map<string, { patch: UndoPatch; at: number }>();

  /** Runs a delete and returns a handle to undo it, if it changed anything. */
  private undoable(fn: () => void): UndoHandle | null {
    const before = this.state;
    fn();
    const patch = diffStates(before, this.state);
    if (!patch) return null;
    const ids = referencedImageIds(iconsInPatch(patch));
    const images = (before.iconImages ?? []).filter((img) => ids.has(img.id));
    if (images.length) patch.images = images;
    const now = Date.now();
    for (const [token, entry] of this.undoLog) if (now - entry.at > UNDO_WINDOW_MS) this.undoLog.delete(token);
    const token = uid('undo');
    this.undoLog.set(token, { patch: deepClone(patch), at: now });
    return { token };
  }

  async undo(token: string): Promise<void> {
    await this.delay();
    const entry = this.undoLog.get(token);
    if (!entry || Date.now() - entry.at > UNDO_WINDOW_MS) {
      throw new Error('This can no longer be undone. Deletes can be undone for 10 minutes.');
    }
    const restored = applyUndo(this.state, entry.patch);
    const have = new Set((restored.iconImages ?? []).map((img) => img.id));
    const iconImages = [...(restored.iconImages ?? []), ...(entry.patch.images ?? []).filter((img) => !have.has(img.id))];
    this.saveState({ ...restored, iconImages });
    this.undoLog.delete(token);
  }

  async getCalendar(from: ISODate, to: ISODate): Promise<CalendarData> {
    await this.delay();
    if (to < from || diffDaysISO(to, from) > MAX_CALENDAR_DAYS) throw new Error('Pick a shorter range');
    return deepClone(buildCalendar(this.state, from, to, todayISODate()));
  }

  async getReview(period: string): Promise<ReviewData> {
    await this.delay();
    return deepClone(buildReview(this.state, period, todayISODate()));
  }

  async getSearchIndex(): Promise<SearchEntry[]> {
    await this.delay();
    return deepClone(buildSearchIndex(this.state));
  }

  async getSettings(): Promise<Settings> {
    await this.delay();
    return deepClone(this.state.settings);
  }

  async updateSettings(patch: Partial<Settings>): Promise<Settings> {
    await this.delay();
    if (patch.mainProjectionId && !this.state.projections.some((p) => p.id === patch.mainProjectionId)) {
      throw new Error('That projection does not exist');
    }
    const updated = { ...this.state.settings, ...patch };
    this.saveState({ ...this.state, settings: updated });
    return deepClone(updated);
  }

  async getExpenses(): Promise<ExpenseSummary[]> {
    await this.delay();
    return deepClone(listExpenseSummaries(this.state, todayISODate()));
  }

  async getExpense(id: string): Promise<ExpenseDetailPayload> {
    await this.delay();
    return deepClone(getExpenseDetail(this.state, id, todayISODate()));
  }

  async createExpense(data: Omit<Expense, 'id'>): Promise<Expense> {
    await this.delay();
    const created: Expense = { ...data, id: uid('exp') };
    this.saveState({
      ...this.state,
      expenses: [...this.state.expenses, created],
    });
    return deepClone(created);
  }

  async updateExpense(id: string, patch: Partial<Expense>): Promise<Expense> {
    await this.delay();
    let updated: Expense | null = null;
    const expenses = this.state.expenses.map((e) => {
      if (e.id === id) {
        updated = { ...e, ...patch, id };
        return updated;
      }
      return e;
    });
    if (!updated) throw new Error('Expense not found');
    this.saveState({ ...this.state, expenses });
    return deepClone(updated);
  }

  async deleteExpense(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      const partsToDelete = new Set(
        this.state.parts.filter((p) => p.expenseId === id).map((p) => p.id)
      );
      const plansToDelete = this.state.plans.filter((pl) => pl.expenseId === id);
      const planIds = new Set(plansToDelete.map((pl) => pl.id));
      const chargeIds = new Set<string>();
      const dueKeys = new Set<string>();
      for (const pl of plansToDelete) {
        for (const ch of pl.charges) chargeIds.add(ch.id);
        for (let seq = 0; seq <= pl.termCount; seq++) {
          dueKeys.add(computePlanDueKey(pl.id, seq));
        }
      }

      const payments = this.state.payments.filter((p) => {
        if (p.targetType === 'part' || p.targetType === 'recurring_occurrence') {
          return !partsToDelete.has(p.targetId);
        }
        if (p.targetType === 'plan_due') {
          return !dueKeys.has(p.targetId) && !planIds.has(p.targetId);
        }
        if (p.targetType === 'plan_charge') {
          return !chargeIds.has(p.targetId);
        }
        return true;
      });

      this.saveState({
        ...this.state,
        expenses: this.state.expenses.filter((e) => e.id !== id),
        parts: this.state.parts.filter((p) => p.expenseId !== id),
        plans: this.state.plans.filter((pl) => pl.expenseId !== id),
        advances: this.state.advances.filter((a) => !planIds.has(a.planId)),
        payments,
        // Goals saving for it keep their savings, with the target they had
        savingsGoals: this.state.savingsGoals.map((g) =>
          g.expenseId === id
            ? { ...g, ...detachedGoalTarget(g, this.state.parts), expenseId: null, partIds: [] }
            : g
        ),
      });
    });
  }

  /** "Already paid" payments for a part or plan, as the server works them out. */
  private alreadyPaidDrafts(result: { payments: PaymentDraft[]; problem: string | null }): Payment[] {
    if (result.problem) throw new Error(result.problem);
    return result.payments.map((d) => ({ ...d, id: uid('pay') }));
  }

  async createPart(data: WithAlreadyPaid<Omit<Part, 'id'>>): Promise<Part> {
    await this.delay();
    const { alreadyPaid, ...fields } = data;
    const part: Part = { ...fields, id: uid('part') };
    const paid = alreadyPaid
      ? this.alreadyPaidDrafts(partAlreadyPaidPayments(part, this.state.payments, alreadyPaid))
      : [];
    this.saveState({
      ...this.state,
      parts: [...this.state.parts, part],
      payments: [...this.state.payments, ...paid],
    });
    return deepClone(part);
  }

  async updatePart(id: string, patch: WithAlreadyPaid<Partial<Part>>): Promise<Part> {
    await this.delay();
    const existing = this.state.parts.find((p) => p.id === id);
    if (!existing) throw new Error('Part not found');
    const { alreadyPaid, ...fields } = patch;
    const updated: Part = { ...existing, ...fields, id, expenseId: existing.expenseId };
    const kindProblem = partKindChangeProblem(existing, updated.kind, this.state.plans, this.state.payments);
    if (kindProblem) throw new Error(kindProblem);
    const paid = alreadyPaid
      ? this.alreadyPaidDrafts(partAlreadyPaidPayments(updated, this.state.payments, alreadyPaid))
      : [];
    const parts = this.state.parts.map((p) => (p.id === id ? updated : p));
    this.saveState({ ...this.state, parts, payments: [...this.state.payments, ...paid] });
    return deepClone(updated);
  }

  async deletePart(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      const plans = this.state.plans.map((pl) => ({
        ...pl,
        partAllocations: pl.partAllocations.filter((a) => a.partId !== id),
      }));
      const payments = this.state.payments.filter(
        (p) => !((p.targetType === 'part' || p.targetType === 'recurring_occurrence') && p.targetId === id)
      );
      const savingsGoals = this.state.savingsGoals.map((g) => {
        if (!g.partIds.includes(id)) return g;
        const partIds = g.partIds.filter((pid) => pid !== id);
        return { ...g, ...(partIds.length === 0 ? detachedGoalTarget(g, this.state.parts) : {}), partIds };
      });
      this.saveState({
        ...this.state,
        parts: this.state.parts.filter((p) => p.id !== id),
        plans,
        payments,
        savingsGoals,
      });
    });
  }

  async createInstallmentPlan(
    data: WithAlreadyPaid<Omit<InstallmentPlan, 'id' | 'charges'>>
  ): Promise<InstallmentPlan> {
    await this.delay();
    const { alreadyPaid, ...fields } = data;
    const created: InstallmentPlan = { ...fields, id: uid('plan'), charges: [] };
    const paid = alreadyPaid
      ? this.alreadyPaidDrafts(planAlreadyPaidPayments(created, this.state.payments, alreadyPaid.date))
      : [];
    // Mark covered parts as paymentMode = 'installment' and not planned
    const coveredIds = new Set(created.partAllocations.map((a) => a.partId));
    const parts = this.state.parts.map((p) =>
      coveredIds.has(p.id) ? { ...p, paymentMode: 'installment' as const, isPlanned: false } : p
    );
    this.saveState({
      ...this.state,
      parts,
      plans: [...this.state.plans, created],
      payments: [...this.state.payments, ...paid],
    });
    return deepClone(created);
  }

  async updateInstallmentPlan(
    id: string,
    patch: WithAlreadyPaid<Partial<InstallmentPlan>>
  ): Promise<InstallmentPlan> {
    await this.delay();
    const existing = this.state.plans.find((pl) => pl.id === id);
    if (!existing) throw new Error('Installment plan not found');
    const { alreadyPaid, ...fields } = patch;
    const updated: InstallmentPlan = { ...existing, ...fields, id, expenseId: existing.expenseId };
    const termProblem = planTermShrinkProblem(existing, updated.termCount, this.state.payments);
    if (termProblem) throw new Error(termProblem);
    const paid = alreadyPaid
      ? this.alreadyPaidDrafts(planAlreadyPaidPayments(updated, this.state.payments, alreadyPaid.date))
      : [];
    const plans = this.state.plans.map((pl) => (pl.id === id ? updated : pl));
    this.saveState({ ...this.state, plans, payments: [...this.state.payments, ...paid] });
    return deepClone(updated);
  }

  async deleteInstallmentPlan(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      const plan = this.state.plans.find((pl) => pl.id === id);
      const dueKeys = new Set<string>();
      const chargeIds = new Set<string>();
      if (plan) {
        for (let seq = 0; seq <= plan.termCount; seq++) dueKeys.add(computePlanDueKey(plan.id, seq));
        for (const ch of plan.charges) chargeIds.add(ch.id);
      }
      this.saveState({
        ...this.state,
        plans: this.state.plans.filter((pl) => pl.id !== id),
        advances: this.state.advances.filter((a) => a.planId !== id),
        payments: this.state.payments.filter(
          (p) =>
            !(p.targetType === 'plan_due' && (dueKeys.has(p.targetId) || p.targetId === id)) &&
            !(p.targetType === 'plan_charge' && chargeIds.has(p.targetId))
        ),
      });
    });
  }

  async addPlanCharge(planId: string, charge: Omit<PlanCharge, 'id'>): Promise<InstallmentPlan> {
    await this.delay();
    const newCharge: PlanCharge = { ...charge, id: uid('chg') };
    let updated: InstallmentPlan | null = null;
    const plans = this.state.plans.map((pl) => {
      if (pl.id === planId) {
        updated = { ...pl, charges: [...pl.charges, newCharge] };
        return updated;
      }
      return pl;
    });
    if (!updated) throw new Error('Plan not found');
    this.saveState({ ...this.state, plans });
    return deepClone(updated);
  }

  async deletePlanCharge(planId: string, chargeId: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      let updated: InstallmentPlan | null = null;
      const plans = this.state.plans.map((pl) => {
        if (pl.id === planId) {
          updated = { ...pl, charges: pl.charges.filter((c) => c.id !== chargeId) };
          return updated;
        }
        return pl;
      });
      if (!updated) throw new Error('Plan not found');
      this.saveState({
        ...this.state,
        plans,
        payments: this.state.payments.filter(
          (p) => !(p.targetType === 'plan_charge' && p.targetId === chargeId)
        ),
      });
    });
  }

  async logPayment(data: Omit<Payment, 'id'>): Promise<Payment> {
    await this.delay();
    const created: Payment = { ...data, id: uid('pay') };
    this.saveState({
      ...this.state,
      payments: [...this.state.payments, created],
    });
    return deepClone(created);
  }

  async updatePayment(id: string, patch: Partial<Payment>): Promise<Payment> {
    await this.delay();
    let updated: Payment | null = null;
    const payments = this.state.payments.map((p) => {
      if (p.id === id) {
        updated = { ...p, ...patch, id };
        return updated;
      }
      return p;
    });
    if (!updated) throw new Error('Payment not found');
    this.saveState({ ...this.state, payments });
    return deepClone(updated);
  }

  async deletePayment(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      this.saveState({
        ...this.state,
        payments: this.state.payments.filter((p) => p.id !== id),
      });
    });
  }

  private runProjectionSync(id: string): ProjectionResult {
    return runProjectionById(this.state, id, todayISODate());
  }

  // ---- Income ---------------------------------------------------------------

  async getIncomeSources(): Promise<IncomeSourceSummary[]> {
    await this.delay();
    return deepClone(listIncomeSummaries(this.state, todayISODate()));
  }

  async getIncomeSource(id: string): Promise<IncomeSourceDetailPayload> {
    await this.delay();
    return deepClone(getIncomeSourceDetail(this.state, id, todayISODate()));
  }

  async createIncomeSource(data: Omit<IncomeSource, 'id'>): Promise<IncomeSource> {
    await this.delay();
    const created: IncomeSource = { ...data, id: uid('inc') };
    this.saveState({ ...this.state, incomeSources: [...this.state.incomeSources, created] });
    return deepClone(created);
  }

  async updateIncomeSource(id: string, patch: Partial<IncomeSource>): Promise<IncomeSource> {
    await this.delay();
    const found = this.state.incomeSources.find((s) => s.id === id);
    if (!found) throw new Error('Income source not found');
    const updated: IncomeSource = { ...found, ...patch, id };
    this.saveState({
      ...this.state,
      incomeSources: this.state.incomeSources.map((s) => (s.id === id ? updated : s)),
    });
    return deepClone(updated);
  }

  async deleteIncomeSource(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      const scheduleIds = new Set(this.state.incomeSchedules.filter((s) => s.sourceId === id).map((s) => s.id));
      const entryIds = new Set(this.state.incomeEntries.filter((e) => e.sourceId === id).map((e) => e.id));
      this.saveState({
        ...this.state,
        incomeSources: this.state.incomeSources.filter((s) => s.id !== id),
        incomeSchedules: this.state.incomeSchedules.filter((s) => s.sourceId !== id),
        incomeOverrides: this.state.incomeOverrides.filter((o) => !scheduleIds.has(o.scheduleId)),
        incomeEntries: this.state.incomeEntries.filter((e) => e.sourceId !== id),
        incomeValuations: this.state.incomeValuations.filter((v) => v.sourceId !== id),
        expenses: this.state.expenses.map((e) => (e.incomeSourceId === id ? { ...e, incomeSourceId: null } : e)),
        exclusions: this.state.exclusions.filter(
          (x) =>
            !(x.sourceType === 'income_schedule' && scheduleIds.has(x.sourceId)) &&
            !(x.sourceType === 'income_entry' && entryIds.has(x.sourceId))
        ),
      });
    });
  }

  async createIncomeSchedule(data: Omit<IncomeSchedule, 'id'>): Promise<IncomeSchedule> {
    await this.delay();
    const created: IncomeSchedule = withCategory({ ...data, id: uid('isch') });
    this.saveState({ ...this.state, incomeSchedules: [...this.state.incomeSchedules, created] });
    return deepClone(created);
  }

  async updateIncomeSchedule(id: string, patch: Partial<IncomeSchedule>): Promise<IncomeSchedule> {
    await this.delay();
    const found = this.state.incomeSchedules.find((s) => s.id === id);
    if (!found) throw new Error('Schedule not found');
    const updated = withCategory({ ...found, ...patch, id, sourceId: found.sourceId });
    this.saveState({
      ...this.state,
      incomeSchedules: this.state.incomeSchedules.map((s) => (s.id === id ? updated : s)),
    });
    return deepClone(updated);
  }

  async deleteIncomeSchedule(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      this.saveState({
        ...this.state,
        incomeSchedules: this.state.incomeSchedules.filter((s) => s.id !== id),
        incomeOverrides: this.state.incomeOverrides.filter((o) => o.scheduleId !== id),
        exclusions: this.state.exclusions.filter((x) => !(x.sourceType === 'income_schedule' && x.sourceId === id)),
      });
    });
  }

  async upsertIncomeOverride(override: IncomeScheduleOverride): Promise<IncomeScheduleOverride> {
    await this.delay();
    const others = this.state.incomeOverrides.filter(
      (o) => !(o.scheduleId === override.scheduleId && o.originalDate === override.originalDate)
    );
    this.saveState({ ...this.state, incomeOverrides: [...others, override] });
    return deepClone(override);
  }

  async deleteIncomeOverride(scheduleId: string, originalDate: ISODate): Promise<void> {
    await this.delay();
    this.saveState({
      ...this.state,
      incomeOverrides: this.state.incomeOverrides.filter(
        (o) => !(o.scheduleId === scheduleId && o.originalDate === originalDate)
      ),
    });
  }

  async createIncomeEntry(data: Omit<IncomeEntry, 'id'>): Promise<IncomeEntry> {
    await this.delay();
    const created: IncomeEntry = withCategory({ ...data, id: uid('ient') });
    this.saveState({ ...this.state, incomeEntries: [...this.state.incomeEntries, created] });
    return deepClone(created);
  }

  async updateIncomeEntry(id: string, patch: Partial<IncomeEntry>): Promise<IncomeEntry> {
    await this.delay();
    const found = this.state.incomeEntries.find((e) => e.id === id);
    if (!found) throw new Error('Entry not found');
    const updated = withCategory({ ...found, ...patch, id, sourceId: found.sourceId });
    this.saveState({
      ...this.state,
      incomeEntries: this.state.incomeEntries.map((e) => (e.id === id ? updated : e)),
    });
    return deepClone(updated);
  }

  async deleteIncomeEntry(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      this.saveState({
        ...this.state,
        incomeEntries: this.state.incomeEntries.filter((e) => e.id !== id),
        exclusions: this.state.exclusions.filter((x) => !(x.sourceType === 'income_entry' && x.sourceId === id)),
      });
    });
  }

  async createIncomeValuation(data: Omit<IncomeValuation, 'id'>): Promise<IncomeValuation> {
    await this.delay();
    const created: IncomeValuation = { ...data, id: uid('ival') };
    this.saveState({ ...this.state, incomeValuations: [...this.state.incomeValuations, created] });
    return deepClone(created);
  }

  async updateIncomeValuation(id: string, patch: Partial<IncomeValuation>): Promise<IncomeValuation> {
    await this.delay();
    const found = this.state.incomeValuations.find((v) => v.id === id);
    if (!found) throw new Error('Value update not found');
    const updated: IncomeValuation = { ...found, ...patch, id, sourceId: found.sourceId };
    this.saveState({
      ...this.state,
      incomeValuations: this.state.incomeValuations.map((v) => (v.id === id ? updated : v)),
    });
    return deepClone(updated);
  }

  async deleteIncomeValuation(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      this.saveState({ ...this.state, incomeValuations: this.state.incomeValuations.filter((v) => v.id !== id) });
    });
  }

  // ---- Savings --------------------------------------------------------------

  private requireGoal(id: string): SavingsGoal {
    const g = this.state.savingsGoals.find((x) => x.id === id);
    if (!g) throw new Error('Savings goal not found');
    return g;
  }

  private savingsCtx() {
    const s = this.state;
    return { goals: s.savingsGoals, schedules: s.savingsSchedules, overrides: s.savingsOverrides, entries: s.savingsEntries };
  }

  private replaceGoal(goal: SavingsGoal): SavingsGoal {
    this.saveState({ ...this.state, savingsGoals: this.state.savingsGoals.map((g) => (g.id === goal.id ? goal : g)) });
    return deepClone(goal);
  }

  /** Same rules as the server: a parts target needs parts, otherwise it is a custom amount. */
  private normalizeGoal(goal: SavingsGoal): SavingsGoal {
    const partIds = goal.expenseId ? [...new Set(goal.partIds)] : [];
    const targetSource = goal.kind === 'target' && goal.targetSource === 'parts' && partIds.length > 0 ? 'parts' : 'custom';
    if (goal.kind === 'target' && targetSource === 'custom' && goal.targetAmount <= 0 && !goal.completedAt) {
      throw new Error('Enter a target amount, or pick parts to save for');
    }
    return { ...goal, expenseId: goal.expenseId ?? null, partIds, targetSource, targetDate: goal.kind === 'open' ? null : goal.targetDate ?? null };
  }

  async getSavingsGoals(): Promise<SavingsGoalSummary[]> {
    await this.delay();
    return deepClone(listSavingsSummaries(this.state, todayISODate()));
  }

  async getSavingsGoal(id: string): Promise<SavingsGoalDetailPayload> {
    await this.delay();
    return deepClone(getSavingsGoalDetail(this.state, id, todayISODate()));
  }

  async createSavingsGoal(data: SavingsGoalCreate): Promise<SavingsGoal> {
    await this.delay();
    const { startingAmount, ...fields } = data;
    const created = this.normalizeGoal({ ...fields, id: uid('sav') });
    const entries: SavingsEntry[] =
      startingAmount && startingAmount > 0
        ? [{ id: uid('sent'), goalId: created.id, type: 'deposit', date: todayISODate(), amount: startingAmount, name: 'Starting balance' }]
        : [];
    this.saveState({
      ...this.state,
      savingsGoals: [...this.state.savingsGoals, created],
      savingsEntries: [...this.state.savingsEntries, ...entries],
    });
    return deepClone(created);
  }

  async updateSavingsGoal(id: string, patch: Partial<SavingsGoal>): Promise<SavingsGoal> {
    await this.delay();
    return this.replaceGoal(this.normalizeGoal({ ...this.requireGoal(id), ...patch, id }));
  }

  async deleteSavingsGoal(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      const scheduleIds = new Set(this.state.savingsSchedules.filter((s) => s.goalId === id).map((s) => s.id));
      const entryIds = new Set(this.state.savingsEntries.filter((e) => e.goalId === id).map((e) => e.id));
      this.saveState({
        ...this.state,
        savingsGoals: this.state.savingsGoals.filter((g) => g.id !== id),
        savingsSchedules: this.state.savingsSchedules.filter((s) => s.goalId !== id),
        savingsOverrides: this.state.savingsOverrides.filter((o) => !scheduleIds.has(o.scheduleId)),
        savingsEntries: this.state.savingsEntries.filter((e) => e.goalId !== id),
        payments: this.state.payments.map((p) => (p.savingsGoalId === id ? { ...p, savingsGoalId: null } : p)),
        exclusions: this.state.exclusions.filter(
          (x) =>
            !(x.sourceType === 'savings_schedule' && scheduleIds.has(x.sourceId)) &&
            !(x.sourceType === 'savings_entry' && entryIds.has(x.sourceId))
        ),
      });
    });
  }

  async closeSavingsGoal(id: string, date: ISODate): Promise<SavingsGoal> {
    await this.delay();
    const goal = this.requireGoal(id);
    if (goal.completedAt) throw new Error('This goal is already finished');
    const flows = buildSavingsFlows(goal, this.savingsCtx(), this.state, todayISODate(), date);
    return this.replaceGoal({
      ...goal,
      completedAt: date,
      outcome: closeGoalOutcome(goal, this.state.parts, savingsBalanceOn(flows, date)),
      targetAmount: goalTarget(goal, this.state.parts) ?? 0,
    });
  }

  async reopenSavingsGoal(id: string): Promise<SavingsGoal> {
    await this.delay();
    return this.replaceGoal({ ...this.requireGoal(id), completedAt: null, outcome: null });
  }

  async purchaseWithSavings(id: string, input: SavingsPurchaseInput): Promise<SavingsGoal> {
    await this.delay();
    const goal = this.requireGoal(id);
    const result = planSavingsPurchase(goal, input, this.savingsCtx(), this.state, todayISODate());
    const updatedParts = new Map(result.partUpdates.map((p) => [p.id, p]));
    let parts = this.state.parts.map((p) => updatedParts.get(p.id) ?? p);
    const payments: Payment[] = [...this.state.payments, ...result.payments.map((p) => ({ ...p, id: uid('pay') }))];
    let plans = this.state.plans;
    if (input.mode === 'plan' && input.plan) {
      const plan: InstallmentPlan = { ...input.plan, expenseId: goal.expenseId!, id: uid('plan'), charges: [] };
      plans = [...plans, plan];
      const covered = new Set(plan.partAllocations.map((a) => a.partId));
      parts = parts.map((p) => (covered.has(p.id) ? { ...p, paymentMode: 'installment' as const, isPlanned: false } : p));
      if (result.downPaymentFromSavings > 0) {
        payments.push({
          id: uid('pay'),
          date: plan.downPaymentDate ?? input.date,
          amount: result.downPaymentFromSavings,
          targetType: 'plan_due',
          targetId: computePlanDueKey(plan.id, 0),
          savingsGoalId: goal.id,
          note: `From savings: ${goal.name}`,
        });
      }
    }
    this.saveState({
      ...this.state,
      parts,
      plans,
      payments,
      savingsGoals: this.state.savingsGoals.map((g) => (g.id === id ? result.goalUpdate : g)),
    });
    return deepClone(result.goalUpdate);
  }

  async createSavingsSchedule(data: Omit<SavingsSchedule, 'id'>): Promise<SavingsSchedule> {
    await this.delay();
    this.requireGoal(data.goalId);
    const created: SavingsSchedule = { ...data, id: uid('ssch') };
    this.saveState({ ...this.state, savingsSchedules: [...this.state.savingsSchedules, created] });
    return deepClone(created);
  }

  async updateSavingsSchedule(id: string, patch: Partial<SavingsSchedule>): Promise<SavingsSchedule> {
    await this.delay();
    const found = this.state.savingsSchedules.find((s) => s.id === id);
    if (!found) throw new Error('Schedule not found');
    const updated: SavingsSchedule = { ...found, ...patch, id, goalId: found.goalId };
    this.saveState({ ...this.state, savingsSchedules: this.state.savingsSchedules.map((s) => (s.id === id ? updated : s)) });
    return deepClone(updated);
  }

  async deleteSavingsSchedule(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      this.saveState({
        ...this.state,
        savingsSchedules: this.state.savingsSchedules.filter((s) => s.id !== id),
        savingsOverrides: this.state.savingsOverrides.filter((o) => o.scheduleId !== id),
        exclusions: this.state.exclusions.filter((x) => !(x.sourceType === 'savings_schedule' && x.sourceId === id)),
      });
    });
  }

  async upsertSavingsOverride(override: SavingsScheduleOverride): Promise<SavingsScheduleOverride> {
    await this.delay();
    const others = this.state.savingsOverrides.filter(
      (o) => !(o.scheduleId === override.scheduleId && o.originalDate === override.originalDate)
    );
    this.saveState({ ...this.state, savingsOverrides: [...others, override] });
    return deepClone(override);
  }

  async deleteSavingsOverride(scheduleId: string, originalDate: ISODate): Promise<void> {
    await this.delay();
    this.saveState({
      ...this.state,
      savingsOverrides: this.state.savingsOverrides.filter(
        (o) => !(o.scheduleId === scheduleId && o.originalDate === originalDate)
      ),
    });
  }

  async createSavingsEntry(data: Omit<SavingsEntry, 'id'>): Promise<SavingsEntry> {
    await this.delay();
    this.requireGoal(data.goalId);
    const created: SavingsEntry = { ...data, id: uid('sent') };
    this.saveState({ ...this.state, savingsEntries: [...this.state.savingsEntries, created] });
    return deepClone(created);
  }

  async updateSavingsEntry(id: string, patch: Partial<SavingsEntry>): Promise<SavingsEntry> {
    await this.delay();
    const found = this.state.savingsEntries.find((e) => e.id === id);
    if (!found) throw new Error('Entry not found');
    const updated: SavingsEntry = { ...found, ...patch, id, goalId: found.goalId };
    this.saveState({ ...this.state, savingsEntries: this.state.savingsEntries.map((e) => (e.id === id ? updated : e)) });
    return deepClone(updated);
  }

  async deleteSavingsEntry(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      this.saveState({
        ...this.state,
        savingsEntries: this.state.savingsEntries.filter((e) => e.id !== id),
        exclusions: this.state.exclusions.filter((x) => !(x.sourceType === 'savings_entry' && x.sourceId === id)),
      });
    });
  }

  async getProjections(): Promise<ProjectionResult[]> {
    await this.delay();
    return this.state.projections.map((p) => deepClone(this.runProjectionSync(p.id)));
  }

  async getProjection(id: string): Promise<Projection> {
    await this.delay();
    const proj = this.state.projections.find((p) => p.id === id);
    if (!proj) throw new Error('Projection not found');
    return deepClone(proj);
  }

  async runProjection(id: string): Promise<ProjectionResult> {
    await this.delay();
    return deepClone(this.runProjectionSync(id));
  }

  async createProjection(data: Omit<Projection, 'id'>): Promise<Projection> {
    await this.delay();
    const created: Projection = { ...data, id: uid('proj') };
    this.saveState({
      ...this.state,
      projections: [...this.state.projections, created],
    });
    return deepClone(created);
  }

  async updateProjection(id: string, patch: Partial<Projection>): Promise<Projection> {
    await this.delay();
    let updated: Projection | null = null;
    const projections = this.state.projections.map((p) => {
      if (p.id === id) {
        updated = { ...p, ...patch, id };
        return updated;
      }
      return p;
    });
    if (!updated) throw new Error('Projection not found');
    this.saveState({ ...this.state, projections });
    return deepClone(updated);
  }

  async deleteProjection(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      const itemIds = new Set(
        this.state.projectionItems.filter((it) => it.projectionId === id).map((it) => it.id)
      );
      this.saveState({
        ...this.state,
        projections: this.state.projections
          .filter((p) => p.id !== id)
          .map((p) => (p.parentProjectionId === id ? { ...p, parentProjectionId: null } : p)),
        projectionItems: this.state.projectionItems.filter((it) => it.projectionId !== id),
        overrides: this.state.overrides.filter((ov) => !itemIds.has(ov.itemId)),
        exclusions: this.state.exclusions.filter((ex) => ex.projectionId !== id),
        checkpoints: this.state.checkpoints.filter((cp) => cp.projectionId !== id),
        advances: this.state.advances.filter((a) => a.projectionId !== id),
      });
    });
  }

  async duplicateProjection(id: string, newName?: string): Promise<Projection> {
    await this.delay();
    const src = this.state.projections.find((p) => p.id === id);
    if (!src) throw new Error('Projection not found');

    const newProjId = uid('proj');
    const duplicated: Projection = {
      ...deepClone(src),
      id: newProjId,
      name: newName?.trim() || `${src.name} (Scenario)`,
      parentProjectionId: src.id,
    };

    const itemMap = new Map<string, string>();
    const newItems: ProjectionItem[] = this.state.projectionItems
      .filter((it) => it.projectionId === id)
      .map((it) => {
        const newItemId = uid('item');
        itemMap.set(it.id, newItemId);
        return {
          ...deepClone(it),
          id: newItemId,
          projectionId: newProjId,
        };
      });

    const newOverrides: OccurrenceOverride[] = this.state.overrides
      .filter((ov) => itemMap.has(ov.itemId))
      .map((ov) => ({
        ...deepClone(ov),
        itemId: itemMap.get(ov.itemId)!,
      }));

    const newExclusions: LinkedExclusion[] = this.state.exclusions
      .filter((ex) => ex.projectionId === id)
      .map((ex) => ({
        ...deepClone(ex),
        projectionId: newProjId,
      }));

    const newCheckpoints: BalanceCheckpoint[] = this.state.checkpoints
      .filter((cp) => cp.projectionId === id)
      .map((cp) => ({
        ...deepClone(cp),
        id: uid('cp'),
        projectionId: newProjId,
      }));

    const newAdvances: InstallmentAdvance[] = this.state.advances
      .filter((a) => a.projectionId === id)
      .map((a) => ({ ...deepClone(a), id: uid('adv'), projectionId: newProjId }));

    this.saveState({
      ...this.state,
      advances: [...this.state.advances, ...newAdvances],
      projections: [...this.state.projections, duplicated],
      projectionItems: [...this.state.projectionItems, ...newItems],
      overrides: [...this.state.overrides, ...newOverrides],
      exclusions: [...this.state.exclusions, ...newExclusions],
      checkpoints: [...this.state.checkpoints, ...newCheckpoints],
    });

    return deepClone(duplicated);
  }

  async compareProjections(ids: string[]): Promise<ProjectionComparison> {
    await this.delay();
    return deepClone(compareProjections(this.state, ids, todayISODate()));
  }

  async checkAffordability(params: AffordabilityParams): Promise<AffordabilityResult> {
    await this.delay();
    return checkAffordabilityForState(this.state, params, todayISODate());
  }

  async createProjectionItem(data: Omit<ProjectionItem, 'id'>): Promise<ProjectionItem> {
    await this.delay();
    const created: ProjectionItem = { ...data, id: uid('item') };
    this.saveState({
      ...this.state,
      projectionItems: [...this.state.projectionItems, created],
    });
    return deepClone(created);
  }

  async updateProjectionItem(
    id: string,
    patch: Partial<ProjectionItem>
  ): Promise<ProjectionItem> {
    await this.delay();
    let updated: ProjectionItem | null = null;
    const projectionItems = this.state.projectionItems.map((it) => {
      if (it.id === id) {
        updated = { ...it, ...patch, id };
        return updated;
      }
      return it;
    });
    if (!updated) throw new Error('Projection item not found');
    const before = this.state.projectionItems.find((it) => it.id === id)!;
    const after: ProjectionItem = updated;
    // Dates that only carried the old series amount or note follow the series again
    const overrides = this.state.overrides.map((ov) =>
      ov.itemId === id ? releaseSeriesValues(ov, before, after) : ov
    );
    this.saveState({ ...this.state, projectionItems, overrides });
    return deepClone(updated);
  }

  async deleteProjectionItem(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      this.saveState({
        ...this.state,
        projectionItems: this.state.projectionItems.filter((it) => it.id !== id),
        overrides: this.state.overrides.filter((ov) => ov.itemId !== id),
      });
    });
  }

  async upsertOverride(override: OccurrenceOverride): Promise<OccurrenceOverride> {
    await this.delay();
    const idx = this.state.overrides.findIndex(
      (o) => o.itemId === override.itemId && o.originalDate === override.originalDate
    );
    const overrides = [...this.state.overrides];
    if (idx >= 0) {
      overrides[idx] = override;
    } else {
      overrides.push(override);
    }
    this.saveState({ ...this.state, overrides });
    return deepClone(override);
  }

  async deleteOverride(itemId: string, originalDate: ISODate): Promise<void> {
    await this.delay();
    this.saveState({
      ...this.state,
      overrides: this.state.overrides.filter(
        (o) => !(o.itemId === itemId && o.originalDate === originalDate)
      ),
    });
  }

  async toggleExclusion(exclusion: LinkedExclusion): Promise<boolean> {
    await this.delay();
    const exists = this.state.exclusions.some(
      (e) =>
        e.projectionId === exclusion.projectionId &&
        e.sourceType === exclusion.sourceType &&
        e.sourceId === exclusion.sourceId &&
        e.occurrenceDate === exclusion.occurrenceDate
    );
    if (exists) {
      this.saveState({
        ...this.state,
        exclusions: this.state.exclusions.filter(
          (e) =>
            !(
              e.projectionId === exclusion.projectionId &&
              e.sourceType === exclusion.sourceType &&
              e.sourceId === exclusion.sourceId &&
              e.occurrenceDate === exclusion.occurrenceDate
            )
        ),
      });
      return false;
    }
    this.saveState({
      ...this.state,
      exclusions: [...this.state.exclusions, exclusion],
    });
    return true;
  }

  async createAdvance(data: Omit<InstallmentAdvance, 'id'>): Promise<InstallmentAdvance> {
    await this.delay();
    const created: InstallmentAdvance = { ...data, id: uid('adv'), dates: sortAdvanceDates(data.dates) };
    this.saveState({ ...this.state, advances: [...this.state.advances, created] });
    return deepClone(created);
  }

  async updateAdvance(id: string, patch: Partial<InstallmentAdvance>): Promise<InstallmentAdvance> {
    await this.delay();
    let updated: InstallmentAdvance | null = null;
    const advances = this.state.advances.map((a) => {
      if (a.id !== id) return a;
      const next: InstallmentAdvance = { ...a, ...patch, id, projectionId: a.projectionId };
      updated = { ...next, dates: sortAdvanceDates(next.dates) };
      return updated;
    });
    if (!updated) throw new Error('Advance payment not found');
    this.saveState({ ...this.state, advances });
    return deepClone(updated);
  }

  async deleteAdvance(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      this.saveState({ ...this.state, advances: this.state.advances.filter((a) => a.id !== id) });
    });
  }

  async createCheckpoint(data: Omit<BalanceCheckpoint, 'id'>): Promise<BalanceCheckpoint> {
    await this.delay();
    const created: BalanceCheckpoint = { ...data, id: uid('cp') };
    this.saveState({
      ...this.state,
      checkpoints: [...this.state.checkpoints, created],
    });
    return deepClone(created);
  }

  async deleteCheckpoint(id: string): Promise<UndoHandle | null> {
    await this.delay();
    return this.undoable(() => {
      this.saveState({
        ...this.state,
        checkpoints: this.state.checkpoints.filter((cp) => cp.id !== id),
      });
    });
  }

  async getDashboard(): Promise<DashboardData> {
    await this.delay();
    return deepClone(buildDashboard(this.state, todayISODate()));
  }

  /** Pictures uploaded in this tab: kept even before a form that uses them is saved. */
  private freshImageIds = new Set<string>();

  private imagesInUse(): Set<string> {
    const s = this.state;
    return referencedImageIds([
      ...s.expenses.map((e) => e.icon),
      ...s.incomeSources.map((x) => x.icon),
      ...s.savingsGoals.map((g) => g.icon),
    ]);
  }

  async uploadIconImage(dataUrl: string): Promise<{ id: string }> {
    await this.delay();
    if (!parseIconImageDataUrl(dataUrl)) throw new Error('Use a PNG, WebP or JPEG picture under 200 KB');
    const existing = (this.state.iconImages ?? []).find((img) => img.dataUrl === dataUrl);
    const id =
      existing?.id ??
      Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    this.freshImageIds.add(id);
    const keep = this.imagesInUse();
    const others = (this.state.iconImages ?? []).filter(
      (img) => img.id !== id && (keep.has(img.id) || this.freshImageIds.has(img.id))
    );
    this.saveState({ ...this.state, iconImages: [...others, { id, dataUrl }] });
    return { id };
  }

  iconImageUrl(id: string): string | null {
    return (this.state.iconImages ?? []).find((img) => img.id === id)?.dataUrl ?? null;
  }

  async exportBackup(): Promise<string> {
    await this.delay();
    const inUse = this.imagesInUse();
    const iconImages = (this.state.iconImages ?? []).filter((img) => inUse.has(img.id));
    return JSON.stringify({ ...this.state, iconImages }, null, 2);
  }

  async importBackup(jsonString: string): Promise<AppState> {
    await this.delay();
    this.undoLog.clear();
    const parsed = JSON.parse(jsonString) as AppState;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.settings ||
      !Array.isArray(parsed.expenses) ||
      !Array.isArray(parsed.projections) ||
      parsed.projections.some((p) => !Array.isArray(p.startSources))
    ) {
      throw new Error('Invalid Ledgerity backup file.');
    }
    const imported = withIncomeDefaults(parsed);
    // Phone access belongs to this computer, not to the backup (as on the server)
    const state: AppState = { ...imported, settings: { ...imported.settings, lanAccess: this.state.settings.lanAccess } };
    this.saveState(state);
    return deepClone(state);
  }

  async exportExpensesCsv(): Promise<string> {
    await this.delay();
    return buildExpensesCsv(this.state);
  }

  async exportProjectionCsv(projectionId: string): Promise<string> {
    await this.delay();
    return buildProjectionCsv(this.state, projectionId, todayISODate());
  }

  async resetDemoData(): Promise<AppState> {
    await this.delay();
    this.undoLog.clear();
    const fresh = createSeedState();
    this.saveState(fresh);
    return deepClone(fresh);
  }

  async clearAllData(): Promise<AppState> {
    await this.delay();
    this.undoLog.clear();
    const { settings } = this.state;
    const fresh = createEmptyState({
      currencyCode: settings.currencyCode,
      locale: settings.locale,
      dateFormat: settings.dateFormat,
      theme: settings.theme,
      cutoffDays: settings.cutoffDays,
      defaultWeekendRule: settings.defaultWeekendRule,
      upcomingHorizonMonths: settings.upcomingHorizonMonths,
    });
    this.saveState(fresh);
    return deepClone(fresh);
  }

  // Backups of the SQLite file only exist with the real server
  async listBackups(): Promise<BackupInfo[]> {
    return [];
  }

  async createBackup(): Promise<BackupInfo> {
    throw new Error('Backups need the Ledgerity server (demo mode stores data in this browser only).');
  }

  async restoreBackup(_fileName: string): Promise<void> {
    throw new Error('Backups need the Ledgerity server.');
  }

  backupDownloadUrl(_fileName: string): string | null {
    return null;
  }

  async getSystemInfo(): Promise<SystemInfo | null> {
    return null;
  }
}

/** Only costs have a category. */
function withCategory<T extends { type: string; category?: IncomeSchedule['category'] }>(row: T): T {
  return row.type === 'cost' ? { ...row, category: row.category ?? 'other' } : { ...row, category: undefined };
}

/** Fills in what older saved data or backups lack (advances, the Income and Savings pages, icon pictures). */
function withIncomeDefaults(parsed: AppState): AppState {
  const hadIncome = parsed.version >= 5;
  const hadSavings = parsed.version >= 6;
  return {
    ...parsed,
    version: EXPORT_VERSION,
    settings: { ...parsed.settings, mainProjectionId: parsed.settings?.mainProjectionId ?? null },
    advances: parsed.advances ?? [],
    overrides: migrateLegacyOverrides(parsed.overrides),
    // Projections saved before the Income page keep their balances
    projections: parsed.projections.map((p) => ({
      ...p,
      includeIncome: hadIncome ? (p.includeIncome ?? false) : false,
      includeSavings: hadSavings ? (p.includeSavings ?? false) : false,
      // Rolling projections arrived in version 9; older ones keep their fixed dates
      rolling: p.rolling ?? false,
    })),
    incomeSources: parsed.incomeSources ?? [],
    incomeSchedules: parsed.incomeSchedules ?? [],
    incomeOverrides: parsed.incomeOverrides ?? [],
    incomeEntries: parsed.incomeEntries ?? [],
    incomeValuations: parsed.incomeValuations ?? [],
    savingsGoals: parsed.savingsGoals ?? [],
    savingsSchedules: parsed.savingsSchedules ?? [],
    savingsOverrides: parsed.savingsOverrides ?? [],
    savingsEntries: parsed.savingsEntries ?? [],
    iconImages: (parsed.iconImages ?? []).filter((img) => img && parseIconImageDataUrl(img.dataUrl)),
  };
}

function sortAdvanceDates(dates: InstallmentAdvance['dates']): InstallmentAdvance['dates'] {
  return [...dates].sort((a, b) => a.date.localeCompare(b.date));
}

export const mockApi: ApiClient = new MockApiClient();
