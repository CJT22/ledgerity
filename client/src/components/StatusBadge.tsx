import {
  AlertCircle,
  Check,
  Clock,
  Link2,
  LucideIcon,
  Sparkles,
} from 'lucide-react';
import React from 'react';
import { getPaidDaysLate } from '@shared/domain';
import { DueStatus, ExpenseStatus, ISODate } from '@shared/types';
import { useApp } from '../context/AppContext';

const STATUS_TONE = {
  emerald: 'text-emerald-700 dark:text-emerald-400',
  amber: 'text-amber-700 dark:text-amber-400',
  rose: 'text-rose-700 dark:text-rose-400',
  slate: 'text-slate-500 dark:text-slate-400',
} as const;

/**
 * A status shown next to an item, such as "Paid", "Skipped" or "Edited": plain coloured text with
 * an icon, the same look as StatusBadge. Labels that only say what kind of item it is stay chips.
 */
export const StatusText: React.FC<{
  tone: keyof typeof STATUS_TONE;
  icon: LucideIcon;
  title?: string;
  children: React.ReactNode;
}> = ({ tone, icon: Icon, title, children }) => (
  <span
    title={title}
    className={`inline-flex items-center align-middle gap-1 text-xs font-medium whitespace-nowrap shrink-0 ${STATUS_TONE[tone]}`}
  >
    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
    {children}
  </span>
);

const dayCount = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/**
 * How a paid due's payment date compared with its due date, in a few words:
 * "1 day late", "3 days early", or null when paid on the day (or not paid in full).
 */
export function paidTimingText(dueDate: ISODate, paidOn: ISODate | undefined): string | null {
  const days = getPaidDaysLate(dueDate, paidOn);
  if (!days) return null;
  return days > 0 ? `${dayCount(days)} late` : `${dayCount(-days)} early`;
}

/**
 * The status of a due paid in full, telling late and early payments apart:
 * "Paid late · +1 day" in amber, "Paid · 3 days early", or plain "Paid". Hover shows the paid date.
 */
export const PaidStatusBadge: React.FC<{ dueDate: ISODate; paidOn?: ISODate }> = ({ dueDate, paidOn }) => {
  const { formatDate } = useApp();
  const days = getPaidDaysLate(dueDate, paidOn);
  if (days === null) return <StatusBadge status="paid" />;
  const when = `Paid ${formatDate(paidOn!)}`;
  if (days > 0) {
    return (
      <span
        title={`${when}, ${dayCount(days)} after the due date`}
        className="inline-flex items-center align-middle gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0"
      >
        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Paid late</span>
        <span className="font-normal">· +{dayCount(days)}</span>
      </span>
    );
  }
  if (days < 0) {
    return (
      <span
        title={`${when}, ${dayCount(-days)} before the due date`}
        className="inline-flex items-center align-middle gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0"
      >
        <Check className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Paid</span>
        <span className="font-normal text-slate-500 dark:text-slate-400">· {dayCount(-days)} early</span>
      </span>
    );
  }
  return (
    <span title={`${when}, on the due date`} className="inline-flex align-middle">
      <StatusBadge status="paid" />
    </span>
  );
};

interface StatusBadgeProps {
  status: DueStatus | ExpenseStatus | 'linked' | 'planned_tag' | 'done';
  label?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label }) => {
  switch (status) {
    case 'paid':
    case 'fully_paid':
    case 'done':
      return (
        <span className="inline-flex items-center align-middle gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{label ?? (status === 'fully_paid' ? 'Fully paid' : status === 'done' ? 'Done' : 'Paid')}</span>
        </span>
      );
    case 'overdue':
      return (
        <span className="inline-flex items-center align-middle gap-1 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap shrink-0">
          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{label ?? 'Overdue'}</span>
        </span>
      );
    case 'due_today':
      return (
        <span className="inline-flex items-center align-middle gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{label ?? 'Due today'}</span>
        </span>
      );
    case 'partial':
      return (
        <span className="inline-flex items-center align-middle gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{label ?? 'Partial'}</span>
        </span>
      );
    case 'planned':
    case 'planned_tag':
      return (
        <span className="inline-flex items-center align-middle gap-1 rounded-md border border-dashed border-violet-400 dark:border-violet-700 px-1.5 py-0.5 text-xs font-medium text-violet-700 dark:text-violet-300 whitespace-nowrap shrink-0">
          <Sparkles className="w-3 h-3" aria-hidden="true" />
          <span>{label ?? 'Planned'}</span>
        </span>
      );
    case 'linked':
      return (
        <span className="inline-flex items-center align-middle gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
          <Link2 className="w-3 h-3" aria-hidden="true" />
          <span>{label ?? 'From Expenses'}</span>
        </span>
      );
    case 'active':
      return (
        <span className="inline-flex items-center align-middle gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 whitespace-nowrap shrink-0">
          <span>{label ?? 'Active'}</span>
        </span>
      );
    case 'upcoming':
    default:
      return (
        <span className="inline-flex items-center align-middle gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
          <span>{label ?? 'Upcoming'}</span>
        </span>
      );
  }
};
