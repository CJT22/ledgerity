import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { DateInput, InlineIcon, Modal, MoneyInput } from '../../components';
import { useApp } from '../../context/AppContext';
import { todayISODate } from '@shared/domain';
import { IncomeCostCategory, IncomeEntry, IncomeFlowType, IncomeSource } from '@shared/types';
import {
  CATEGORY_LABELS,
  FLOW_LABELS,
  flowTypesFor,
  inputClass,
  labelClass,
  primaryBtn,
  secondaryBtn,
} from './incomeLabels';

interface IncomeEntryModalProps {
  open: boolean;
  source: IncomeSource;
  entry?: IncomeEntry | null;
  /** Type to start with when adding. */
  initialType?: IncomeFlowType;
  onClose: () => void;
  onSaved: () => void;
}

const NAME_HINTS: Record<IncomeFlowType, string> = {
  income: 'e.g., Bonus, Sale, Dividend',
  cost: 'e.g., Camera, Business permit, Income tax',
  contribution: 'e.g., Initial investment, Top-up',
  withdrawal: 'e.g., Partial withdrawal',
};

/** Log a one-off amount on a source (income, cost, money put in or taken out). */
export const IncomeEntryModal: React.FC<IncomeEntryModalProps> = ({
  open,
  source,
  entry,
  initialType,
  onClose,
  onSaved,
}) => {
  const { toast } = useApp();
  const types = flowTypesFor(source.kind, false);
  const [type, setType] = useState<IncomeFlowType>('income');
  const [name, setName] = useState('');
  const [date, setDate] = useState(todayISODate());
  const [amount, setAmount] = useState(0);
  const [category, setCategory] = useState<IncomeCostCategory>('setup');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setType(entry?.type ?? (initialType && types.includes(initialType) ? initialType : types[0]));
    setName(entry?.name ?? '');
    setDate(entry?.date ?? todayISODate());
    setAmount(entry?.amount ?? 0);
    setCategory(entry?.category ?? 'setup');
    setNote(entry?.note ?? '');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entry]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    if (amount <= 0) {
      setError('Enter an amount.');
      return;
    }
    if (!date) {
      setError('Date is required.');
      return;
    }
    setSaving(true);
    try {
      const fields = {
        type,
        name: name.trim(),
        date,
        amount,
        category: type === 'cost' ? category : undefined,
        note: note.trim() || undefined,
      };
      if (entry) await api.updateIncomeEntry(entry.id, fields);
      else await api.createIncomeEntry({ ...fields, sourceId: source.id });
      toast(entry ? 'Entry updated' : 'Entry logged');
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
      title={entry ? 'Edit Entry' : 'Log an Entry'}
      subtitle={
        <>
          <InlineIcon icon={source.icon} color={source.color} /> {source.name}
        </>
      }
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className={labelClass}>Type</label>
          <div className={`grid gap-1.5 ${types.length > 2 ? 'grid-cols-2' : 'grid-cols-2'}`}>
            {types.map((t) => {
              const isIn = t === 'income' || t === 'withdrawal';
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={`px-2 py-2 text-xs font-medium rounded-lg border transition-colors ${
                    type === t
                      ? t === 'contribution' || t === 'withdrawal'
                        ? 'border-sky-500 bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                        : isIn
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'border-rose-400 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {isIn ? '+ ' : '− '}
                  {FLOW_LABELS[t]}
                </button>
              );
            })}
          </div>
          {(type === 'contribution' || type === 'withdrawal') && (
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {type === 'contribution'
                ? "Money you move into the investment. It's still yours, so it isn't a cost."
                : 'Money you take back out of the investment.'}
            </p>
          )}
        </div>

        <div>
          <label className={labelClass}>
            Name <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            placeholder={NAME_HINTS[type]}
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <DateInput label="Date" value={date} onChange={setDate} required />
          <MoneyInput label="Amount" value={amount} onChange={setAmount} required />
        </div>
        {date > todayISODate() && (
          <p className="text-[11px] text-violet-600 dark:text-violet-400">
            A future date is treated as expected and counts once that day comes.
          </p>
        )}

        {type === 'cost' && (
          <div>
            <label className={labelClass}>Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as IncomeCostCategory)}
              className={inputClass}
            >
              {(Object.keys(CATEGORY_LABELS) as IncomeCostCategory[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className={labelClass}>Note (optional)</label>
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </div>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={primaryBtn}>
            {saving ? 'Saving...' : entry ? 'Save Changes' : 'Log Entry'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
