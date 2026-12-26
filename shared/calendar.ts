/**
 * The Calendar page: every dated thing in a range, from every page.
 * Pure: `today` is passed in, like the rest of the query layer.
 */
import { formatDisplayDate, getCutoffPeriods, paydayMovesFrom } from './domain';
import {
  collectExpenseDues,
  incomeSourceData,
  mainProjectionOf,
  runProjectionById,
  savingsContext,
  savingsGoalFlows,
  incomeContext,
} from './queries';
import { AppState, CalendarData, CalendarEvent, IncomeFlowType, ISODate } from './types';

/** Longest range one request may cover (a little over a year). */
export const MAX_CALENDAR_DAYS = 400;

const INCOME_KIND: Record<IncomeFlowType, { kind: CalendarEvent['kind']; direction: CalendarEvent['direction'] }> = {
  income: { kind: 'income', direction: 'in' },
  withdrawal: { kind: 'income', direction: 'in' },
  cost: { kind: 'cost', direction: 'out' },
  contribution: { kind: 'cost', direction: 'out' },
};

export function buildCalendar(state: AppState, from: ISODate, to: ISODate, today: ISODate): CalendarData {
  const events: CalendarEvent[] = [];

  // Dues from Expenses, paid or not
  for (const due of collectExpenseDues(state, today, to)) {
    if (due.dueDate < from) continue;
    events.push({
      key: `due:${due.id}`,
      date: due.dueDate,
      kind: 'due',
      title: due.title,
      subtitle: due.subtitle,
      amount: due.remaining > 0 ? due.remaining : due.amount,
      direction: 'out',
      status: due.status,
      ...(due.paidOn ? { paidOn: due.paidOn } : {}),
      icon: due.expenseIcon,
      color: due.expenseColor,
      link: `/expenses/${due.expenseId}`,
      due: due.remaining > 0 ? due : undefined,
    });
  }

  // Paydays (the cutoff days from Settings, on the day the pay was moved to on the Income page)
  const periods = getCutoffPeriods(
    from,
    to,
    state.settings.cutoffDays,
    state.settings.defaultWeekendRule,
    paydayMovesFrom(incomeContext(state))
  );
  for (const period of periods) {
    if (period.paydayDate < from || period.paydayDate > to) continue;
    events.push({
      key: `payday:${period.paydayDate}`,
      date: period.paydayDate,
      kind: 'payday',
      title: 'Payday',
      subtitle: period.movedFrom
        ? `Moved from ${formatDisplayDate(period.movedFrom, 'MMM d')} on the Income page`
        : 'Cutoff day from Settings',
      amount: 0,
      direction: 'none',
    });
  }

  // Income sources: pay, costs, investment top-ups and withdrawals
  for (const src of state.incomeSources ?? []) {
    if (src.archived) continue;
    for (const f of incomeSourceData(state, src.id, today).flows) {
      // Linked expenses already show as dues
      if (f.origin === 'expense' || f.date < from || f.date > to) continue;
      const { kind, direction } = INCOME_KIND[f.type];
      events.push({
        key: `income:${f.key}`,
        date: f.date,
        kind,
        title: f.name,
        subtitle: src.name,
        amount: f.amount,
        direction,
        status: f.skipped ? 'skipped' : undefined,
        icon: src.icon,
        color: src.color,
        link: `/income/${src.id}`,
      });
    }
  }

  // Savings: deposits, money taken back, and spending straight from a goal
  for (const goal of savingsContext(state).goals) {
    for (const f of savingsGoalFlows(state, goal.id, today, to)) {
      // Expense payments made from savings already show as dues
      if (f.origin === 'payment' || f.date < from || f.date > to) continue;
      events.push({
        key: `savings:${f.key}`,
        date: f.date,
        kind: 'savings',
        title: f.type === 'deposit' ? f.name : f.type === 'withdrawal' ? `Back to cash: ${f.name}` : `From savings: ${f.name}`,
        subtitle: goal.name,
        amount: f.amount,
        // A deposit leaves your spendable cash; a withdrawal returns to it
        direction: f.type === 'deposit' ? 'out' : f.type === 'withdrawal' ? 'in' : 'none',
        status: f.skipped ? 'skipped' : undefined,
        icon: goal.icon,
        color: goal.color,
        link: `/savings/${goal.id}`,
      });
    }
  }

  // The main projection's own items (what's planned there that no other page knows about)
  const main = mainProjectionOf(state);
  if (main) {
    const result = runProjectionById(state, main.projection.id, today);
    for (const row of result.rows) {
      if (row.source !== 'item' || row.effectiveDate < from || row.effectiveDate > to) continue;
      events.push({
        key: `projection:${row.rowKey}`,
        date: row.effectiveDate,
        kind: 'projection',
        title: row.name,
        subtitle: main.projection.name,
        amount: row.effectiveAmount,
        direction: row.type === 'add' ? 'in' : 'out',
        status: row.skipped ? 'skipped' : undefined,
        link: `/projections/${main.projection.id}`,
      });
    }
  }

  const ORDER: Record<CalendarEvent['kind'], number> = { payday: 0, income: 1, due: 2, cost: 3, savings: 4, projection: 5 };
  events.sort((a, b) => a.date.localeCompare(b.date) || ORDER[a.kind] - ORDER[b.kind] || a.title.localeCompare(b.title));

  return {
    from,
    to,
    today,
    projectionName: main?.projection.name ?? null,
    projectionId: main?.projection.id ?? null,
    events,
  };
}
