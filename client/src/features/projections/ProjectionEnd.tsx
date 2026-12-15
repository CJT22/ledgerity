import { CalendarClock, Repeat2 } from 'lucide-react';
import React, { useState } from 'react';
import { api } from '../../api';
import { DateInput } from '../../components';
import { useApp } from '../../context/AppContext';
import { addMonthsISO, DEFAULT_ROLLING_MONTHS, diffDaysISO, maxISO, todayISODate } from '@shared/domain';
import { ISODate, Projection, ProjectionEndState } from '@shared/types';

export interface EndFieldValue {
  rolling: boolean;
  endDate: ISODate;
  /** Text, so the box can be cleared while typing. */
  rollingMonths: string;
}

/** Months as a whole number in 1–60, or null when the box doesn't hold one. */
export function parseRollingMonths(text: string): number | null {
  const n = Number.parseInt(text, 10);
  return Number.isFinite(n) && n >= 1 && n <= 60 ? n : null;
}

const choiceCls = (on: boolean) =>
  `flex-1 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors ${
    on
      ? 'border-emerald-400 dark:border-emerald-600 bg-emerald-50 dark:bg-emerald-500/10'
      : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
  }`;

/** "Ends on a date" or "Keeps rolling", for the new-projection and edit forms. */
export const ProjectionEndField: React.FC<{
  value: EndFieldValue;
  startDate: ISODate;
  onChange: (next: EndFieldValue) => void;
}> = ({ value, startDate, onChange }) => (
  <div className="space-y-2.5">
    <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">How far ahead</span>
    <div className="flex flex-col sm:flex-row gap-2" role="radiogroup" aria-label="How far ahead">
      <button type="button" role="radio" aria-checked={!value.rolling} className={choiceCls(!value.rolling)} onClick={() => onChange({ ...value, rolling: false })}>
        <CalendarClock className="w-4 h-4 mt-0.5 shrink-0 text-slate-500" />
        <span>
          <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">Ends on a date</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">For a set period, like a quarter</span>
        </span>
      </button>
      <button type="button" role="radio" aria-checked={value.rolling} className={choiceCls(value.rolling)} onClick={() => onChange({ ...value, rolling: true })}>
        <Repeat2 className="w-4 h-4 mt-0.5 shrink-0 text-slate-500" />
        <span>
          <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">Keeps rolling</span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">Always looks ahead from today</span>
        </span>
      </button>
    </div>
    {value.rolling ? (
      <div>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
          <span>Always show the next</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={60}
            value={value.rollingMonths}
            onChange={(e) => onChange({ ...value, rollingMonths: e.target.value })}
            className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-sm text-center font-mono-num"
            aria-label="Months ahead"
          />
          <span>months</span>
        </label>
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          The end date moves forward every day, so this projection never runs out. Set your actual balance now and then to keep it accurate.
        </p>
      </div>
    ) : (
      <DateInput label="End Date" value={value.endDate} min={startDate} onChange={(d) => onChange({ ...value, endDate: d })} required />
    )}
  </div>
);

/** Starting values of the field for a projection (or a new one). */
export function endFieldFor(p?: Pick<Projection, 'rolling' | 'rollingMonths' | 'endDate'>): EndFieldValue {
  return {
    rolling: Boolean(p?.rolling),
    endDate: p?.endDate ?? addMonthsISO(todayISODate(), DEFAULT_ROLLING_MONTHS),
    rollingMonths: String(p?.rollingMonths ?? DEFAULT_ROLLING_MONTHS),
  };
}

/**
 * Shown when a fixed projection has ended or ends within two weeks: extend it, or make it
 * rolling so it never ends. `projection` is as the server ran it.
 */
export const ProjectionEndBanner: React.FC<{
  projection: Projection;
  endState: ProjectionEndState | null;
  /** Extra line, e.g. that the Dashboard follows it. */
  context?: string;
  onChanged: () => void;
}> = ({ projection, endState, context, onChanged }) => {
  const { formatDate, toast } = useApp();
  const [busy, setBusy] = useState(false);
  if (endState !== 'ended' && endState !== 'ending_soon') return null;

  const today = todayISODate();
  const run = async (patch: Partial<Projection>, message: string) => {
    setBusy(true);
    try {
      await api.updateProjection(projection.id, patch);
      toast(message);
      onChanged();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update the projection', 'error');
    } finally {
      setBusy(false);
    }
  };
  const extend = (months: number) => {
    const endDate = addMonthsISO(maxISO(projection.endDate, today), months);
    void run({ endDate }, `Extended to ${formatDate(endDate)}`);
  };
  const daysLeft = diffDaysISO(projection.endDate, today);
  const headline =
    endState === 'ended'
      ? `“${projection.name}” ended on ${formatDate(projection.endDate)}.`
      : `“${projection.name}” ends ${daysLeft === 0 ? 'today' : daysLeft === 1 ? 'tomorrow' : `in ${daysLeft} days`} (${formatDate(projection.endDate)}).`;

  const btn =
    'px-2.5 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-700 bg-white/70 dark:bg-slate-900/60 text-amber-900 dark:text-amber-200 hover:bg-white dark:hover:bg-slate-900 disabled:opacity-50 transition-colors';
  return (
    <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-500/10 px-4 py-3.5 flex flex-col lg:flex-row lg:items-center gap-3 lg:justify-between">
      <div className="flex items-start gap-2.5 min-w-0">
        <CalendarClock className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-amber-900 dark:text-amber-100 break-words">{headline}</p>
          <p className="text-xs text-amber-800/80 dark:text-amber-200/70">
            {context ? `${context} ` : ''}Extend it, or make it rolling so it always looks ahead from today.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        <span className="text-xs text-amber-800 dark:text-amber-200 mr-0.5">Extend by</span>
        {[1, 3, 6].map((m) => (
          <button key={m} type="button" disabled={busy} onClick={() => extend(m)} className={btn}>
            {m} month{m === 1 ? '' : 's'}
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => void run({ rolling: true, rollingMonths: DEFAULT_ROLLING_MONTHS }, 'Now rolling: always the next 4 months')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 transition-colors"
        >
          <Repeat2 className="w-3.5 h-3.5" />
          Make it rolling
        </button>
      </div>
    </div>
  );
};
