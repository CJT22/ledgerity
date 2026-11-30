import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { Drawer, MoneyInput, RecurrencePicker } from '../../components';
import { useApp } from '../../context/AppContext';
import { normalizeRecurrence, todayISODate } from '@shared/domain';
import { IncomeCostCategory, IncomeSchedule, IncomeSource, RecurrenceRule } from '@shared/types';
import {
  CATEGORY_LABELS,
  FLOW_LABELS,
  flowTypesFor,
  inputClass,
  labelClass,
  primaryBtn,
  secondaryBtn,
} from './incomeLabels';

interface IncomeScheduleDrawerProps {
  open: boolean;
  source: IncomeSource;
  schedule?: IncomeSchedule | null;
  onClose: () => void;
  onSaved: () => void;
}

type ScheduleType = IncomeSchedule['type'];

const NAME_HINTS: Record<ScheduleType, string> = {
  income: 'e.g., Salary, Ad revenue, Rent',
  cost: 'e.g., Software subscription, Quarterly tax',
  contribution: 'e.g., Monthly top-up',
};

export const IncomeScheduleDrawer: React.FC<IncomeScheduleDrawerProps> = ({ open, source, schedule, onClose, onSaved }) => {
  const { toast, settings } = useApp();
  const types = flowTypesFor(source.kind, true) as ScheduleType[];
  const [type, setType] = useState<ScheduleType>('income');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(0);
  const [category, setCategory] = useState<IncomeCostCategory>('operating');
  const [note, setNote] = useState('');
  const [recurrence, setRecurrence] = useState<RecurrenceRule>({
    freq: 'semi_monthly',
    interval: 1,
    startDate: todayISODate(),
    byMonthDays: settings.cutoffDays,
    weekendRule: settings.defaultWeekendRule,
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setType(schedule?.type ?? types[0]);
    setName(schedule?.name ?? '');
    setAmount(schedule?.amount ?? 0);
    setCategory(schedule?.category ?? 'operating');
    setNote(schedule?.note ?? '');
    setRecurrence(
      schedule
        ? normalizeRecurrence(schedule.recurrence)
        : source.kind === 'job'
          ? {
              freq: 'semi_monthly',
              interval: 1,
              startDate: todayISODate(),
              byMonthDays: settings.cutoffDays,
              weekendRule: settings.defaultWeekendRule,
            }
          : { freq: 'monthly', interval: 1, startDate: todayISODate(), weekendRule: 'none' }
    );
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, schedule]);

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
    setSaving(true);
    try {
      const fields = {
        name: name.trim(),
        type,
        amount,
        category: type === 'cost' ? category : undefined,
        recurrence,
        note: note.trim() || undefined,
      };
      if (schedule) await api.updateIncomeSchedule(schedule.id, fields);
      else await api.createIncomeSchedule({ ...fields, sourceId: source.id });
      toast(schedule ? 'Schedule updated' : 'Schedule added');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={schedule ? 'Edit Schedule' : 'Add Schedule'}
      subtitle="A fixed amount on set dates. Dates that have passed count automatically; change or mark any single date as missed later."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className={labelClass}>Type</label>
          <div className="grid grid-cols-3 gap-1.5">
            {types.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`px-2 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  type === t
                    ? t === 'income'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : t === 'contribution'
                        ? 'border-sky-500 bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                        : 'border-rose-400 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {t === 'income' ? '+ ' : '− '}
                {FLOW_LABELS[t]}
              </button>
            ))}
          </div>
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

        <MoneyInput
          label={type === 'income' ? 'Amount per payday' : 'Amount each time'}
          value={amount}
          onChange={(v) => {
            setAmount(v);
            setError('');
          }}
          required
        />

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

        <RecurrencePicker value={recurrence} onChange={setRecurrence} allowOnce={false} />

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
            {saving ? 'Saving...' : schedule ? 'Save Changes' : 'Add Schedule'}
          </button>
        </div>
      </form>
    </Drawer>
  );
};
