import React, { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { api } from '../../api';
import { DateInput, IconSelect } from '../../components';
import { useApp } from '../../context/AppContext';
import { allocateAdvances, formatDisplayDate, todayISODate } from '@shared/domain';
import {
  AdvancePays,
  AdvancePaymentDate,
  ExpenseSummary,
  InstallmentAdvance,
  ISODate,
  Payment,
  PlanScheduleResult,
} from '@shared/types';

interface AdvancePaymentFormProps {
  projectionId: string;
  includeExpenseDues: boolean;
  rangeStart: ISODate;
  rangeEnd: ISODate;
  /** Editing an existing advance. */
  advance?: InstallmentAdvance | null;
  /** Plan to preselect for a new advance (from an installment row: starts on "pay the next ones"). */
  initialPlanId?: string;
  /** Every advance in this projection, so the preview matches what the projection will do. */
  projectionAdvances: InstallmentAdvance[];
  onCancel: () => void;
  onSaved: () => void;
}

interface PlanOption {
  expense: ExpenseSummary['expense'];
  sched: PlanScheduleResult;
  unpaidCount: number;
}

const DRAFT_ID = '__draft__';

const PAYS_OPTIONS: { value: AdvancePays; label: string; detail: string }[] = [
  {
    value: 'next',
    label: 'Pay the next ones early',
    detail: 'The next unpaid installments move to your date. Later ones keep theirs.',
  },
  {
    value: 'last',
    label: 'Finish sooner',
    detail: 'Pays the last installments. Regular payments keep their dates; the plan ends earlier.',
  },
];

const clampDate = (d: ISODate, min: ISODate, max: ISODate) => (d < min ? min : d > max ? max : d);

export const AdvancePaymentForm: React.FC<AdvancePaymentFormProps> = ({
  projectionId,
  includeExpenseDues,
  rangeStart,
  rangeEnd,
  advance,
  initialPlanId,
  projectionAdvances,
  onCancel,
  onSaved,
}) => {
  const { toast, formatAmount } = useApp();
  const [summaries, setSummaries] = useState<ExpenseSummary[] | null>(null);
  const [planId, setPlanId] = useState(advance?.planId ?? initialPlanId ?? '');
  const [dates, setDates] = useState<AdvancePaymentDate[]>(
    advance?.dates.length
      ? advance.dates
      : [{ date: clampDate(todayISODate(), rangeStart, rangeEnd), count: 1 }]
  );
  const [note, setNote] = useState(advance?.note ?? '');
  const [pays, setPays] = useState<AdvancePays>(advance?.pays ?? (initialPlanId ? 'next' : 'last'));
  const [payments, setPayments] = useState<Payment[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .getExpenses()
      .then((s) => !cancelled && setSummaries(s))
      .catch(() => !cancelled && setSummaries([]));
    return () => {
      cancelled = true;
    };
  }, []);

  const options: PlanOption[] = useMemo(() => {
    const out: PlanOption[] = [];
    for (const s of summaries ?? []) {
      if (s.expense.archived) continue;
      for (const sched of s.planSchedules) {
        const unpaidCount = sched.dues.filter(
          (d) => d.kind === 'installment' && d.paid < d.amount
        ).length;
        if (unpaidCount > 0 || sched.plan.id === planId) {
          out.push({ expense: s.expense, sched, unpaidCount });
        }
      }
    }
    return out;
  }, [summaries, planId]);

  const selected = options.find((o) => o.sched.plan.id === planId) ?? null;

  // Payments are needed to recognise installments already paid early in Expenses
  const selectedExpenseId = selected?.expense.id;
  useEffect(() => {
    if (!selectedExpenseId) {
      setPayments([]);
      return;
    }
    let cancelled = false;
    api
      .getExpense(selectedExpenseId)
      .then((d) => !cancelled && setPayments(d.payments))
      .catch(() => !cancelled && setPayments([]));
    return () => {
      cancelled = true;
    };
  }, [selectedExpenseId]);

  const preview = useMemo(() => {
    if (!selected) return null;
    const others = projectionAdvances.filter(
      (a) => a.planId === selected.sched.plan.id && a.id !== advance?.id
    );
    const draft: InstallmentAdvance = {
      id: DRAFT_ID,
      projectionId,
      planId: selected.sched.plan.id,
      dates,
      pays,
    };
    const alloc = allocateAdvances(selected.sched, [...others, draft], payments);
    const installments = selected.sched.dues.filter((d) => d.kind === 'installment');
    const lastOriginal = installments[installments.length - 1]?.dueDate;
    const remainingRegular = installments.filter(
      (d) => d.paid < d.amount && !alloc.claimedSeqs.has(d.seq)
    );
    return {
      claims: alloc.claims.filter((c) => c.advanceId === DRAFT_ID),
      otherCount: alloc.claims
        .filter((c) => c.advanceId !== DRAFT_ID)
        .reduce((s, c) => s + c.dues.length, 0),
      lastOriginal,
      lastRegular: remainingRegular[remainingRegular.length - 1]?.dueDate ?? null,
    };
  }, [selected, dates, pays, payments, projectionAdvances, advance?.id, projectionId]);

  const updateDate = (idx: number, patch: Partial<AdvancePaymentDate>) => {
    setDates((ds) => ds.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) {
      setError('Choose an installment plan.');
      return;
    }
    if (dates.length === 0) {
      setError('Add at least one payment date.');
      return;
    }
    if (dates.some((d) => !d.date || d.date < rangeStart || d.date > rangeEnd)) {
      setError('Payment dates must be inside this projection’s date range.');
      return;
    }
    if (new Set(dates.map((d) => d.date)).size !== dates.length) {
      setError('Use each date only once — raise the number of installments instead.');
      return;
    }
    if (dates.some((d) => !Number.isInteger(d.count) || d.count < 1)) {
      setError('Pay at least 1 installment on each date.');
      return;
    }
    setSaving(true);
    try {
      const sorted = [...dates].sort((a, b) => a.date.localeCompare(b.date));
      if (advance) {
        await api.updateAdvance(advance.id, { planId, dates: sorted, pays, note: note.trim() || undefined });
        toast('Advance payment updated');
      } else {
        await api.createAdvance({ projectionId, planId, dates: sorted, pays, note: note.trim() || undefined });
        toast('Advance payment added');
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save advance payment');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100';

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <fieldset>
        <legend className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
          Which installments
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {PAYS_OPTIONS.map((o) => (
            <label
              key={o.value}
              className={`flex gap-2 rounded-lg border px-3 py-2 cursor-pointer text-xs ${
                pays === o.value
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
                  : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <input
                type="radio"
                name="advance-pays"
                value={o.value}
                checked={pays === o.value}
                onChange={() => {
                  setPays(o.value);
                  setError('');
                }}
                className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
              />
              <span>
                <span className="block font-medium text-slate-900 dark:text-slate-100">{o.label}</span>
                <span className="block text-slate-500 dark:text-slate-400">{o.detail}</span>
              </span>
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          This only changes this projection. Once you actually pay, use “Record as paid” on the row to log it in
          Expenses.
        </p>
      </fieldset>

      {!includeExpenseDues && (
        <p className="text-xs rounded-lg px-3 py-2 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Turn on “Include dues from Expenses” for this projection to see advance payments.
        </p>
      )}

      <div>
        <label htmlFor="advance-plan" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
          Installment plan <span className="text-rose-500">*</span>
        </label>
        {summaries === null ? (
          <div className="h-9 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
        ) : options.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No installment plans with unpaid installments. Add one on the Expenses page.
          </p>
        ) : (
          <IconSelect
            id="advance-plan"
            value={planId}
            onChange={(next) => {
              setPlanId(next);
              setError('');
            }}
            placeholder="Choose a plan…"
            options={options.map((o) => ({
              value: o.sched.plan.id,
              label: `${o.expense.name} — ${o.sched.plan.name}`,
              detail: `(${o.unpaidCount} of ${o.sched.plan.termCount} left)`,
              icon: o.expense.icon,
              color: o.expense.color,
            }))}
          />
        )}
        {selected && (
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {formatAmount(selected.sched.regularInstallmentAmount)} per installment · last due{' '}
            {formatDisplayDate(preview?.lastOriginal)}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
          Payment dates <span className="text-rose-500">*</span>
        </div>
        {dates.map((d, idx) => (
          <div key={idx} className="flex items-end gap-2">
            <DateInput
              className="flex-1"
              value={d.date}
              min={rangeStart}
              max={rangeEnd}
              onChange={(v) => updateDate(idx, { date: v })}
              showFormattedHint={false}
            />
            <div className="flex items-center rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden">
              <button
                type="button"
                aria-label="One fewer installment"
                onClick={() => updateDate(idx, { count: Math.max(1, d.count - 1) })}
                className="px-2 py-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                min={1}
                value={d.count}
                aria-label="Installments paid on this date"
                onChange={(e) => updateDate(idx, { count: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                className="w-12 text-center text-sm bg-transparent text-slate-900 dark:text-slate-100 py-2 [appearance:textfield]"
              />
              <button
                type="button"
                aria-label="One more installment"
                onClick={() => updateDate(idx, { count: d.count + 1 })}
                className="px-2 py-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              aria-label="Remove this date"
              disabled={dates.length === 1}
              onClick={() => setDates((ds) => ds.filter((_, i) => i !== idx))}
              className="p-2 text-slate-400 hover:text-rose-600 disabled:opacity-30 disabled:hover:text-slate-400"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => {
            const last = dates[dates.length - 1]?.date ?? rangeStart;
            setDates((ds) => [...ds, { date: last, count: 1 }]);
          }}
          className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
        >
          + Add another date
        </button>
      </div>

      {selected && preview && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 px-3 py-2 space-y-1.5 text-xs">
          <div className="font-medium text-slate-700 dark:text-slate-300">What this does</div>
          {preview.claims.map((c) => {
            const total = c.dues.reduce((s, d) => s + d.amount, 0);
            const short = c.requested - c.recorded - c.dues.length;
            return (
              <div key={c.dateIndex} className="text-slate-600 dark:text-slate-400">
                <div className="flex justify-between gap-2">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {formatDisplayDate(c.date)}
                  </span>
                  <span className="font-mono-num text-rose-600 dark:text-rose-400">−{formatAmount(total)}</span>
                </div>
                {c.dues.length > 0 && (
                  <div>
                    Pays{' '}
                    {c.dues
                      .map((d) => `${d.seq}/${selected.sched.plan.termCount} (due ${formatDisplayDate(d.dueDate, 'MMM d, yyyy')})`)
                      .join(', ')}
                  </div>
                )}
                {c.recorded > 0 && <div>{c.recorded} already recorded as paid in Expenses</div>}
                {short > 0 && (
                  <div className="text-amber-700 dark:text-amber-400">
                    {c.dues.length === 0
                      ? 'Nothing left to pay in advance on this date.'
                      : `Only ${c.dues.length} installment${c.dues.length === 1 ? '' : 's'} left to pay in advance.`}
                  </div>
                )}
              </div>
            );
          })}
          {preview.otherCount > 0 && (
            <div className="text-slate-500 dark:text-slate-400">
              {preview.otherCount} more installment{preview.otherCount === 1 ? ' is' : 's are'} already paid in
              advance by another entry in this projection.
            </div>
          )}
          <div className="pt-1 border-t border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
            {preview.lastRegular
              ? `Regular payments continue as scheduled until ${formatDisplayDate(preview.lastRegular)}${
                  preview.lastOriginal && preview.lastRegular !== preview.lastOriginal
                    ? ` (instead of ${formatDisplayDate(preview.lastOriginal)})`
                    : ''
                }.`
              : 'No regular payments left after this.'}
          </div>
        </div>
      )}

      <div>
        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
          Note (optional)
        </label>
        <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
      </div>

      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

      <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !selected}
          className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50"
        >
          {saving ? 'Saving...' : advance ? 'Save Advance Payment' : 'Add Advance Payment'}
        </button>
      </div>
    </form>
  );
};
