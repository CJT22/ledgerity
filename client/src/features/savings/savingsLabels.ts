import { SavingsEntryType, SavingsGoalOutcome } from '@shared/types';

export const SAVINGS_ICON_SUGGESTIONS = [
  'i:piggy-bank',
  'i:life-buoy',
  'i:house',
  'i:car',
  'i:plane',
  'i:graduation-cap',
  'i:gem',
  'i:monitor',
  'i:gift',
  'i:heart-pulse',
];
export const SAVINGS_COLORS = ['#10b981', '#0ea5e9', '#8b5cf6', '#f59e0b', '#ec4899', '#ef4444', '#64748b'];

export const ENTRY_LABELS: Record<SavingsEntryType, string> = {
  deposit: 'Added',
  withdrawal: 'Back to cash',
  spend: 'Spent from savings',
};

export const ENTRY_HINTS: Record<SavingsEntryType, string> = {
  deposit: 'Money you set aside. Projections that include savings take it out of your balance.',
  withdrawal: 'Money moved back to spend. Projections that include savings add it back to your balance.',
  spend: 'Paid for something straight from savings. Your balance in projections does not change.',
};

export const OUTCOME_LABELS: Record<SavingsGoalOutcome, string> = {
  reached: 'Goal reached',
  bought_early: 'Bought early',
  financed: 'Bought on installment',
  closed: 'Closed',
};

/** Finished by buying the thing before the target was saved: recognised, but not with the gold of a reached goal. */
export const isBoughtOutcome = (outcome: SavingsGoalOutcome | null | undefined): boolean =>
  outcome === 'bought_early' || outcome === 'financed';

/** Text colour for an amount: in = green, back to cash = blue, spent = amber. */
export function entryToneClass(type: SavingsEntryType): string {
  if (type === 'deposit') return 'text-emerald-600 dark:text-emerald-400';
  if (type === 'withdrawal') return 'text-sky-600 dark:text-sky-400';
  return 'text-amber-600 dark:text-amber-400';
}

export const entrySignChar = (type: SavingsEntryType) => (type === 'deposit' ? '+' : '−');

export const pct = (ratio: number | null | undefined) =>
  ratio === null || ratio === undefined ? '—' : `${Math.floor(Math.min(ratio, 9.99) * 100)}%`;
