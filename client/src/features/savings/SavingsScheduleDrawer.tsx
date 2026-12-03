import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { Drawer, MoneyInput, RecurrencePicker } from '../../components';
import { useApp } from '../../context/AppContext';
import { normalizeRecurrence, todayISODate } from '@shared/domain';
import { RecurrenceRule, SavingsGoal, SavingsSchedule } from '@shared/types';
import { inputClass, labelClass, primaryBtn, secondaryBtn } from '../income/incomeLabels';

interface SavingsScheduleDrawerProps {
  open: boolean;
  goal: SavingsGoal;
  schedule?: SavingsSchedule | null;
  onClose: () => void;
  onSaved: () => void;
}

/** Automatic deposits into a goal. */
export const SavingsScheduleDrawer: React.FC<SavingsScheduleDrawerProps> = ({ open, goal, schedule, onClose, onSaved }) => {
  const { toast, settings } = useApp();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(0);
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
    setName(schedule?.name ?? 'Every payday');
    setAmount(schedule?.amount ?? 0);
    setNote(schedule?.note ?? '');
    setRecurrence(
      schedule
        ? normalizeRecurrence(schedule.recurrence)
        : {
            freq: 'semi_monthly',
            interval: 1,
            startDate: todayISODate(),
            byMonthDays: settings.cutoffDays,
            weekendRule: settings.defaultWeekendRule,
          }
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
      const fields = { name: name.trim(), amount, recurrence, note: note.trim() || undefined };
      if (schedule) await api.updateSavingsSchedule(schedule.id, fields);
      else await api.createSavingsSchedule({ ...fields, goalId: goal.id });
      toast(schedule ? 'Automatic deposit updated' : 'Automatic deposit added');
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
      title={schedule ? 'Edit Automatic Deposit' : 'Add Automatic Deposit'}
      subtitle={
        goal.kind === 'target'
          ? 'A fixed amount set aside on set dates. Past dates count automatically, and it stops once the target is reached.'
          : 'A fixed amount set aside on set dates. Past dates count automatically; change or skip any single date later.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className={labelClass} htmlFor="ssch-name">
            Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="ssch-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            placeholder="e.g., Every payday, Monthly"
            className={inputClass}
          />
        </div>

        <MoneyInput
          label="Amount each time"
          value={amount}
          onChange={(v) => {
            setAmount(v);
            setError('');
          }}
          required
        />

        <RecurrencePicker value={recurrence} onChange={setRecurrence} allowOnce={false} />

        <div>
          <label className={labelClass} htmlFor="ssch-note">
            Note (optional)
          </label>
          <input id="ssch-note" type="text" value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </div>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={primaryBtn}>
            {saving ? 'Saving...' : schedule ? 'Save Changes' : 'Add'}
          </button>
        </div>
      </form>
    </Drawer>
  );
};
