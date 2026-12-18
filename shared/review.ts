/**
 * The Review page: what actually happened in a month or a year, across Expenses, Income and
 * Savings. Only dates up to today count; nothing planned or projected is included.
 */
import { addMonthsISO, clampDayInMonth, endOfMonthISO, formatDisplayDate } from './domain';
import { BadRequestError, describePayment, incomeSourceData, savingsContext, savingsGoalFlows } from './queries';
import { AppState, ISODate, Money, ReviewData, ReviewDay, ReviewDayItem, ReviewMonth, ReviewTotals } from './types';

type Bucket = 'earned' | 'spent' | 'setAside' | 'paidFromSavings';

/** One dated amount that counts toward the review (setAside is signed: money taken back is negative). */
interface Line {
  date: ISODate;
  bucket: Bucket | null;
  amount: Money;
  expense?: { id: string; fromSavings: boolean };
  income?: { id: string; part: 'earned' | 'costs' | 'setAside' };
  goal?: { id: string; part: 'deposited' | 'withdrawn' | 'spent' };
}

const PERIOD_RE = /^(\d{4})(?:-(0[1-9]|1[0-2]))?$/;

/** Everything that happened on or before today, as review lines. */
function collectLines(state: AppState, today: ISODate): Line[] {
  const lines: Line[] = [];

  for (const p of state.payments) {
    if (p.date > today) continue;
    const { expense } = describePayment(state, p);
    const fromSavings = Boolean(p.savingsGoalId);
    lines.push({
      date: p.date,
      bucket: fromSavings ? 'paidFromSavings' : 'spent',
      amount: p.amount,
      expense: expense ? { id: expense.id, fromSavings } : undefined,
    });
  }

  for (const src of state.incomeSources ?? []) {
    for (const f of incomeSourceData(state, src.id, today).flows) {
      // Payments on linked expenses are already counted above
      if (f.origin === 'expense' || f.skipped || f.date > today) continue;
      if (f.type === 'income') lines.push({ date: f.date, bucket: 'earned', amount: f.amount, income: { id: src.id, part: 'earned' } });
      else if (f.type === 'cost') lines.push({ date: f.date, bucket: 'spent', amount: f.amount, income: { id: src.id, part: 'costs' } });
      else if (f.type === 'contribution')
        lines.push({ date: f.date, bucket: 'setAside', amount: f.amount, income: { id: src.id, part: 'setAside' } });
      else lines.push({ date: f.date, bucket: 'setAside', amount: -f.amount, income: { id: src.id, part: 'setAside' } });
    }
  }

  for (const goal of savingsContext(state).goals) {
    for (const f of savingsGoalFlows(state, goal.id, today, today)) {
      if (f.skipped) continue;
      if (f.type === 'deposit') {
        lines.push({ date: f.date, bucket: 'setAside', amount: f.amount, goal: { id: goal.id, part: 'deposited' } });
      } else if (f.type === 'withdrawal') {
        lines.push({ date: f.date, bucket: 'setAside', amount: -f.amount, goal: { id: goal.id, part: 'withdrawn' } });
      } else {
        // Expense payments from savings are already counted (with their payment); only the goal's own list shows them
        lines.push({
          date: f.date,
          bucket: f.origin === 'payment' ? null : 'paidFromSavings',
          amount: f.amount,
          goal: { id: goal.id, part: 'spent' },
        });
      }
    }
  }

  return lines;
}

function totalsOf(lines: Line[], from: ISODate, to: ISODate): ReviewTotals {
  const t = { earned: 0, spent: 0, setAside: 0, paidFromSavings: 0 };
  for (const l of lines) {
    if (l.bucket && l.date >= from && l.date <= to) t[l.bucket] += l.amount;
  }
  return { ...t, leftOver: t.earned - t.spent - t.setAside };
}

function periodRange(period: string): { kind: 'month' | 'year'; from: ISODate; to: ISODate } {
  const m = PERIOD_RE.exec(period);
  if (!m) throw new BadRequestError('Use a month like 2026-12 or a year like 2026');
  if (m[2]) {
    const from = `${m[1]}-${m[2]}-01`;
    return { kind: 'month', from, to: endOfMonthISO(from) };
  }
  return { kind: 'year', from: `${m[1]}-01-01`, to: `${m[1]}-12-31` };
}

type Running = { earned: Money; spent: Money; setAside: Money };

/** Running totals for each day of the month starting at `monthFrom` (`length` days). */
function runningTotals(lines: Line[], monthFrom: ISODate, length: number): Running[] {
  const prefix = monthFrom.slice(0, 7);
  const daily: Running[] = Array.from({ length }, () => ({ earned: 0, spent: 0, setAside: 0 }));
  for (const l of lines) {
    if (!l.date.startsWith(prefix)) continue;
    if (l.bucket === 'earned' || l.bucket === 'spent' || l.bucket === 'setAside') daily[Number(l.date.slice(8, 10)) - 1][l.bucket] += l.amount;
  }
  const run = { earned: 0, spent: 0, setAside: 0 };
  return daily.map((d) => ({
    earned: (run.earned += d.earned),
    spent: (run.spent += d.spent),
    setAside: (run.setAside += d.setAside),
  }));
}

/** What a line is called in the month chart's tooltip. */
function lineName(state: AppState, l: Line): string {
  if (l.expense) return state.expenses.find((e) => e.id === l.expense!.id)?.name ?? 'Payment';
  if (l.income) {
    const name = (state.incomeSources ?? []).find((s) => s.id === l.income!.id)?.name ?? 'Income';
    return l.income.part === 'costs' ? `${name} (costs)` : name;
  }
  if (l.goal) return (state.savingsGoals ?? []).find((g) => g.id === l.goal!.id)?.name ?? 'Savings';
  return 'Other';
}

/** One entry per day of a month: running totals, the month before's, and what happened that day. */
function buildDays(state: AppState, lines: Line[], from: ISODate, to: ISODate, prevFrom: ISODate, prevTo: ISODate, today: ISODate): ReviewDay[] {
  const length = Number(to.slice(8, 10));
  const prevLength = Number(prevTo.slice(8, 10));
  const run = runningTotals(lines, from, length);
  const prevRun = runningTotals(lines, prevFrom, prevLength);

  // That day's items, added up per expense, income source or goal (two payments on one expense show once).
  // Zero amounts (an income or deposit recorded as 0) moved no money, so they aren't listed.
  const items = new Map<ISODate, Map<string, ReviewDayItem>>();
  for (const l of lines) {
    if (!l.bucket || l.amount === 0 || l.date < from || l.date > to) continue;
    const name = lineName(state, l);
    const owner = l.expense ? `e:${l.expense.id}` : l.income ? `i:${l.income.id}` : l.goal ? `g:${l.goal.id}` : '';
    const key = `${l.bucket}|${owner}|${l.amount < 0 ? '-' : '+'}`;
    const day = items.get(l.date) ?? new Map<string, ReviewDayItem>();
    const item = day.get(key) ?? { name, bucket: l.bucket, amount: 0 };
    item.amount += l.amount;
    day.set(key, item);
    items.set(l.date, day);
  }

  return run.map((r, i) => {
    const date = `${from.slice(0, 8)}${String(i + 1).padStart(2, '0')}`;
    // Same day of the month before; on the last day, its last day (so Oct 31 isn't left out next to Nov 30)
    const p = prevRun[i === length - 1 ? prevLength - 1 : Math.min(i, prevLength - 1)];
    const past = date <= today;
    return {
      date,
      day: i + 1,
      earned: past ? r.earned : null,
      spent: past ? r.spent : null,
      setAside: past ? r.setAside : null,
      prevEarned: p.earned,
      prevSpent: p.spent,
      prevSetAside: p.setAside,
      items: [...(items.get(date)?.values() ?? [])].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)),
    };
  });
}

const monthLabel = (from: ISODate) => formatDisplayDate(from, 'MMMM yyyy');

/** The period before `period` (the month or year just before it). */
export function previousPeriod(period: string): string {
  const { kind, from } = periodRange(period);
  return kind === 'month' ? addMonthsISO(from, -1).slice(0, 7) : String(Number(from.slice(0, 4)) - 1);
}

/** The period after `period`. */
export function nextPeriod(period: string): string {
  const { kind, from } = periodRange(period);
  return kind === 'month' ? addMonthsISO(from, 1).slice(0, 7) : String(Number(from.slice(0, 4)) + 1);
}

export function buildReview(state: AppState, period: string, today: ISODate): ReviewData {
  const { kind, from, to } = periodRange(period);
  const lines = collectLines(state, today);
  const inPeriod = lines.filter((l) => l.date >= from && l.date <= to);

  const prev = previousPeriod(period);
  const prevRange = periodRange(prev);
  // A period still going is compared with the same stretch of the one before (Nov 1–15 with Oct 1–15),
  // not with all of it
  const partial = from <= today && today <= to;
  // Same day of the month (month) or same date (year), clamped: Mar 31 → Feb 28, Feb 29 → Feb 28
  const prevYear = Number(prevRange.from.slice(0, 4));
  const prevTo = !partial
    ? prevRange.to
    : prevRange.kind === 'month'
      ? clampDayInMonth(prevYear, Number(prevRange.from.slice(5, 7)) - 1, Number(today.slice(8, 10)))
      : clampDayInMonth(prevYear, Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)));
  // "Nov 1–15" or "2025 (to Dec 15)" for a period still going; "November 2026" or "2025" otherwise
  const prevLabel = partial
    ? prevRange.kind === 'month'
      ? `${formatDisplayDate(prevRange.from, 'MMM d')}–${formatDisplayDate(prevTo, 'd')}`
      : `${prevRange.from.slice(0, 4)} (to ${formatDisplayDate(prevTo, 'MMM d')})`
    : prevRange.kind === 'month'
      ? monthLabel(prevRange.from)
      : prevRange.from.slice(0, 4);

  // Per expense, income source and savings goal (only those with activity in the period)
  const expenses = new Map<string, { cash: Money; fromSavings: Money; count: number }>();
  const income = new Map<string, { earned: Money; costs: Money; setAside: Money }>();
  const goals = new Map<string, { deposited: Money; withdrawn: Money; spent: Money }>();
  for (const l of inPeriod) {
    if (l.expense) {
      const e = expenses.get(l.expense.id) ?? { cash: 0, fromSavings: 0, count: 0 };
      if (l.expense.fromSavings) e.fromSavings += l.amount;
      else e.cash += l.amount;
      e.count += 1;
      expenses.set(l.expense.id, e);
    }
    if (l.income) {
      const i = income.get(l.income.id) ?? { earned: 0, costs: 0, setAside: 0 };
      i[l.income.part] += l.amount;
      income.set(l.income.id, i);
    }
    if (l.goal) {
      const g = goals.get(l.goal.id) ?? { deposited: 0, withdrawn: 0, spent: 0 };
      // Withdrawals are stored as negative set-aside amounts
      g[l.goal.part] += Math.abs(l.amount);
      goals.set(l.goal.id, g);
    }
  }

  const months: ReviewMonth[] = [];
  if (kind === 'year') {
    for (let i = 0; i < 12; i++) {
      const mFrom = addMonthsISO(from, i);
      const mTo = endOfMonthISO(mFrom);
      months.push({
        period: mFrom.slice(0, 7),
        label: formatDisplayDate(mFrom, 'MMM'),
        partial: mFrom <= today && today <= mTo,
        future: mFrom > today,
        ...totalsOf(lines, mFrom, mTo),
      });
    }
  }

  const dates = lines.map((l) => l.date).sort();
  const byAmount = <T extends object>(rows: T[], amount: (r: T) => Money) =>
    rows.sort((a, b) => amount(b) - amount(a));

  return {
    period,
    kind,
    label: kind === 'month' ? monthLabel(from) : from.slice(0, 4),
    from,
    to,
    today,
    partial,
    future: from > today,
    totals: totalsOf(lines, from, to),
    previous: {
      period: prev,
      label: prevLabel,
      ...totalsOf(lines, prevRange.from, prevTo),
    },
    expenses: byAmount(
      [...expenses].flatMap(([id, v]) => {
        const e = state.expenses.find((x) => x.id === id);
        return e ? [{ id, name: e.name, icon: e.icon, color: e.color, ...v }] : [];
      }),
      (r) => r.cash + r.fromSavings
    ),
    income: byAmount(
      [...income].flatMap(([id, v]) => {
        const s = (state.incomeSources ?? []).find((x) => x.id === id);
        return s ? [{ id, name: s.name, icon: s.icon, color: s.color, kind: s.kind, ...v }] : [];
      }),
      (r) => r.earned + r.costs + Math.abs(r.setAside)
    ),
    savings: byAmount(
      [...goals].flatMap(([id, v]) => {
        const g = (state.savingsGoals ?? []).find((x) => x.id === id);
        return g ? [{ id, name: g.name, icon: g.icon, color: g.color, ...v }] : [];
      }),
      (r) => r.deposited + r.withdrawn + r.spent
    ),
    months,
    days: kind === 'month' ? buildDays(state, lines, from, to, prevRange.from, prevRange.to, today) : [],
    firstActivityDate: dates[0] ?? null,
  };
}

/** The month `today` is in, as a review period. */
export const currentMonthPeriod = (today: ISODate): string => today.slice(0, 7);
