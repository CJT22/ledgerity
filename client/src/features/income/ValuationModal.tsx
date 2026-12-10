import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { DateInput, InlineIcon, Modal, MoneyInput } from '../../components';
import { useApp } from '../../context/AppContext';
import { todayISODate } from '@shared/domain';
import { IncomeSource, IncomeValuation, Money } from '@shared/types';
import { inputClass, labelClass, primaryBtn, secondaryBtn } from './incomeLabels';

interface ValuationModalProps {
  open: boolean;
  source: IncomeSource;
  valuation?: IncomeValuation | null;
  /** Estimated value today, shown as a starting point. */
  estimate?: Money | null;
  onClose: () => void;
  onSaved: () => void;
}

/** Record what an investment is worth (e.g. after checking a broker app, or after interest). */
export const ValuationModal: React.FC<ValuationModalProps> = ({ open, source, valuation, estimate, onClose, onSaved }) => {
  const { toast, formatAmount } = useApp();
  const [date, setDate] = useState(todayISODate());
  const [value, setValue] = useState(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(valuation?.date ?? todayISODate());
    setValue(valuation?.value ?? Math.max(0, estimate ?? 0));
    setNote(valuation?.note ?? '');
    setError('');
  }, [open, valuation, estimate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setError('Date is required.');
      return;
    }
    setSaving(true);
    try {
      const fields = { date, value, note: note.trim() || undefined };
      if (valuation) await api.updateIncomeValuation(valuation.id, fields);
      else await api.createIncomeValuation({ ...fields, sourceId: source.id });
      toast(valuation ? 'Value update changed' : 'Value updated');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={valuation ? 'Edit Value Update' : 'Update Value'}
      subtitle={
        <>
          <InlineIcon icon={source.icon} color={source.color} /> {source.name}
        </>
      }
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Enter what the investment is worth on this date, as shown in your bank, broker or app. Money you put in
          or take out after this date is added or subtracted until your next update.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <DateInput label="As of" value={date} onChange={setDate} max={todayISODate()} required />
          <MoneyInput label="Total value" value={value} onChange={setValue} required />
        </div>
        {!valuation && estimate != null && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Estimated value today: {formatAmount(estimate)}
          </p>
        )}
        <div>
          <label className={labelClass}>Note (optional)</label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g., After interest credited"
            className={inputClass}
          />
        </div>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={primaryBtn}>
            {saving ? 'Saving...' : 'Save Value'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
