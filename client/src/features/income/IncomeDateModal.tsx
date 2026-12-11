import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { DateInput, Modal, MoneyInput } from '../../components';
import { useApp } from '../../context/AppContext';
import { IncomeFlow } from '@shared/types';
import { FLOW_LABELS, inputClass, labelClass, primaryBtn, secondaryBtn } from './incomeLabels';

interface IncomeDateModalProps {
  /** A schedule date (origin 'schedule'). */
  flow: IncomeFlow | null;
  onClose: () => void;
  onSaved: () => void;
  /** Shown above the form, e.g. when opened from a projection. */
  notice?: string;
}

/** Change one date of a schedule: the amount received, the day, or mark it as missed. */
export const IncomeDateModal: React.FC<IncomeDateModalProps> = ({ flow, onClose, onSaved, notice }) => {
  const { toast, formatDate, formatAmount } = useApp();
  const [amount, setAmount] = useState(0);
  const [date, setDate] = useState('');
  const [skipped, setSkipped] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!flow) return;
    setAmount(flow.amount);
    setDate(flow.date);
    setSkipped(Boolean(flow.skipped));
    setNote(flow.dateNote ?? '');
    setError('');
  }, [flow]);

  if (!flow || !flow.scheduleId || !flow.originalDate) return null;
  const scheduleId = flow.scheduleId;
  const originalDate = flow.originalDate;
  const isIncome = flow.type === 'income';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setError('Date is required.');
      return;
    }
    setSaving(true);
    try {
      await api.upsertIncomeOverride({
        scheduleId,
        originalDate,
        skipped: skipped || undefined,
        amount: amount !== flow.plannedAmount ? amount : undefined,
        // Only a different day is stored, so later schedule changes still reach this date
        movedToDate: date !== (flow.scheduledDate ?? originalDate) ? date : undefined,
        note: note.trim() || undefined,
      });
      toast('Date updated');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    try {
      await api.deleteIncomeOverride(scheduleId, originalDate);
      toast('Back to schedule');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={true}
      onClose={onClose}
      title="Edit This Date"
      subtitle={`${flow.name} · scheduled ${formatDate(originalDate)} · ${formatAmount(flow.plannedAmount ?? flow.amount)}`}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {notice && (
          <p className="text-[11px] rounded-lg px-3 py-2 bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
            {notice}
          </p>
        )}
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={skipped}
            onChange={(e) => setSkipped(e.target.checked)}
            className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
          />
          <span>
            {isIncome ? 'Missed: this pay did not come' : `Didn't happen: no ${FLOW_LABELS[flow.type].toLowerCase()} this time`}
          </span>
        </label>

        {!skipped && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <DateInput label={isIncome ? 'Received on' : 'Date'} value={date} onChange={setDate} required />
            <MoneyInput label={isIncome ? 'Amount received' : 'Amount'} value={amount} onChange={setAmount} />
          </div>
        )}

        <div>
          <label className={labelClass}>Note (optional)</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={isIncome ? 'e.g., Included overtime, Paid late' : ''}
            className={inputClass}
          />
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Only this date changes. Projections that include the Income page use it too.
        </p>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex items-center justify-between gap-2 pt-2">
          {flow.edited ? (
            <button type="button" onClick={() => void handleReset()} disabled={saving} className={secondaryBtn}>
              Reset to schedule
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={secondaryBtn}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtn}>
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
