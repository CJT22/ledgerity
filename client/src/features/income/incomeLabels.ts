import { IncomeCostCategory, IncomeFlowType, IncomeSourceKind, RecurrenceRule } from '@shared/types';

export const KIND_LABELS: Record<IncomeSourceKind, string> = {
  job: 'Job',
  business: 'Venture',
  investment: 'Investment',
  other: 'Other',
};

export const KIND_HINTS: Record<IncomeSourceKind, string> = {
  job: 'Salary, wages or allowances from an employer.',
  // Keep every hint to one line so the window doesn't change height when switching kinds
  business: 'A business or anything you run yourself (shop, freelancing, content creation).',
  investment: 'Money you put in and track the value of (funds, stocks, savings, time deposits).',
  other: 'Anything else that pays you (rent, pension, gifts, prizes).',
};

/**
 * Short examples under each kind's button, so it's clear what goes where before picking one.
 * Keep each to about 15 characters: longer ones wrap to a second line in the narrow buttons.
 */
export const KIND_EXAMPLES: Record<IncomeSourceKind, string> = {
  job: 'Salary, wages',
  business: 'Business, gigs',
  investment: 'Funds, stocks',
  other: 'Rent, gifts',
};

export const FLOW_LABELS: Record<IncomeFlowType, string> = {
  income: 'Income',
  cost: 'Cost',
  contribution: 'Money put in',
  withdrawal: 'Money taken out',
};

export const CATEGORY_LABELS: Record<IncomeCostCategory, string> = {
  setup: 'Setup / capital',
  operating: 'Running cost',
  tax: 'Tax',
  other: 'Other',
};

/** Flow types offered for a kind of source. */
export function flowTypesFor(kind: IncomeSourceKind, scheduled: boolean): IncomeFlowType[] {
  if (kind === 'investment') {
    return scheduled ? ['contribution', 'income', 'cost'] : ['contribution', 'withdrawal', 'income', 'cost'];
  }
  return ['income', 'cost'];
}

export const INCOME_ICON_SUGGESTIONS = [
  'i:briefcase-business',
  'i:store',
  'i:chart-line',
  'i:coins',
  'i:video',
  'i:laptop',
  'i:landmark',
  'i:house',
  'i:truck',
  'i:palette',
];
export const INCOME_DEFAULT_COLOR = '#10b981';

/** Text colour for an amount: earned = green, cost = red, investment transfers = blue. */
export function flowToneClass(type: IncomeFlowType): string {
  // Moving money into or out of an investment is neither a gain nor a loss
  if (type === 'contribution' || type === 'withdrawal') return 'text-sky-600 dark:text-sky-400';
  return type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
}

export const flowSignChar = (type: IncomeFlowType) => (type === 'income' || type === 'withdrawal' ? '+' : '−');

export const inputClass =
  'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100';
export const labelClass = 'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1';
export const secondaryBtn =
  'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800';
export const primaryBtn =
  'inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50';

const ordinal = (n: number) => {
  if (n === -1) return 'last day';
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Every 15th & 30th", "Monthly on the 5th", "Every 2 weeks on Fri", "12 picked dates". */
export function describeRecurrence(rule: RecurrenceRule): string {
  const every = (unit: string) => (rule.interval > 1 ? `Every ${rule.interval} ${unit}s` : `Every ${unit}`);
  switch (rule.freq) {
    case 'once':
      return 'Once';
    case 'daily':
      return rule.interval > 1 ? `Every ${rule.interval} days` : 'Daily';
    case 'weekly':
    case 'biweekly': {
      const weeks = rule.freq === 'biweekly' ? rule.interval * 2 : rule.interval;
      const days = rule.byWeekday?.length ? ` on ${rule.byWeekday.map((d) => WEEKDAYS[d]).join(', ')}` : '';
      return `${weeks > 1 ? `Every ${weeks} weeks` : 'Weekly'}${days}`;
    }
    case 'semi_monthly':
      return `Every ${(rule.byMonthDays ?? [15, -1]).map(ordinal).join(' & ')}`;
    case 'monthly': {
      const days = rule.byMonthDays?.length ? ` on the ${rule.byMonthDays.map(ordinal).join(' & ')}` : '';
      return `${rule.interval > 1 ? every('month') : 'Monthly'}${days}`;
    }
    case 'yearly':
      return rule.interval > 1 ? every('year') : 'Yearly';
    case 'custom':
      return `${rule.dates?.length ?? 0} picked date${rule.dates?.length === 1 ? '' : 's'}`;
    default:
      return '';
  }
}
