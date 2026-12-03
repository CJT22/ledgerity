import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { DateInput, Modal, MoneyInput } from '../../components';
import { useApp } from '../../context/AppContext';
import { todayISODate } from '@shared/domain';
import { Money, SavingsEntry, SavingsEntryType } from '@shared/types';
import { inputClass, labelClass, primaryBtn, secondaryBtn } from '../income/incomeLabels';
import { ENTRY_HINTS, ENTRY_LABELS } from './savingsLabels';

interface SavingsEntryModalProps {
  open: boolean;
  goalId: string;
  entry?: SavingsEntry | null;
  /** Kind to start with for a new entry. */
  type?: SavingsEntryType;
  /** What the goal holds today, to warn before taking out more. */
  balance: Money;
  onClose: () => void;
  onSaved: () => void;
}

const DEFAULT_NAMES: Record<SavingsEntryType, string> = {
  deposit: 'Added money',
  withdrawal: 'Moved back to cash',
  spend: '',
};

/** Add money, take it back to cash, or record spending straight from savings. */
export const SavingsEntryModal: React.FC<SavingsEntryModalProps> = ({ open, goalId, entry, type: initialType, balance, onClose, onSaved }) => {
  const { toast, formatAmount } = useApp();
  const [type, setType] = useState<SavingsEntryType>('deposit');
  const [name, setName] = useState('');
  const [date, setDate] = useState(todayISODate());
  const [amount, setAmount] = useState<Money>(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const t = entry?.type ?? initialType ?? 'deposit';
    setType(t);
    setName(entry?.name ?? DEFAULT_NAMES[t]);
    setDate(entry?.date ?? todayISODate());
    setAmount(entry?.amount ?? 0);
    setNote(entry?.note ?? '');
    setError('');
  }, [open, entry, initialType]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(type === 'spend' ? 'Say what it paid for.' : 'Name is required.');
      return;
    }
    if (amount <= 0) {
      setError('Enter an amount.');
      return;
    }
    setSaving(true);
    try {
      const fields = { type, name: name.trim(), date, amount, note: note.trim() || undefined };
      if (entry) await api.updateSavingsEntry(entry.id, fields);
      else await api.createSavingsEntry({ ...fields, goalId });
      toast(entry ? 'Entry updated' : type === 'deposit' ? 'Money added' : 'Recorded');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const outgoing = type !== 'deposit';
  const available = balance + (entry && entry.type !== 'deposit' ? entry.amount : 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={entry ? 'Edit Entry' : outgoing ? 'Use Savings' : 'Add Money'}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <span className={labelClass}>What happened</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(['deposit', 'withdrawal', 'spend'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={type === t}
                onClick={() => {
                  if (name === DEFAULT_NAMES[type]) setName(DEFAULT_NAMES[t]);
                  setType(t);
                }}
                className={`px-2 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  type === t
                    ? t === 'deposit'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : t === 'withdrawal'
                        ? 'border-sky-500 bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                        : 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {ENTRY_LABELS[t]}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">{ENTRY_HINTS[type]}</p>
        </div>

        <div>
          <label className={labelClass} htmlFor="sent-name">
            {type === 'spend' ? 'Paid for' : 'Name'} <span className="text-rose-500">*</span>
          </label>
          <input
            id="sent-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            placeholder={type === 'spend' ? 'e.g., Car repair, Hospital bill' : ''}
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <DateInput label="Date" value={date} onChange={setDate} required />
          <MoneyInput label="Amount" value={amount} onChange={setAmount} required />
        </div>

        {outgoing && amount > available && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400">
            That's more than the {formatAmount(Math.max(0, available))} saved today; the goal will show a negative balance.
          </p>
        )}

        <div>
          <label className={labelClass} htmlFor="sent-note">
            Note (optional)
          </label>
          <input id="sent-note" type="text" value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </div>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={primaryBtn}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
