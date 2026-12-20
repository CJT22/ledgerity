import {
  AffordabilityPurchase,
  AffordabilityPurchaseResult,
  AffordabilityResult,
  BalanceCheckpoint,
  CutoffPeriodGroup,
  Expense,
  InstallmentAdvance,
  InstallmentPlan,
  ISODate,
  LinkedExclusion,
  Money,
  OccurrenceOverride,
  Part,
  Payment,
  Projection,
  ProjectionItem,
  ProjectionResult,
  ProjectionRow,
  ProjectionEndState,
  ProjectionTimelinePoint,
  Settings,
} from '../types';
import { allocateAdvances } from './advance';
import { getCutoffPeriods, paydayMovesFrom } from './cutoff';
import { addDaysISO, addMonthsISO, formatDisplayDate, maxISO, todayISODate } from './date';
import { formatMoney } from './money';
import { getExpenseRelatedPayments } from './expense';
import { expandIncomeSchedule, IncomeContext, incomeFlowSign } from './income';
import { buildSchedule, computePlanDueKey } from './installment';
import { expand } from './recurrence';
import { activeGoalForPart, buildSavingsFlows, savingsBalanceOn, SavingsContext } from './savings';

export interface ExpensesContext {
  expenses: Expense[];
  parts: Part[];
  plans: InstallmentPlan[];
  payments: Payment[];
  /** The Income page; used when a projection has includeIncome on. */
  income?: IncomeContext;
  /** The Savings page; used when a projection has includeSavings on. */
  savings?: SavingsContext;
}

/** How far back to look for unpaid recurring occurrences to carry into a projection. */
const RECURRING_OVERDUE_LOOKBACK_DAYS = 366;
/** Safety cap on the daily timeline (about 10 years). */
const MAX_TIMELINE_DAYS = 3700;

/**
 * Settings the projection engine reads. Display preferences are optional (tests and older callers
 * leave them out) and fall back to the app defaults; they only shape the text of row notes.
 */
export type ProjectionSettings = Pick<Settings, 'cutoffDays' | 'defaultWeekendRule'> &
  Partial<Pick<Settings, 'currencyCode' | 'locale' | 'dateFormat'>>;

const TYPE_SORT_ORDER: Record<ProjectionRow['type'], number> = {
  add: 0,
  minus: 1,
  adjustment: 2,
};

/**
 * After a series changes, drop a date's own amount or note when it only repeated the old series
 * value, so that date follows the series again. Returns the same object when nothing changes.
 */
export function releaseSeriesValues(
  ov: OccurrenceOverride,
  before: Pick<ProjectionItem, 'amount' | 'note'>,
  after: Pick<ProjectionItem, 'amount' | 'note'>
): OccurrenceOverride {
  const releaseAmount =
    ov.plannedAmount != null && ov.plannedAmount === before.amount && before.amount !== after.amount;
  const releaseNote = ov.note != null && ov.note === before.note && before.note !== after.note;
  if (!releaseAmount && !releaseNote) return ov;
  return {
    ...ov,
    plannedAmount: releaseAmount ? undefined : ov.plannedAmount,
    note: releaseNote ? undefined : ov.note,
  };
}

/** Most sources one checkpoint can be added up from. */
export const CHECKPOINT_MAX_SOURCES = 50;
/** Longest name a checkpoint source can have. */
export const CHECKPOINT_SOURCE_NAME_MAX = 100;
/** Most source names a checkpoint's row title lists; the rest are counted ("+ 2 more"). */
export const CHECKPOINT_TITLE_MAX_NAMES = 3;

/**
 * A checkpoint's row title. Entered from several places, it lists up to three of their names
 * ("Cash + BPI + GCash + 2 more") or, with none named, how many there were. The note is the row's subtitle.
 */
export function checkpointRowName(cp: Pick<BalanceCheckpoint, 'sources'>): string {
  const sources = cp.sources ?? [];
  if (sources.length < 2) return 'Balance checkpoint';
  const names = sources.map((s) => s.name?.trim()).filter((n): n is string => !!n);
  if (names.length === 0) return `Balance checkpoint (${sources.length} sources)`;
  const shown = names.slice(0, CHECKPOINT_TITLE_MAX_NAMES);
  const more = sources.length - shown.length;
  return `Balance checkpoint (${shown.join(' + ')}${more > 0 ? ` + ${more} more` : ''})`;
}

/** Months a rolling projection reaches ahead when none is set. */
export const DEFAULT_ROLLING_MONTHS = 4;
/** A fixed projection ending this many days from today (or fewer) is "ending soon". */
export const ENDING_SOON_DAYS = 14;

/**
 * The projection with the end date it runs to today: a rolling one always reaches
 * `rollingMonths` months past today (and at least a day past its start); a fixed one is unchanged.
 */
export function effectiveProjection(projection: Projection, today: ISODate): Projection {
  if (!projection.rolling) return projection;
  const months = Math.min(60, Math.max(1, projection.rollingMonths ?? DEFAULT_ROLLING_MONTHS));
  const endDate = maxISO(addMonthsISO(today, months), addDaysISO(projection.startDate, 1));
  return endDate === projection.endDate ? projection : { ...projection, endDate };
}

/** Where a projection stands against today (see ProjectionEndState). */
export function projectionEndState(projection: Projection, today: ISODate): ProjectionEndState {
  if (projection.rolling) return 'rolling';
  if (projection.endDate < today) return 'ended';
  if (projection.endDate <= addDaysISO(today, ENDING_SOON_DAYS)) return 'ending_soon';
  return 'ok';
}

/** Starting balance of a projection: the sum of its start sources. */
export function startTotalOf(projection: Pick<Projection, 'startSources'>): Money {
  return projection.startSources.reduce((s, src) => s + src.amount, 0);
}

export function runProjection(
  projection: Projection,
  items: ProjectionItem[],
  overrides: OccurrenceOverride[],
  exclusions: LinkedExclusion[],
  checkpoints: BalanceCheckpoint[],
  expensesContext: ExpensesContext,
  settings: ProjectionSettings,
  today: ISODate = todayISODate(),
  advances: InstallmentAdvance[] = []
): ProjectionResult {
  const projItems = items.filter((it) => it.projectionId === projection.id);
  const projAdvances = advances.filter((a) => a.projectionId === projection.id);
  const projExclusions = exclusions.filter((ex) => ex.projectionId === projection.id);
  const projCheckpoints = checkpoints.filter((cp) => cp.projectionId === projection.id);

  const projItemIds = new Set(projItems.map((it) => it.id));
  const projOverrides = overrides.filter((ov) => projItemIds.has(ov.itemId));
  const overrideMap = new Map<string, OccurrenceOverride>();
  for (const ov of projOverrides) {
    overrideMap.set(`${ov.itemId}::${ov.originalDate}`, ov);
  }

  const exclusionSet = new Set<string>();
  for (const ex of projExclusions) {
    exclusionSet.add(`${ex.sourceType}::${ex.sourceId}::${ex.occurrenceDate}`);
  }

  // Amounts and dates written into row notes, in the user's currency and date format
  const noteMoney = (cents: Money) => formatMoney(cents, settings.currencyCode, settings.locale);
  const noteDate = (iso: ISODate) => formatDisplayDate(iso, settings.dateFormat);

  const startTotal = startTotalOf(projection);
  const countSavings = Boolean(projection.includeSavings && expensesContext.savings);

  const rawRows: Omit<ProjectionRow, 'runningTotal'>[] = [];

  // 1. Expand ProjectionItems
  const expandFrom = addDaysISO(projection.startDate, -40);
  const expandTo = addDaysISO(projection.endDate, 40);

  for (const item of projItems) {
    const occs = expand(item.recurrence, expandFrom, expandTo);
    const isPaydayItem =
      item.type === 'add' &&
      (item.name.toLowerCase().includes('salary') ||
        item.name.toLowerCase().includes('payday') ||
        item.recurrence.freq === 'semi_monthly');

    for (const occ of occs) {
      const ov = overrideMap.get(`${item.id}::${occ.originalDate}`);
      const skipped = Boolean(ov?.skipped);
      const plannedAmount = ov?.plannedAmount ?? item.amount;
      const effectiveDate = ov?.movedToDate ? ov.movedToDate : occ.effectiveDate;
      const edited =
        skipped ||
        (ov?.movedToDate !== undefined && ov.movedToDate !== occ.effectiveDate) ||
        (ov?.plannedAmount !== undefined && ov.plannedAmount !== item.amount);

      if (effectiveDate < projection.startDate || effectiveDate > projection.endDate) {
        continue;
      }

      const effectiveAmount = skipped ? 0 : plannedAmount;

      rawRows.push({
        rowKey: `item::${item.id}::${occ.originalDate}`,
        source: 'item',
        itemId: item.id,
        originalDate: occ.originalDate,
        scheduledDate: occ.effectiveDate,
        effectiveDate,
        type: item.type,
        name: item.name,
        plannedAmount,
        effectiveAmount,
        skipped,
        excluded: false,
        edited,
        isLinkedFromExpense: false,
        note: ov?.note ?? item.note,
        isPayday: isPaydayItem,
      });
    }
  }

  // 2. Include Expense Dues if enabled
  if (projection.includeExpenseDues) {
    const activeExpenses = expensesContext.expenses.filter((e) => !e.archived);

    for (const exp of activeExpenses) {
      const expParts = expensesContext.parts.filter((p) => p.expenseId === exp.id);
      const expPlans = expensesContext.plans.filter((pl) => pl.expenseId === exp.id);
      const expPayments = getExpenseRelatedPayments(
        expParts,
        expPlans,
        expensesContext.payments
      );

      // Shared placement rules for every linked due (plan dues, charges, recurring occurrences):
      //  - Paid: shown on the last payment date. If that payment happened before the projection
      //    started, it is already reflected in the start balance, so it is shown but not deducted.
      //  - Unpaid & due inside the range: deducted on its due date (remaining amount only).
      //  - Unpaid & overdue before the range: carried over to the projection start date, so the
      //    projection does not silently ignore money still owed.
      const pushLinked = (args: {
        rowKey: string;
        source: ProjectionRow['source'];
        sourceType: NonNullable<ProjectionRow['linkedSourceType']>;
        sourceId: string;
        /** Stable occurrence key (pre-weekend-shift date) used for exclusions. Defaults to dueDate. */
        keyDate?: ISODate;
        /** Scheduled (weekend-adjusted) due date. */
        dueDate: ISODate;
        amount: Money;
        paid: Money;
        payments: Payment[];
        name: string;
      }) => {
        const isPaid = args.paid >= args.amount && args.amount > 0;
        const lastPayDate =
          args.payments.length > 0 ? args.payments.map((p) => p.date).sort().slice(-1)[0] : undefined;
        const remaining = Math.max(0, args.amount - args.paid);
        const inRange = (d: ISODate) => d >= projection.startDate && d <= projection.endDate;

        let effectiveDate: ISODate;
        let alreadyInStartBalance = false;
        let carriedOver = false;
        if (isPaid) {
          const payDate = lastPayDate ?? args.dueDate;
          if (inRange(payDate)) {
            effectiveDate = payDate;
          } else if (payDate < projection.startDate && inRange(args.dueDate)) {
            effectiveDate = args.dueDate;
            alreadyInStartBalance = true;
          } else {
            return;
          }
        } else if (inRange(args.dueDate)) {
          effectiveDate = args.dueDate;
        } else if (args.dueDate < projection.startDate && remaining > 0) {
          effectiveDate = projection.startDate;
          carriedOver = true;
        } else {
          return;
        }

        const keyDate = args.keyDate ?? args.dueDate;
        const excluded = exclusionSet.has(`${args.sourceType}::${args.sourceId}::${keyDate}`);
        // Paid from a savings goal: that money already left the balance when it was saved
        const fromSavings = countSavings
          ? args.payments.filter((p) => p.savingsGoalId).reduce((s, p) => s + p.amount, 0)
          : 0;
        // Cash paid on dates inside the projection: it leaves the balance here. Payments before
        // the start are already reflected in the start balance and must not be deducted again.
        const paidInRangeCash = args.payments
          .filter((p) => inRange(p.date) && !(countSavings && p.savingsGoalId))
          .reduce((s, p) => s + p.amount, 0);
        const effectiveAmount =
          excluded || alreadyInStartBalance ? 0 : isPaid ? paidInRangeCash : remaining + paidInRangeCash;

        let note: string | undefined;
        if (fromSavings > 0 && !alreadyInStartBalance) {
          note = `${noteMoney(fromSavings)} paid from savings`;
        } else if (alreadyInStartBalance && lastPayDate) {
          note = `Paid ${noteDate(lastPayDate)}, before this projection started (already in start balance)`;
        } else if (carriedOver) {
          note = `Overdue since ${noteDate(args.dueDate)}, carried over`;
        } else if (args.paid > 0 && !isPaid) {
          note = `Partially paid: ${noteMoney(args.paid)}`;
        }

        rawRows.push({
          rowKey: args.rowKey,
          source: args.source,
          originalDate: keyDate,
          effectiveDate,
          type: 'minus',
          name: carriedOver ? `${args.name} · overdue` : args.name,
          plannedAmount: args.amount,
          effectiveAmount,
          skipped: alreadyInStartBalance,
          excluded,
          paid: isPaid,
          isLinkedFromExpense: true,
          linkedExpenseId: exp.id,
          linkedExpenseName: exp.name,
          linkedSourceType: args.sourceType,
          linkedSourceId: args.sourceId,
          note,
        });
      };

      // 2a. Plan dues & charges
      for (const plan of expPlans) {
        const sched = buildSchedule(plan, expPayments, today);
        const planAdvances = projAdvances.filter((a) => a.planId === plan.id);
        const allocation = planAdvances.length
          ? allocateAdvances(sched, planAdvances, expPayments, (seq, dueDate) =>
              exclusionSet.has(`plan_due::${computePlanDueKey(plan.id, seq)}::${dueDate}`)
            )
          : null;

        for (const due of sched.dues) {
          // Paid in advance in this projection: shown on the advance date instead (below)
          if (due.kind === 'installment' && allocation?.claimedSeqs.has(due.seq)) continue;
          const dueKey = computePlanDueKey(plan.id, due.seq);
          pushLinked({
            rowKey: `plan_due::${dueKey}::${due.dueDate}`,
            source: 'linked_plan_due',
            sourceType: 'plan_due',
            sourceId: dueKey,
            dueDate: due.dueDate,
            amount: due.amount,
            paid: due.paid,
            payments: expPayments.filter(
              (p) =>
                p.targetType === 'plan_due' &&
                (p.targetId === dueKey || (p.targetId === plan.id && p.occurrenceDate === due.dueDate))
            ),
            name:
              due.kind === 'down_payment'
                ? `${exp.name} — ${plan.name} (Down payment)`
                : `${exp.name} — ${plan.name} (${due.seq}/${plan.termCount})`,
          });
        }

        for (const ch of plan.charges || []) {
          const chPayments = expPayments.filter(
            (p) => p.targetType === 'plan_charge' && p.targetId === ch.id
          );
          pushLinked({
            rowKey: `plan_charge::${ch.id}::${ch.date}`,
            source: 'linked_plan_charge',
            sourceType: 'plan_charge',
            sourceId: ch.id,
            dueDate: ch.date,
            amount: ch.amount,
            paid: chPayments.reduce((s, p) => s + p.amount, 0),
            payments: chPayments,
            name: `${exp.name} — ${ch.reason}`,
          });
        }

        // Advance payments: one combined row per planned date
        for (const claim of allocation?.claims ?? []) {
          const missing = claim.requested - claim.recorded - claim.dues.length;
          // Fully recorded in Expenses: the real payments show as paid rows instead
          if (claim.dues.length === 0 && missing === 0) continue;
          if (claim.date > projection.endDate) continue;
          const carried = claim.date < projection.startDate;
          const advance = planAdvances.find((a) => a.id === claim.advanceId);
          const total = claim.dues.reduce((s, d) => s + d.amount, 0);
          const seqs = claim.dues.map((d) => `${d.seq}/${plan.termCount}`).join(', ');

          const notes: string[] = [];
          if (carried) notes.push(`Planned for ${noteDate(claim.date)}, before this projection started`);
          if (claim.dues.length > 0) {
            notes.push(
              `Covers ${claim.dues
                .map((d) => `${d.seq}/${plan.termCount} (due ${noteDate(d.dueDate)})`)
                .join(', ')}`
            );
          }
          if (claim.recorded > 0) {
            notes.push(`${claim.recorded} already recorded in Expenses`);
          }
          if (missing > 0) {
            notes.push(
              claim.dues.length === 0
                ? 'Nothing left to pay in advance'
                : `Only ${claim.dues.length} of ${claim.requested - claim.recorded} installments left to pay in advance`
            );
          }
          if (advance?.note) notes.unshift(advance.note);

          rawRows.push({
            rowKey: `advance::${claim.advanceId}::${claim.dateIndex}`,
            source: 'linked_plan_advance',
            originalDate: claim.date,
            effectiveDate: carried ? projection.startDate : claim.date,
            type: 'minus',
            name: `${exp.name} — ${plan.name}${seqs ? ` (${seqs})` : ''}`,
            plannedAmount: total,
            effectiveAmount: total,
            skipped: total === 0,
            excluded: false,
            isLinkedFromExpense: true,
            linkedExpenseId: exp.id,
            linkedExpenseName: exp.name,
            linkedSourceType: 'plan_due',
            linkedSourceId: plan.id,
            advanceId: claim.advanceId,
            advanceDate: claim.date,
            advanceDues: claim.dues,
            note: notes.join(' · '),
          });
        }
      }

      // 2b. Recurring parts (non-planned). Look back so overdue occurrences can carry over.
      for (const part of expParts) {
        if (part.isPlanned || part.kind !== 'recurring' || !part.recurrence) continue;
        const occs = expand(
          part.recurrence,
          addDaysISO(projection.startDate, -RECURRING_OVERDUE_LOOKBACK_DAYS),
          projection.endDate
        );

        for (const occ of occs) {
          const occPayments = expPayments.filter(
            (p) =>
              p.targetType === 'recurring_occurrence' &&
              p.targetId === part.id &&
              (p.occurrenceDate === occ.originalDate || p.occurrenceDate === occ.effectiveDate)
          );
          pushLinked({
            rowKey: `recurring_part::${part.id}::${occ.originalDate}`,
            source: 'linked_recurring_part',
            sourceType: 'recurring_part',
            sourceId: part.id,
            keyDate: occ.originalDate,
            dueDate: occ.effectiveDate,
            amount: part.price,
            paid: occPayments.reduce((s, p) => s + p.amount, 0),
            payments: occPayments,
            name: `${exp.name} — ${part.name}`,
          });
        }
      }
    }
  }

  // 2c. Income page: scheduled dates and logged entries of active sources. Costs paid through
  //     linked Expenses are not added here; they already come in as Expenses dues.
  const income = expensesContext.income;
  if (projection.includeIncome && income) {
    for (const src of income.sources) {
      if (src.archived) continue;
      const linked = {
        isLinkedFromExpense: false,
        linkedIncomeSourceId: src.id,
        linkedIncomeSourceName: src.name,
      };
      for (const sched of income.schedules) {
        if (sched.sourceId !== src.id) continue;
        const occs = expandIncomeSchedule(sched, income.overrides, projection.startDate, projection.endDate);
        for (const occ of occs) {
          const excluded = exclusionSet.has(`income_schedule::${sched.id}::${occ.originalDate}`);
          rawRows.push({
            ...linked,
            rowKey: `income_schedule::${sched.id}::${occ.originalDate}`,
            source: 'linked_income',
            originalDate: occ.originalDate,
            effectiveDate: occ.date,
            type: incomeFlowSign(sched.type) > 0 ? 'add' : 'minus',
            name: `${src.name} — ${sched.name}`,
            plannedAmount: occ.amount,
            effectiveAmount: occ.skipped || excluded ? 0 : occ.amount,
            skipped: occ.skipped,
            excluded,
            edited: occ.edited,
            linkedSourceType: 'income_schedule',
            linkedSourceId: sched.id,
            note: occ.skipped ? 'Marked as missed on the Income page' : occ.note ?? sched.note,
            isPayday: sched.type === 'income' && src.kind === 'job',
          });
        }
      }
      for (const e of income.entries) {
        if (e.sourceId !== src.id || e.date < projection.startDate || e.date > projection.endDate) continue;
        const excluded = exclusionSet.has(`income_entry::${e.id}::${e.date}`);
        rawRows.push({
          ...linked,
          rowKey: `income_entry::${e.id}`,
          source: 'linked_income',
          originalDate: e.date,
          effectiveDate: e.date,
          type: incomeFlowSign(e.type) > 0 ? 'add' : 'minus',
          name: `${src.name} — ${e.name}`,
          plannedAmount: e.amount,
          effectiveAmount: excluded ? 0 : e.amount,
          skipped: false,
          excluded,
          linkedSourceType: 'income_entry',
          linkedSourceId: e.id,
          note: e.note,
        });
      }
    }
  }

  // 2d. Savings page: money moved into savings leaves the balance; money taken back out to cash
  //     comes back. Money spent straight from savings never touches the balance.
  const savings = expensesContext.savings;
  if (countSavings && savings) {
    for (const goal of savings.goals) {
      const flows = buildSavingsFlows(goal, savings, expensesContext, today, projection.endDate);
      for (const f of flows) {
        if (f.type === 'spend' || f.origin === 'payment') continue;
        if (f.date < projection.startDate || f.date > projection.endDate) continue;
        const sourceType = f.origin === 'schedule' ? 'savings_schedule' : 'savings_entry';
        const sourceId = (f.origin === 'schedule' ? f.scheduleId : f.entryId) ?? '';
        const keyDate = f.originalDate ?? f.date;
        const excluded = exclusionSet.has(`${sourceType}::${sourceId}::${keyDate}`);
        rawRows.push({
          rowKey: `${sourceType}::${sourceId}::${keyDate}`,
          source: 'linked_savings',
          originalDate: keyDate,
          effectiveDate: f.date,
          type: f.type === 'deposit' ? 'minus' : 'add',
          name:
            f.type === 'deposit'
              ? `Savings: ${goal.name}${f.origin === 'entry' ? ` — ${f.name}` : ''}`
              : `From savings: ${goal.name} — ${f.name}`,
          plannedAmount: f.amount,
          effectiveAmount: f.skipped || excluded ? 0 : f.amount,
          skipped: Boolean(f.skipped),
          excluded,
          edited: f.edited,
          isLinkedFromExpense: false,
          linkedSavingsGoalId: goal.id,
          linkedSavingsGoalName: goal.name,
          linkedSourceType: sourceType,
          linkedSourceId: sourceId,
          note: f.skipped
            ? 'Skipped on the Savings page'
            : f.capped
              ? 'Cut short: the goal reaches its target'
              : f.note,
        });
      }
    }
  }

  // 3. Add Checkpoints inside range
  for (const cp of projCheckpoints) {
    if (cp.date < projection.startDate || cp.date > projection.endDate) continue;
    rawRows.push({
      rowKey: `checkpoint::${cp.id}`,
      source: 'checkpoint',
      originalDate: cp.date,
      effectiveDate: cp.date,
      type: 'adjustment',
      name: checkpointRowName(cp),
      plannedAmount: cp.actualBalance,
      effectiveAmount: 0, // filled during running pass
      skipped: false,
      excluded: false,
      isLinkedFromExpense: false,
      checkpointId: cp.id,
      note: cp.note,
    });
  }

  // 4. Sort chronologically, then add -> minus -> adjustment
  rawRows.sort((a, b) => {
    const dCmp = a.effectiveDate.localeCompare(b.effectiveDate);
    if (dCmp !== 0) return dCmp;
    const tCmp = TYPE_SORT_ORDER[a.type] - TYPE_SORT_ORDER[b.type];
    if (tCmp !== 0) return tCmp;
    // Checkpoints on the same day keep the order they were entered in (the last one sets the
    // balance); their titles come from the sources, which must not decide which one wins
    if (a.type === 'adjustment' && b.type === 'adjustment') return 0;
    return a.name.localeCompare(b.name);
  });

  // 5. Compute running balances
  let running = startTotal;
  let totalIn = 0;
  let totalOut = 0;
  let lowestBalance = startTotal;
  let lowestBalanceDate = projection.startDate;

  const checkpointLookup = new Map<string, BalanceCheckpoint>();
  for (const cp of projCheckpoints) checkpointLookup.set(cp.id, cp);

  const rows: ProjectionRow[] = rawRows.map((r) => {
    let effAmt = r.effectiveAmount;

    if (r.type === 'adjustment' && r.checkpointId) {
      const cp = checkpointLookup.get(r.checkpointId);
      if (cp) {
        const diff = cp.actualBalance - running;
        running = cp.actualBalance;
        effAmt = diff;
        if (diff > 0) totalIn += diff;
        if (diff < 0) totalOut += Math.abs(diff);
      }
    } else if (!r.skipped && !r.excluded) {
      if (r.type === 'add') {
        running += effAmt;
        totalIn += effAmt;
      } else if (r.type === 'minus') {
        running -= effAmt;
        totalOut += effAmt;
      }
    }

    const runningTotal = running;

    return {
      ...r,
      effectiveAmount: effAmt,
      runningTotal,
    };
  });

  // The lowest point uses each day's closing balance: rows on one day have no real order
  // (and a balance checkpoint states where the day ended), so a dip mid-day isn't a real low.
  rows.forEach((r, i) => {
    const lastOfDay = i === rows.length - 1 || rows[i + 1].effectiveDate !== r.effectiveDate;
    if (lastOfDay && r.runningTotal < lowestBalance) {
      lowestBalance = r.runningTotal;
      lowestBalanceDate = r.effectiveDate;
    }
  });

  const endBalance =
    rows.length > 0 ? rows[rows.length - 1].runningTotal : startTotal;

  // 6. Cutoff Period Grouping (a payday moved on the Income page moves its cutoff too)
  const baseCutoffs = getCutoffPeriods(
    projection.startDate,
    projection.endDate,
    settings.cutoffDays,
    settings.defaultWeekendRule,
    paydayMovesFrom(expensesContext.income)
  );

  const cutoffGroups: CutoffPeriodGroup[] = [];
  if (baseCutoffs.length === 0) {
    cutoffGroups.push({
      id: `${projection.startDate}_${projection.endDate}`,
      label: `${formatDisplayDate(projection.startDate, 'MMM d')} – ${formatDisplayDate(projection.endDate, 'MMM d, yyyy')}`,
      startDate: projection.startDate,
      endDate: projection.endDate,
      paydayDate: projection.startDate,
      startBalance: startTotal,
      endBalance,
      totalIn,
      totalOut,
      rows,
    });
  } else {
    let prevEndBal = startTotal;
    for (const c of baseCutoffs) {
      const clampedStart = c.startDate < projection.startDate ? projection.startDate : c.startDate;
      const clampedEnd = c.endDate > projection.endDate ? projection.endDate : c.endDate;
      if (clampedStart > clampedEnd) continue;

      const periodRows = rows.filter(
        (r) => r.effectiveDate >= clampedStart && r.effectiveDate <= clampedEnd
      );
      let pIn = 0;
      let pOut = 0;
      for (const r of periodRows) {
        if (r.skipped || r.excluded) continue;
        if (r.type === 'add') pIn += r.effectiveAmount;
        else if (r.type === 'minus') pOut += r.effectiveAmount;
        else if (r.type === 'adjustment') {
          if (r.effectiveAmount > 0) pIn += r.effectiveAmount;
          else pOut += Math.abs(r.effectiveAmount);
        }
      }
      const pEndBal =
        periodRows.length > 0 ? periodRows[periodRows.length - 1].runningTotal : prevEndBal;
      cutoffGroups.push({
        id: c.id,
        label: `${formatDisplayDate(clampedStart, 'MMM d')} – ${formatDisplayDate(clampedEnd, 'MMM d, yyyy')}`,
        startDate: clampedStart,
        endDate: clampedEnd,
        paydayDate: c.paydayDate,
        startBalance: prevEndBal,
        endBalance: pEndBal,
        totalIn: pIn,
        totalOut: pOut,
        rows: periodRows,
      });
      prevEndBal = pEndBal;
    }
  }

  // 7. Build Timeline (daily or key-date series across range for smooth area/line chart)
  const rowsByDate = new Map<ISODate, ProjectionRow[]>();
  for (const r of rows) {
    const arr = rowsByDate.get(r.effectiveDate) ?? [];
    arr.push(r);
    rowsByDate.set(r.effectiveDate, arr);
  }

  const timeline: ProjectionTimelinePoint[] = [];
  let cursor = projection.startDate;
  let curBal = startTotal;
  let guard = 0;
  // Determine threshold for "big minus" marker (e.g. >= 10% of startTotal or >= 10000_00 cents)
  const bigMinusThreshold = Math.max(1000000, Math.round(startTotal * 0.15));

  while (cursor <= projection.endDate && guard < MAX_TIMELINE_DAYS) {
    guard++;
    const dayRows = rowsByDate.get(cursor) ?? [];
    let hasPayday = false;
    let hasBigMinus = false;
    let bigMinusLabel: string | undefined;

    if (dayRows.length > 0) {
      curBal = dayRows[dayRows.length - 1].runningTotal;
      for (const r of dayRows) {
        if (r.isPayday && !r.skipped && r.effectiveAmount > 0) hasPayday = true;
        if (
          r.type === 'minus' &&
          !r.skipped &&
          !r.excluded &&
          r.effectiveAmount >= bigMinusThreshold
        ) {
          hasBigMinus = true;
          bigMinusLabel = r.name;
        }
      }
    }

    const cutoffIdx = Math.max(
      0,
      cutoffGroups.findIndex((g) => cursor >= g.startDate && cursor <= g.endDate)
    );
    timeline.push({
      date: cursor,
      total: curBal,
      cutoffBandIndex: cutoffIdx,
      hasPayday,
      hasBigMinus,
      bigMinusLabel,
    });

    cursor = addDaysISO(cursor, 1);
  }

  return {
    projection,
    items: projItems,
    overrides: projOverrides,
    exclusions: projExclusions,
    checkpoints: projCheckpoints,
    advances: projAdvances,
    rows,
    cutoffGroups,
    timeline,
    summary: {
      startTotal,
      endBalance,
      lowestBalance,
      lowestBalanceDate,
      totalIn,
      totalOut,
    },
  };
}

/**
 * "Can I afford it?": runs the projection as it is and with the purchases added.
 * When `useSavings` is on and the projection counts savings, a purchase of a part that a
 * running savings goal saves for is paid from what that goal holds on the purchase date
 * (earlier purchases first); only the rest comes out of the balance. Once every planned part
 * of a goal is bought, that goal stops saving after the last purchase.
 */
export function checkAffordability(
  projection: Projection,
  items: ProjectionItem[],
  overrides: OccurrenceOverride[],
  exclusions: LinkedExclusion[],
  checkpoints: BalanceCheckpoint[],
  expensesContext: ExpensesContext,
  settings: ProjectionSettings,
  purchases: AffordabilityPurchase[],
  useSavings = true,
  today: ISODate = todayISODate(),
  advances: InstallmentAdvance[] = []
): AffordabilityResult {
  const run = (extraItems: ProjectionItem[], ctx: ExpensesContext) =>
    runProjection(projection, [...items, ...extraItems], overrides, exclusions, checkpoints, ctx, settings, today, advances);
  const baseline = run([], expensesContext);

  const savings = expensesContext.savings;
  const savingsCounted = Boolean(useSavings && projection.includeSavings && savings);

  // Pay from savings, in date order
  const order = purchases.map((p, i) => ({ p, i })).sort((a, b) => a.p.date.localeCompare(b.p.date) || a.i - b.i);
  const results: AffordabilityPurchaseResult[] = purchases.map((p) => ({ ...p, fromSavings: 0, fromCash: p.amount }));
  const usedByGoal = new Map<string, Money>();
  const flowsByGoal = new Map<string, ReturnType<typeof buildSavingsFlows>>();
  const lastBuyByGoal = new Map<string, ISODate>();
  const boughtParts = new Set<string>();
  for (const { p, i } of order) {
    if (p.partId) boughtParts.add(p.partId);
    if (!savingsCounted || !savings || !p.partId) continue;
    const goal = activeGoalForPart(p.partId, savings.goals);
    if (!goal) continue;
    let flows = flowsByGoal.get(goal.id);
    if (!flows) {
      flows = buildSavingsFlows(goal, savings, expensesContext, today, projection.endDate);
      flowsByGoal.set(goal.id, flows);
    }
    const used = usedByGoal.get(goal.id) ?? 0;
    const available = Math.max(0, savingsBalanceOn(flows, p.date) - used);
    const fromSavings = Math.min(p.amount, available);
    usedByGoal.set(goal.id, used + fromSavings);
    lastBuyByGoal.set(goal.id, p.date); // in date order, so the last one wins
    results[i] = { ...results[i], fromSavings, fromCash: p.amount - fromSavings, goalId: goal.id, goalName: goal.name };
  }

  const synthetic: ProjectionItem[] = results
    .filter((r) => r.fromCash > 0)
    .map((r, idx) => ({
      id: `__affordability_probe_${idx}__`,
      projectionId: projection.id,
      type: 'minus',
      name: r.label,
      amount: r.fromCash,
      recurrence: { freq: 'once', interval: 1, startDate: r.date, weekendRule: 'none' },
    }));

  // A goal whose planned parts are all bought stops saving after the last purchase
  let ctx = expensesContext;
  if (savingsCounted && savings && lastBuyByGoal.size > 0) {
    ctx = {
      ...expensesContext,
      savings: {
        ...savings,
        goals: savings.goals.map((g) => {
          const last = lastBuyByGoal.get(g.id);
          if (!last) return g;
          const planned = expensesContext.parts.filter((pt) => g.partIds.includes(pt.id) && pt.isPlanned);
          return planned.every((pt) => boughtParts.has(pt.id)) ? { ...g, completedAt: last } : g;
        }),
      },
    };
  }
  const withPurchases = run(synthetic, ctx);

  const firstDate = order[0]?.p.date ?? projection.startDate;
  const balanceOn = (timeline: ProjectionTimelinePoint[], date: ISODate, fallback: Money) =>
    (timeline.find((pt) => pt.date === date) ?? timeline.filter((pt) => pt.date <= date).slice(-1)[0])?.total ??
    fallback;
  const balanceBeforeOnDate = balanceOn(baseline.timeline, firstDate, baseline.summary.startTotal);
  const totalFromCash = results.reduce((s, r) => s + r.fromCash, 0);
  const balanceAfterOnDate = balanceOn(withPurchases.timeline, firstDate, balanceBeforeOnDate - totalFromCash);

  let lowestBalanceAfter = balanceAfterOnDate;
  let lowestBalanceAfterDate = firstDate;
  let firstNegativeDate: ISODate | null = null;
  for (const pt of withPurchases.timeline) {
    if (pt.date < firstDate) continue;
    if (pt.total < lowestBalanceAfter) {
      lowestBalanceAfter = pt.total;
      lowestBalanceAfterDate = pt.date;
    }
    if (pt.total < 0 && !firstNegativeDate) firstNegativeDate = pt.date;
  }

  const goesNegative = lowestBalanceAfter < 0;
  // Tight if lowest drops below 10% of start balance or below 5,000 PHP (500000 cents)
  const tightBuffer = Math.max(500000, Math.round(baseline.summary.startTotal * 0.1));
  const verdict: AffordabilityResult['verdict'] = goesNegative
    ? 'negative'
    : lowestBalanceAfter < tightBuffer
      ? 'tight'
      : 'comfortable';

  const withByDate = new Map(withPurchases.timeline.map((pt) => [pt.date, pt.total]));
  return {
    date: firstDate,
    amount: results.reduce((s, r) => s + r.amount, 0),
    purchases: results,
    savingsCounted,
    totalFromSavings: results.reduce((s, r) => s + r.fromSavings, 0),
    totalFromCash,
    balanceBeforeOnDate,
    balanceAfterOnDate,
    lowestBalanceAfter,
    lowestBalanceAfterDate,
    endBalance: withPurchases.summary.endBalance,
    baselineEndBalance: baseline.summary.endBalance,
    baselineLowestBalance: baseline.summary.lowestBalance,
    goesNegative,
    firstNegativeDate,
    verdict,
    timeline: baseline.timeline.map((pt) => ({
      date: pt.date,
      baseline: pt.total,
      withPurchases: withByDate.get(pt.date) ?? pt.total,
    })),
  };
}
