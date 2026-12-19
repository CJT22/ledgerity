import React, { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { api } from '../../api';
import { DateInput, Modal, MoneyInput } from '../../components';
import { useApp } from '../../context/AppContext';
import { CHECKPOINT_MAX_SOURCES, CHECKPOINT_SOURCE_NAME_MAX, todayISODate } from '@shared/domain';
import { ISODate, Money } from '@shared/types';

interface CheckpointModalProps {
  open: boolean;
  projectionId: string;
  minDate: ISODate;
  maxDate: ISODate;
  onClose: () => void;
  onSaved: () => void;
}

/** One place the money is kept (cash, a bank, an e-wallet); only their sum is saved. */
interface BalanceSource {
  key: number;
  name: string;
  amount: Money;
}

export const CheckpointModal: React.FC<CheckpointModalProps> = ({
  open,
  projectionId,
  minDate,
  maxDate,
  onClose,
  onSaved,
}) => {
  const { toast, formatAmount } = useApp();

  const nextKey = useRef(1);
  const newSource = (): BalanceSource => ({ key: nextKey.current++, name: '', amount: 0 });

  const [date, setDate] = useState<ISODate>(todayISODate());
  const [sources, setSources] = useState<BalanceSource[]>(() => [newSource()]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const focusLastSource = useRef(false);

  const total = sources.reduce((sum, s) => sum + s.amount, 0);
  const multiple = sources.length > 1;

  useEffect(() => {
    if (!open) return;
    const t = todayISODate();
    setDate(t >= minDate && t <= maxDate ? t : minDate);
    setSources([newSource()]);
    setNote('');
    setError('');
  }, [open, minDate, maxDate]);

  // After adding a source, put the cursor in its name field
  useEffect(() => {
    if (!focusLastSource.current) return;
    focusLastSource.current = false;
    const inputs = listRef.current?.querySelectorAll<HTMLInputElement>('input[data-source-name]');
    inputs?.[inputs.length - 1]?.focus();
  }, [sources.length]);

  const updateSource = (key: number, patch: Partial<BalanceSource>) =>
    setSources((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  const addSource = () => {
    focusLastSource.current = true;
    setSources((prev) => (prev.length < CHECKPOINT_MAX_SOURCES ? [...prev, newSource()] : prev));
  };

  const removeSource = (key: number) =>
    setSources((prev) => (prev.length > 1 ? prev.filter((s) => s.key !== key) : prev));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setError('Date is required.');
      return;
    }
    setSaving(true);
    try {
      await api.createCheckpoint({
        projectionId,
        date,
        actualBalance: total,
        note: note.trim() || undefined,
        // Kept so the row can say where the money was; a single amount needs no breakdown
        sources: multiple
          ? sources.map((s) => (s.name.trim() ? { name: s.name.trim(), amount: s.amount } : { amount: s.amount }))
          : undefined,
      });
      toast('Balance checkpoint added');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create checkpoint');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Set Actual Balance (Checkpoint)"
      subtitle="Enter how much you actually had in total on a date. The projection adds an adjustment row and continues from that amount."
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <DateInput
          label="Checkpoint Date"
          value={date}
          min={minDate}
          max={maxDate}
          onChange={setDate}
          required
        />

        <div>
          <p className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Actual Total Balance on Date
            <span className="text-rose-500 ml-0.5">*</span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
            Money in more than one place? Add each one and Ledgerity adds them up.
          </p>

          <div ref={listRef} className="space-y-2">
            {sources.map((s, i) => (
              <div key={s.key} className="flex items-center gap-2">
                {multiple && (
                  <input
                    type="text"
                    data-source-name
                    value={s.name}
                    maxLength={CHECKPOINT_SOURCE_NAME_MAX}
                    onChange={(e) => updateSource(s.key, { name: e.target.value })}
                    placeholder={['e.g. Cash', 'e.g. Bank', 'e.g. E-wallet'][i] ?? 'Name (optional)'}
                    aria-label={`Source ${i + 1} name (optional)`}
                    className="w-2/5 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                )}
                <MoneyInput
                  className="flex-1 min-w-0"
                  value={s.amount}
                  onChange={(amount) => updateSource(s.key, { amount })}
                />
                {multiple && (
                  <button
                    type="button"
                    onClick={() => removeSource(s.key)}
                    aria-label={`Remove ${s.name.trim() || `source ${i + 1}`}`}
                    title="Remove"
                    className="shrink-0 rounded-lg p-2 text-slate-500 hover:text-rose-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={addSource}
              disabled={sources.length >= CHECKPOINT_MAX_SOURCES}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 -ml-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40 disabled:opacity-50 disabled:pointer-events-none"
            >
              <Plus className="h-3.5 w-3.5" />
              Add another source
            </button>
            {multiple && (
              <p className="text-xs text-slate-600 dark:text-slate-300" aria-live="polite">
                Total{' '}
                <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {formatAmount(total)}
                </span>
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Note (optional)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Actual total on hand"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Apply Checkpoint'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
