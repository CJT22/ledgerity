import {
  Expense,
  IncomeCostCategory,
  IncomeEntry,
  IncomeFlow,
  IncomeFlowType,
  IncomeSchedule,
  IncomeScheduleOverride,
  IncomeSeriesPoint,
  IncomeSource,
  IncomeSourceSummary,
  IncomeValuation,
  InstallmentPlan,
  ISODate,
  Money,
  Part,
  Payment,
  Settings,
} from '../types';
import { addDaysISO, addMonthsISO, maxISO } from './date';
import { getExpenseRelatedPayments, summarizeExpense } from './expense';
import { expand } from './recurrence';

/** Everything on the Income page, as the projection engine and queries need it. */
export interface IncomeContext {
  sources: IncomeSource[];
  schedules: IncomeSchedule[];
  overrides: IncomeScheduleOverride[];
  entries: IncomeEntry[];
  valuations: IncomeValuation[];
}

/** The Expenses data needed to count linked expenses as costs of a source. */
export interface IncomeExpensesContext {
  expenses: Expense[];
  parts: Part[];
  plans: InstallmentPlan[];
  payments: Payment[];
}

/** Money coming to you (+1) or leaving you (−1). */
export function incomeFlowSign(type: IncomeFlowType): 1 | -1 {
  return type === 'income' || type === 'withdrawal' ? 1 : -1;
}

const TYPE_ORDER: Record<IncomeFlowType, number> = { income: 0, withdrawal: 1, contribution: 2, cost: 3 };

/** How far around a range to expand, so dates moved into it from outside are still found. */
const MOVE_MARGIN_DAYS = 40;

export interface IncomeScheduleOccurrence {
  originalDate: ISODate;
  /** The day the schedule puts this date on, before any change for that date. */
  scheduledDate: ISODate;
  date: ISODate;
  amount: Money;
  plannedAmount: Money;
  skipped: boolean;
  edited: boolean;
  note?: string;
}

/** Dates of a schedule that land in [from, to], with per-date changes applied. */
export function expandIncomeSchedule(
  // Also used for savings schedules, which have the same shape
  schedule: Pick<IncomeSchedule, 'id' | 'amount' | 'recurrence'>,
  overrides: Pick<IncomeScheduleOverride, 'scheduleId' | 'originalDate' | 'skipped' | 'movedToDate' | 'amount' | 'note'>[],
  from: ISODate,
  to: ISODate
): IncomeScheduleOccurrence[] {
  const byDate = new Map<ISODate, (typeof overrides)[number]>();
  for (const ov of overrides) if (ov.scheduleId === schedule.id) byDate.set(ov.originalDate, ov);

  const out: IncomeScheduleOccurrence[] = [];
  for (const occ of expand(schedule.recurrence, addDaysISO(from, -MOVE_MARGIN_DAYS), addDaysISO(to, MOVE_MARGIN_DAYS))) {
    const ov = byDate.get(occ.originalDate);
    const date = ov?.movedToDate ?? occ.effectiveDate;
    if (date < from || date > to) continue;
    const amount = ov?.amount ?? schedule.amount;
    const skipped = Boolean(ov?.skipped);
    out.push({
      originalDate: occ.originalDate,
      scheduledDate: occ.effectiveDate,
      date,
      amount,
      plannedAmount: schedule.amount,
      skipped,
      edited:
        skipped ||
        (ov?.movedToDate !== undefined && ov.movedToDate !== occ.effectiveDate) ||
        (ov?.amount !== undefined && ov.amount !== schedule.amount),
      note: ov?.note,
    });
  }
  return out;
}

/** Expenses tagged with this source. */
export function linkedExpensesOf(sourceId: string, ctx: IncomeExpensesContext): Expense[] {
  return ctx.expenses.filter((e) => e.incomeSourceId === sourceId);
}

/**
 * Every dated amount of a source, oldest first: schedule dates (past ones count automatically),
 * logged entries, payments on linked expenses, and what is still owed on them.
 */
export function buildIncomeFlows(
  source: IncomeSource,
  income: IncomeContext,
  expensesCtx: IncomeExpensesContext,
  settings: Pick<Settings, 'upcomingHorizonMonths'>,
  today: ISODate
): IncomeFlow[] {
  const horizonEnd = addMonthsISO(today, Math.max(1, settings.upcomingHorizonMonths || 12));
  const flows: IncomeFlow[] = [];

  for (const sched of income.schedules) {
    if (sched.sourceId !== source.id) continue;
    for (const occ of expandIncomeSchedule(sched, income.overrides, sched.recurrence.startDate, horizonEnd)) {
      flows.push({
        key: `schedule::${sched.id}::${occ.originalDate}`,
        origin: 'schedule',
        type: sched.type,
        date: occ.date,
        amount: occ.amount,
        plannedAmount: occ.plannedAmount,
        name: sched.name,
        category: sched.type === 'cost' ? sched.category ?? 'other' : undefined,
        note: occ.note ?? sched.note,
        upcoming: occ.date > today,
        skipped: occ.skipped,
        edited: occ.edited,
        scheduleId: sched.id,
        originalDate: occ.originalDate,
        scheduledDate: occ.scheduledDate,
        dateNote: occ.note,
      });
    }
  }

  for (const e of income.entries) {
    if (e.sourceId !== source.id) continue;
    flows.push({
      key: `entry::${e.id}`,
      origin: 'entry',
      type: e.type,
      date: e.date,
      amount: e.amount,
      name: e.name,
      category: e.type === 'cost' ? e.category ?? 'other' : undefined,
      note: e.note,
      upcoming: e.date > today,
      entryId: e.id,
    });
  }

  for (const exp of linkedExpensesOf(source.id, expensesCtx)) {
    const parts = expensesCtx.parts.filter((p) => p.expenseId === exp.id);
    const plans = expensesCtx.plans.filter((pl) => pl.expenseId === exp.id);
    for (const p of getExpenseRelatedPayments(parts, plans, expensesCtx.payments)) {
      flows.push({
        key: `expense_payment::${p.id}`,
        origin: 'expense',
        type: 'cost',
        date: p.date,
        amount: p.amount,
        name: exp.name,
        note: p.note,
        upcoming: p.date > today,
        expenseId: exp.id,
      });
    }
    // What is still owed: dated dues only (overdue ones are expected today)
    const summary = summarizeExpense(exp, parts, plans, expensesCtx.payments, settings, today);
    for (const sched of summary.planSchedules) {
      for (const due of sched.dues) {
        const rem = Math.max(0, due.amount - due.paid);
        if (rem <= 0 || due.dueDate > horizonEnd) continue;
        flows.push({
          key: `expense_due::${sched.plan.id}::${due.seq}`,
          origin: 'expense',
          type: 'cost',
          date: maxISO(due.dueDate, today),
          amount: rem,
          name: `${exp.name} — ${sched.plan.name}`,
          upcoming: true,
          expenseId: exp.id,
        });
      }
    }
  }

  flows.sort((a, b) => a.date.localeCompare(b.date) || TYPE_ORDER[a.type] - TYPE_ORDER[b.type]);
  return flows;
}

const MAX_SERIES_POINTS = 300;

/** Value of an investment on `date`: the last value update, plus money put in or taken out since. */
function valueOn(
  date: ISODate,
  valuations: IncomeValuation[],
  flows: IncomeFlow[]
): Money | null {
  const last = [...valuations].filter((v) => v.date <= date).sort((a, b) => a.date.localeCompare(b.date)).pop();
  let value = last ? last.value : 0;
  let any = Boolean(last);
  for (const f of flows) {
    if (f.skipped || f.date > date) continue;
    if (last && f.date <= last.date) continue;
    if (f.type === 'contribution') {
      value += f.amount;
      any = true;
    } else if (f.type === 'withdrawal') {
      value -= f.amount;
      any = true;
    }
  }
  return any ? value : null;
}

/** Totals, profit standing, investment growth and a chart series for one source. */
export function summarizeIncomeSource(
  source: IncomeSource,
  flows: IncomeFlow[],
  valuations: IncomeValuation[],
  today: ISODate,
  linked: { remaining: Money; count: number; scheduleCount: number }
): IncomeSourceSummary {
  const sourceValuations = valuations
    .filter((v) => v.sourceId === source.id)
    .sort((a, b) => a.date.localeCompare(b.date));
  const counted = flows.filter((f) => !f.skipped);
  const past = counted.filter((f) => !f.upcoming);
  const upcoming = counted.filter((f) => f.upcoming);
  const sum = (list: IncomeFlow[], type: IncomeFlowType) =>
    list.filter((f) => f.type === type).reduce((s, f) => s + f.amount, 0);

  const earnedSoFar = sum(past, 'income');
  const costsSoFar = sum(past, 'cost');
  const contributedSoFar = sum(past, 'contribution');
  const withdrawnSoFar = sum(past, 'withdrawal');

  const costBreakdown: IncomeSourceSummary['costBreakdown'] = { setup: 0, operating: 0, tax: 0, other: 0, expenses: 0 };
  for (const f of past) {
    if (f.type !== 'cost') continue;
    const k: IncomeCostCategory | 'expenses' = f.origin === 'expense' ? 'expenses' : f.category ?? 'other';
    costBreakdown[k] += f.amount;
  }

  const isInvestment = source.kind === 'investment';
  const pastValuations = sourceValuations.filter((v) => v.date <= today);
  const lastValuation = pastValuations[pastValuations.length - 1] ?? null;
  const hasInvestmentData = contributedSoFar > 0 || withdrawnSoFar > 0 || pastValuations.length > 0;
  const currentValue = hasInvestmentData ? valueOn(today, pastValuations, past) : null;
  const gain =
    currentValue !== null ? currentValue + withdrawnSoFar + earnedSoFar - contributedSoFar - costsSoFar : null;
  const returnRate = gain !== null && contributedSoFar > 0 ? gain / contributedSoFar : null;

  // Running profit (income − costs; contributions count as money spent, withdrawals as money
  // back, unless this is an investment where its value is tracked separately)
  const delta = (f: IncomeFlow): Money => {
    if (isInvestment && (f.type === 'contribution' || f.type === 'withdrawal')) return 0;
    return incomeFlowSign(f.type) * f.amount;
  };

  let running = 0;
  let breakEvenDate: ISODate | null = null;
  for (const f of past) {
    const before = running;
    running += delta(f);
    if (before < 0 && running >= 0) breakEvenDate = f.date;
    else if (running < 0) breakEvenDate = null;
  }
  const pastNet = running;
  let projectedBreakEvenDate: ISODate | null = null;
  if (pastNet < 0) {
    let r = pastNet;
    for (const f of upcoming) {
      r += delta(f);
      if (r >= 0) {
        projectedBreakEvenDate = f.date;
        break;
      }
    }
  }

  const netSoFar = isInvestment ? gain ?? earnedSoFar - costsSoFar : pastNet;
  const hasActivity = past.length > 0 || pastValuations.length > 0;
  const standing: IncomeSourceSummary['standing'] = !hasActivity
    ? 'no_activity'
    : (isInvestment ? netSoFar : pastNet) >= 0
      ? 'profit'
      : 'recovering';

  const upcomingIncomeFlows = upcoming.filter((f) => f.type === 'income');
  const nextIncomeDate = upcomingIncomeFlows[0]?.date ?? null;
  const nextIncomeAmount = nextIncomeDate
    ? upcomingIncomeFlows.filter((f) => f.date === nextIncomeDate).reduce((s, f) => s + f.amount, 0)
    : 0;
  const in30 = addDaysISO(today, 30);
  const expectedNext30Days = upcomingIncomeFlows.filter((f) => f.date <= in30).reduce((s, f) => s + f.amount, 0);

  // Chart series: one point per date with activity (and today), cumulative
  const dates = new Set<ISODate>(counted.map((f) => f.date));
  for (const v of sourceValuations) dates.add(v.date);
  if (dates.size > 0) dates.add(today);
  const sortedDates = [...dates].sort();
  const series: IncomeSeriesPoint[] = [];
  let ci = 0;
  let inc = 0;
  let cost = 0;
  let inv = 0;
  let net = 0;
  const gainToday = gain ?? 0;
  for (const d of sortedDates) {
    while (ci < counted.length && counted[ci].date <= d) {
      const f = counted[ci];
      if (f.type === 'income') inc += f.amount;
      else if (f.type === 'cost') cost += f.amount;
      else if (f.type === 'contribution') inv += f.amount;
      else inv -= f.amount;
      net += delta(f);
      ci++;
    }
    const projected = d > today;
    const point: IncomeSeriesPoint = { date: d, income: inc, costs: cost, net, projected };
    if (isInvestment) {
      point.invested = inv;
      const value = projected ? null : valueOn(d, sourceValuations, counted);
      point.value = value;
      // Gain over time while values are known; after today, the gain so far plus expected
      // income and costs (value changes cannot be predicted)
      point.net = projected
        ? gainToday + (inc - earnedSoFar) - (cost - costsSoFar)
        : (value ?? inv) - inv + inc - cost;
    }
    series.push(point);
  }

  return {
    source,
    earnedSoFar,
    costsSoFar,
    netSoFar,
    costBreakdown,
    standing,
    breakEvenDate,
    projectedBreakEvenDate,
    contributedSoFar,
    withdrawnSoFar,
    currentValue,
    lastValuation,
    gain,
    returnRate,
    nextIncomeDate,
    nextIncomeAmount,
    expectedNext30Days,
    upcomingIncome: upcomingIncomeFlows.reduce((s, f) => s + f.amount, 0),
    upcomingCosts: upcoming.filter((f) => f.type === 'cost').reduce((s, f) => s + f.amount, 0),
    linkedExpensesRemaining: linked.remaining,
    linkedExpenseCount: linked.count,
    scheduleCount: linked.scheduleCount,
    series: downsample(series, today),
  };
}

/** Keeps charts light for daily schedules over long periods; always keeps today and the ends. */
function downsample(series: IncomeSeriesPoint[], today: ISODate): IncomeSeriesPoint[] {
  if (series.length <= MAX_SERIES_POINTS) return series;
  const step = Math.ceil(series.length / MAX_SERIES_POINTS);
  return series.filter((p, i) => i % step === 0 || i === series.length - 1 || p.date === today);
}
