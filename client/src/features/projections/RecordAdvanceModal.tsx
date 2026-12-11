import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { DateInput, Modal } from '../../components';
import { useApp } from '../../context/AppContext';
import { computePlanDueKey, formatDisplayDate } from '@shared/domain';
import { InstallmentAdvance, ISODate, ProjectionRow } from '@shared/types';

interface RecordAdvanceModalProps {
  row: ProjectionRow | null;
  advance: InstallmentAdvance | null;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Turns one planned advance date into real payments: logs a payment in Expenses for each
 * installment it covers. If paid on another day, the planned date moves to that day, so the
 * recorded payments land exactly on it and are counted once (see allocateAdvances).
 */
export const RecordAdvanceModal: React.FC<RecordAdvanceModalProps> = ({ row, advance, onClose, onSaved }) => {
  const { toast, formatAmount } = useApp();
  const [date, setDate] = useState<ISODate>('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (row) {
      setDate(row.advanceDate ?? row.effectiveDate);
      setNote('');
      setError('');
    }
  }, [row]);

  if (!row || !advance || !row.advanceDues?.length) return null;
  const dues = row.advanceDues;
  const total = dues.reduce((s, d) => s + d.amount, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setError('Date is required.');
      return;
    }
    // On or after a due date it isn't an advance any more (the projection would move on to the
    // next installment): that one is recorded as a regular payment in Expenses instead.
    const firstDue = dues.reduce((min, d) => (d.dueDate < min ? d.dueDate : min), dues[0].dueDate);
    if (date >= firstDue) {
      setError(
        `Paid on or after ${formatDisplayDate(firstDue)}, its due date: record it as a regular payment in Expenses instead.`
      );
      return;
    }
    setSaving(true);
    try {
      for (const d of dues) {
        await api.logPayment({
          date,
          amount: d.amount,
          note: note.trim() || 'Paid in advance',
          targetType: 'plan_due',
          targetId: computePlanDueKey(advance.planId, d.seq),
        });
      }
      if (date !== row.advanceDate) {
        const moved = advance.dates.find((d) => d.date === row.advanceDate);
        const others = advance.dates.filter((d) => d.date !== row.advanceDate);
        const same = others.find((d) => d.date === date);
        const count = moved?.count ?? dues.length;
        const dates = same
          ? others.map((d) => (d === same ? { ...d, count: d.count + count } : d))
          : [...others, { date, count }];
        await api.updateAdvance(advance.id, { dates });
      }
      toast(`${dues.length} installment${dues.length === 1 ? '' : 's'} recorded as paid`);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={true}
      onClose={onClose}
      title="Record Advance Payment"
      subtitle={row.linkedExpenseName}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
          {dues.map((d) => (
            <div key={d.seq} className="flex justify-between gap-2 px-3 py-2">
              <span className="text-slate-700 dark:text-slate-300">
                Installment {d.seq} <span className="text-slate-500">· due {formatDisplayDate(d.dueDate)}</span>
              </span>
              <span className="font-mono-num">{formatAmount(d.amount)}</span>
            </div>
          ))}
          <div className="flex justify-between gap-2 px-3 py-2 font-medium">
            <span>Total</span>
            <span className="font-mono-num">{formatAmount(total)}</span>
          </div>
        </div>

        <DateInput label="Payment Date" value={date} onChange={setDate} required />

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Note (optional)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Paid in advance"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Logs these payments on the Expenses page. Projections then show them as paid on the
          payment date, and they still count toward this advance payment (never twice).
        </p>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Record Payments'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
