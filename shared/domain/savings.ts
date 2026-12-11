import {
  Expense,
  InstallmentPlan,
  ISODate,
  Money,
  Part,
  Payment,
  SavingsEntry,
  SavingsEntryType,
  SavingsFlow,
  SavingsGoal,
  SavingsGoalOutcome,
  SavingsGoalSummary,
  SavingsMilestone,
  SavingsPurchaseInput,
  SavingsSchedule,
  SavingsScheduleOverride,
  SavingsSeriesPoint,
} from '../types';
import { addDaysISO, addMonthsISO, addYearsISO, diffDaysISO, maxISO, minISO } from './date';
import { expandIncomeSchedule } from './income';
import { expand } from './recurrence';

/** Everything on the Savings page. */
export interface SavingsContext {
  goals: SavingsGoal[];
  schedules: SavingsSchedule[];
  overrides: SavingsScheduleOverride[];
  entries: SavingsEntry[];
}

/** The Expenses data savings goals refer to. */
export interface SavingsExpensesContext {
  expenses: Expense[];
  parts: Part[];
  plans: InstallmentPlan[];
  payments: Payment[];
}

/** How far ahead a target goal is forecast to find when it will be reached. */
const FORECAST_YEARS = 10;
const MAX_SERIES_POINTS = 300;
const DAYS_PER_MONTH = 30.44;

const TYPE_ORDER: Record<SavingsEntryType, number> = { deposit: 0, withdrawal: 1, spend: 2 };

/** +1 when money goes into savings, −1 when it comes out. */
export function savingsFlowSign(type: SavingsEntryType): 1 | -1 {
  return type === 'deposit' ? 1 : -1;
}

/**
 * The target of a goal: null for ongoing goals. A finished goal keeps the target it had when it
 * finished; otherwise it is the custom amount, or the price of its linked parts.
 */
export function goalTarget(goal: SavingsGoal, parts: Part[]): Money | null {
  if (goal.kind === 'open') return null;
  if (goal.completedAt) return goal.targetAmount;
  if (goal.targetSource === 'parts') {
    const ids = new Set(goal.partIds);
    return parts.filter((p) => ids.has(p.id)).reduce((s, p) => s + p.price, 0);
  }
  return goal.targetAmount;
}

/** Readable name of what an expense payment paid for. */
function paymentLabel(p: Payment, ctx: SavingsExpensesContext): { name: string; expenseId?: string } {
  if (p.targetType === 'part' || p.targetType === 'recurring_occurrence') {
    const part = ctx.parts.find((x) => x.id === p.targetId);
    if (part) return { name: part.name, expenseId: part.expenseId };
  } else if (p.targetType === 'plan_due') {
    const [planId, seq] = p.targetId.split(':');
    const plan = ctx.plans.find((x) => x.id === planId);
    if (plan) {
      return {
        name: seq === '0' ? `${plan.name} (down payment)` : `${plan.name} #${seq}`,
        expenseId: plan.expenseId,
      };
    }
  } else {
    for (const pl of ctx.plans) {
      const ch = pl.charges.find((c) => c.id === p.targetId);
      if (ch) return { name: ch.reason, expenseId: pl.expenseId };
    }
  }
  return { name: 'Expense payment' };
}

/**
 * Every dated amount of a goal up to `until`, oldest first, with the balance after each.
 *  - Schedule dates count automatically once they pass; they stop when the goal finishes.
 *  - For target goals, scheduled deposits stop once the target is reached (the last one is cut
 *    short), and start again if money is taken out.
 *  - Expense payments made from the goal count as money spent from it.
 */
export function buildSavingsFlows(
  goal: SavingsGoal,
  savings: SavingsContext,
  expensesCtx: SavingsExpensesContext,
  today: ISODate,
  until: ISODate
): SavingsFlow[] {
  type Draft = Omit<SavingsFlow, 'balanceAfter' | 'upcoming'>;
  const drafts: Draft[] = [];
  const scheduleEnd = goal.completedAt ? minISO(goal.completedAt, until) : until;

  for (const sched of savings.schedules) {
    if (sched.goalId !== goal.id) continue;
    if (sched.recurrence.startDate > scheduleEnd) continue;
    for (const occ of expandIncomeSchedule(sched, savings.overrides, sched.recurrence.startDate, scheduleEnd)) {
      drafts.push({
        key: `schedule::${sched.id}::${occ.originalDate}`,
        origin: 'schedule',
        type: 'deposit',
        date: occ.date,
        amount: occ.amount,
        plannedAmount: occ.plannedAmount,
        name: sched.name,
        note: occ.note ?? sched.note,
        skipped: occ.skipped,
        edited: occ.edited,
        scheduleId: sched.id,
        originalDate: occ.originalDate,
        scheduledDate: occ.scheduledDate,
        dateNote: occ.note,
      });
    }
  }

  for (const e of savings.entries) {
    if (e.goalId !== goal.id || e.date > until) continue;
    drafts.push({
      key: `entry::${e.id}`,
      origin: 'entry',
      type: e.type,
      date: e.date,
      amount: e.amount,
      name: e.name,
      note: e.note,
      entryId: e.id,
    });
  }

  for (const p of expensesCtx.payments) {
    if (p.savingsGoalId !== goal.id || p.date > until) continue;
    const label = paymentLabel(p, expensesCtx);
    drafts.push({
      key: `payment::${p.id}`,
      origin: 'payment',
      type: 'spend',
      date: p.date,
      amount: p.amount,
      name: `Paid: ${label.name}`,
      note: p.note,
      paymentId: p.id,
      expenseId: label.expenseId,
    });
  }

  drafts.sort((a, b) => a.date.localeCompare(b.date) || TYPE_ORDER[a.type] - TYPE_ORDER[b.type]);

  const target = goalTarget(goal, expensesCtx.parts);
  const capAt = target !== null && target > 0 ? target : null;
  const flows: SavingsFlow[] = [];
  let balance = 0;
  for (const d of drafts) {
    let amount = d.amount;
    let capped = false;
    if (d.origin === 'schedule' && !d.skipped && capAt !== null) {
      const room = capAt - balance;
      if (room <= 0) continue; // target reached: this date is not saved
      if (amount > room) {
        amount = room;
        capped = true;
      }
    }
    if (!d.skipped) balance += savingsFlowSign(d.type) * amount;
    flows.push({ ...d, amount, capped: capped || undefined, upcoming: d.date > today, balanceAfter: balance });
  }
  return flows;
}

/** Balance of the goal at the end of `date`. */
export function savingsBalanceOn(flows: SavingsFlow[], date: ISODate): Money {
  let bal = 0;
  for (const f of flows) {
    if (f.date > date) break;
    bal = f.balanceAfter;
  }
  return bal;
}

/** How far ahead to build a goal's flows for its page. */
export function savingsForecastEnd(goal: SavingsGoal, today: ISODate, horizonMonths: number): ISODate {
  const horizon = addMonthsISO(today, Math.max(1, horizonMonths || 12));
  if (goal.kind === 'open' || goal.completedAt) return horizon;
  return maxISO(addYearsISO(today, FORECAST_YEARS), goal.targetDate ?? today);
}

/** Totals, progress, milestones, forecast and a chart series for one goal. */
export function summarizeSavingsGoal(
  goal: SavingsGoal,
  flows: SavingsFlow[],
  savings: SavingsContext,
  expensesCtx: SavingsExpensesContext,
  today: ISODate,
  horizonMonths: number
): SavingsGoalSummary {
  const target = goalTarget(goal, expensesCtx.parts);
  const counted = flows.filter((f) => !f.skipped);
  const past = counted.filter((f) => !f.upcoming);
  const sum = (type: SavingsEntryType) => past.filter((f) => f.type === type).reduce((s, f) => s + f.amount, 0);
  const balance = savingsBalanceOn(counted, today);

  // A finished goal shows what it held when it finished: everything before that day, plus
  // that day's deposits (the purchase on that day is what it was saved for)
  let saved = balance;
  if (goal.completedAt) {
    saved = 0;
    for (const f of counted) {
      if (f.date > goal.completedAt) break;
      if (f.date === goal.completedAt && f.type !== 'deposit') continue;
      saved += savingsFlowSign(f.type) * f.amount;
    }
  }

  const hasTarget = target !== null && target > 0;
  const status: SavingsGoalSummary['status'] = goal.completedAt
    ? 'completed'
    : hasTarget && balance >= target
      ? 'reached'
      : 'active';

  // When the balance last went from below the target to at or above it (on or before today)
  let reachedDate: ISODate | null = null;
  if (hasTarget) {
    let prev = 0;
    for (const f of past) {
      if (prev < target && f.balanceAfter >= target) reachedDate = f.date;
      else if (f.balanceAfter < target) reachedDate = null;
      prev = f.balanceAfter;
    }
    if (goal.completedAt && goal.outcome === 'reached' && !reachedDate) {
      reachedDate = goal.completedAt;
    }
  }

  let projectedReachDate: ISODate | null = null;
  if (hasTarget && status === 'active') {
    projectedReachDate = counted.find((f) => f.upcoming && f.balanceAfter >= target)?.date ?? null;
  }

  const milestones: SavingsMilestone[] = [];
  if (hasTarget) {
    const limit = goal.completedAt ?? '9999-12-31';
    for (const percent of [25, 50, 75, 100] as const) {
      const amount = Math.round((target * percent) / 100);
      const hit = counted.find((f) => f.date <= limit && f.balanceAfter >= amount);
      milestones.push({ percent, amount, date: hit?.date ?? null, projected: hit ? hit.date > today : false });
    }
  }

  let targetDateStatus: SavingsGoalSummary['targetDateStatus'] = null;
  let neededPerMonth: Money | null = null;
  if (hasTarget && goal.targetDate && status === 'active') {
    if (goal.targetDate < today) {
      targetDateStatus = 'missed';
    } else {
      targetDateStatus = projectedReachDate && projectedReachDate <= goal.targetDate ? 'on_track' : 'behind';
      const months = Math.max(1, diffDaysISO(goal.targetDate, today) / DAYS_PER_MONTH);
      neededPerMonth = Math.ceil(Math.max(0, target - balance) / months);
    }
  }

  const monthStart = `${today.slice(0, 8)}01`;
  const thisMonth = past
    .filter((f) => f.date >= monthStart)
    .reduce((s, f) => s + savingsFlowSign(f.type) * f.amount, 0);

  // Growth per month since the end of the first day (so a starting balance isn't counted as
  // monthly saving), over at most the last 12 months
  const windowStart = maxISO(past[0]?.date ?? today, addMonthsISO(today, -12));
  const windowMonths = Math.max(1, diffDaysISO(today, windowStart) / DAYS_PER_MONTH);
  const averagePerMonth = Math.round((balance - savingsBalanceOn(counted, windowStart)) / windowMonths);

  // Scheduled per month: what the schedules put in over the next year (before any target cap)
  let scheduledNextYear = 0;
  if (!goal.completedAt) {
    const yearOut = addYearsISO(today, 1);
    for (const sched of savings.schedules) {
      if (sched.goalId !== goal.id) continue;
      scheduledNextYear += expand(sched.recurrence, addDaysISO(today, 1), yearOut).length * sched.amount;
    }
  }

  const nextDeposit = counted.find((f) => f.upcoming && f.type === 'deposit');
  const nextDepositDate = nextDeposit?.date ?? null;
  const nextDepositAmount = nextDepositDate
    ? counted.filter((f) => f.upcoming && f.type === 'deposit' && f.date === nextDepositDate).reduce((s, f) => s + f.amount, 0)
    : 0;

  const expense = goal.expenseId ? expensesCtx.expenses.find((e) => e.id === goal.expenseId) : undefined;
  const partIds = new Set(goal.partIds);
  const linkedParts = expensesCtx.parts
    .filter((p) => partIds.has(p.id))
    .map((p) => ({ id: p.id, name: p.name, price: p.price, isPlanned: p.isPlanned }));

  // Chart: balance after each date with activity, plus today. Forecast runs to the reach date
  // (target goals) or the upcoming horizon. A finished goal's chart is the story of the saving: it
  // ends on the day it finished at what it held then (`saved`), so paying for the thing it was
  // saved for doesn't show as a drop. That payment and anything after are in the history.
  const horizon = addMonthsISO(today, Math.max(1, horizonMonths || 12));
  const seriesEnd = goal.completedAt
    ? goal.completedAt
    : projectedReachDate
      ? projectedReachDate
      : maxISO(goal.targetDate ?? horizon, horizon);
  const byDate = new Map<ISODate, Money>();
  for (const f of counted) {
    if (f.date > seriesEnd) break;
    byDate.set(f.date, f.balanceAfter);
  }
  if (goal.completedAt) {
    if (byDate.size > 0) byDate.set(goal.completedAt, saved);
  } else if (byDate.size > 0 || goal.targetDate) {
    byDate.set(today, balance);
  }
  let series: SavingsSeriesPoint[] = [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, value]) => ({ date, saved: value, projected: date > today }));
  // Carry the line to the target date so the chart shows the gap
  if (goal.targetDate && !goal.completedAt && series.length > 0 && goal.targetDate > series[series.length - 1].date) {
    series.push({ date: goal.targetDate, saved: series[series.length - 1].saved, projected: goal.targetDate > today });
  }
  if (series.length > MAX_SERIES_POINTS) {
    const step = Math.ceil(series.length / MAX_SERIES_POINTS);
    series = series.filter((p, i) => i % step === 0 || i === series.length - 1 || p.date === today);
  }

  return {
    goal,
    status,
    target,
    saved,
    balance,
    progress: hasTarget ? saved / target : null,
    remaining: target !== null ? Math.max(0, target - (goal.completedAt ? saved : balance)) : null,
    depositedSoFar: sum('deposit'),
    withdrawnSoFar: sum('withdrawal'),
    spentSoFar: sum('spend'),
    thisMonth,
    averagePerMonth,
    scheduledPerMonth: Math.round(scheduledNextYear / 12),
    reachedDate,
    projectedReachDate,
    targetDateStatus,
    neededPerMonth,
    nextDepositDate,
    nextDepositAmount,
    milestones,
    expense: expense ? { id: expense.id, name: expense.name, icon: expense.icon, color: expense.color } : null,
    linkedParts,
    scheduleCount: savings.schedules.filter((s) => s.goalId === goal.id).length,
    series,
  };
}

/** The flows for a goal's page and its summary. */
export function savingsGoalData(
  goal: SavingsGoal,
  savings: SavingsContext,
  expensesCtx: SavingsExpensesContext,
  today: ISODate,
  horizonMonths: number
): { flows: SavingsFlow[]; summary: SavingsGoalSummary } {
  const flows = buildSavingsFlows(goal, savings, expensesCtx, today, savingsForecastEnd(goal, today, horizonMonths));
  return { flows, summary: summarizeSavingsGoal(goal, flows, savings, expensesCtx, today, horizonMonths) };
}

/**
 * When a goal loses its expense or its last part, it keeps the target it had as a custom amount
 * (so the progress shown doesn't suddenly change).
 */
export function detachedGoalTarget(
  goal: SavingsGoal,
  parts: Part[]
): Pick<SavingsGoal, 'targetSource' | 'targetAmount'> {
  if (goal.targetSource !== 'parts' || goal.completedAt) return { targetSource: 'custom', targetAmount: goal.targetAmount };
  return { targetSource: 'custom', targetAmount: goalTarget(goal, parts) ?? 0 };
}

/** Goal that saves for this part, if any (still running). */
export function activeGoalForPart(partId: string, goals: SavingsGoal[]): SavingsGoal | undefined {
  return goals.find((g) => !g.completedAt && g.partIds.includes(partId));
}

/** Closing a goal by hand: "reached" when the target was saved, otherwise "closed". */
export function closeGoalOutcome(goal: SavingsGoal, parts: Part[], balance: Money): SavingsGoalOutcome {
  const target = goalTarget(goal, parts);
  return target !== null && target > 0 && balance >= target ? 'reached' : 'closed';
}

export interface SavingsPurchasePlan {
  /** The parts being bought, now committed. */
  partUpdates: Part[];
  /** Payments to log on those parts (mode 'full'). */
  payments: Omit<Payment, 'id'>[];
  /** Mode 'plan': how much of the down payment comes from savings. */
  downPaymentFromSavings: Money;
  goalUpdate: SavingsGoal;
  fromSavings: Money;
  fromCash: Money;
}

/** Thrown for a purchase that can't be done (the server answers 400). */
export class SavingsPurchaseError extends Error {}

/**
 * "Mark as bought": works out what changes when a goal's planned parts are bought.
 *  - full: each part is paid in full; savings pays what it can (in part order), cash the rest.
 *  - plan: the parts go on an installment plan; savings pays what it can of the down payment.
 * The goal finishes on the purchase date: "reached" when the full target was saved, otherwise
 * "bought early" or "financed".
 */
export function planSavingsPurchase(
  goal: SavingsGoal,
  input: SavingsPurchaseInput,
  savings: SavingsContext,
  expensesCtx: SavingsExpensesContext,
  today: ISODate
): SavingsPurchasePlan {
  if (goal.completedAt) throw new SavingsPurchaseError('This goal is already finished');
  if (!goal.expenseId) throw new SavingsPurchaseError('This goal is not saving for an expense');
  const ids = new Set(goal.partIds);
  const parts = expensesCtx.parts.filter((p) => ids.has(p.id) && p.isPlanned && p.expenseId === goal.expenseId);
  if (parts.length === 0) throw new SavingsPurchaseError('None of the linked parts are still planned');

  const target = goalTarget(goal, expensesCtx.parts);
  const flows = buildSavingsFlows(goal, savings, expensesCtx, today, input.date);
  const available = Math.max(0, savingsBalanceOn(flows.filter((f) => !f.skipped), input.date));
  const reached = target !== null && target > 0 && available >= target;

  const partUpdates: Part[] = [];
  const payments: Omit<Payment, 'id'>[] = [];
  let fromSavings = 0;
  let fromCash = 0;
  let downPaymentFromSavings = 0;

  if (input.mode === 'full') {
    let left = available;
    for (const part of parts) {
      partUpdates.push({ ...part, isPlanned: false, paymentMode: 'full' });
      const savingsPart = Math.min(part.price, left);
      const cashPart = part.price - savingsPart;
      left -= savingsPart;
      fromSavings += savingsPart;
      fromCash += cashPart;
      if (savingsPart > 0) {
        payments.push({
          date: input.date,
          amount: savingsPart,
          targetType: 'part',
          targetId: part.id,
          savingsGoalId: goal.id,
          note: `From savings: ${goal.name}`,
        });
      }
      if (cashPart > 0) {
        payments.push({ date: input.date, amount: cashPart, targetType: 'part', targetId: part.id, note: 'Paid in cash' });
      }
    }
  } else {
    const plan = input.plan;
    if (!plan) throw new SavingsPurchaseError('Fill in the installment plan');
    const allocated = new Set(plan.partAllocations.map((a) => a.partId));
    if (parts.some((p) => !allocated.has(p.id)) || [...allocated].some((pid) => !parts.some((p) => p.id === pid))) {
      throw new SavingsPurchaseError("The plan must cover exactly the goal's planned parts");
    }
    downPaymentFromSavings = Math.min(available, plan.downPayment);
    fromSavings = downPaymentFromSavings;
    fromCash = parts.reduce((s, p) => s + p.price, 0) - fromSavings;
  }

  return {
    partUpdates,
    payments,
    downPaymentFromSavings,
    fromSavings,
    fromCash,
    goalUpdate: {
      ...goal,
      completedAt: input.date,
      outcome: reached ? 'reached' : input.mode === 'full' ? 'bought_early' : 'financed',
      targetAmount: target ?? 0,
    },
  };
}
