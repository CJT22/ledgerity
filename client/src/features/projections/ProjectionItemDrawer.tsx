import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { Drawer, MoneyInput, RecurrencePicker } from '../../components';
import { useApp } from '../../context/AppContext';
import { normalizeRecurrence, todayISODate } from '@shared/domain';
import { AdvancePaymentForm } from './AdvancePaymentForm';
import {
  InstallmentAdvance,
  Money,
  ProjectionItem,
  ProjectionItemType,
  RecurrenceRule,
} from '@shared/types';

interface ProjectionItemDrawerProps {
  open: boolean;
  projectionId: string;
  defaultDate?: string;
  /** The projection's date range; Custom dates can only be picked inside it. */
  rangeStart?: string;
  rangeEnd?: string;
  item?: ProjectionItem | null;
  /** Whether the projection includes Expenses dues (advance payments need them). */
  includeExpenseDues?: boolean;
  /** Every advance payment in this projection. */
  advances?: InstallmentAdvance[];
  /** Editing an existing advance payment. */
  advance?: InstallmentAdvance | null;
  /** Open on "Pay in advance" with this plan preselected. */
  advancePlanId?: string;
  onClose: () => void;
  onSaved: () => void;
}

export const ProjectionItemDrawer: React.FC<ProjectionItemDrawerProps> = ({
  open,
  projectionId,
  defaultDate,
  rangeStart,
  rangeEnd,
  item,
  includeExpenseDues = true,
  advances = [],
  advance,
  advancePlanId,
  onClose,
  onSaved,
}) => {
  const { toast } = useApp();

  const [type, setType] = useState<ProjectionItemType>('minus');
  const [advanceMode, setAdvanceMode] = useState(false);
  /** Remounts the advance form with fresh state each time the drawer opens. */
  const [openCount, setOpenCount] = useState(0);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState<Money>(0);
  const [note, setNote] = useState('');
  const [recurrence, setRecurrence] = useState<RecurrenceRule>({
    freq: 'once',
    interval: 1,
    startDate: defaultDate || todayISODate(),
    weekendRule: 'none',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setOpenCount((n) => n + 1);
    setAdvanceMode(Boolean(advance || advancePlanId));
    if (item) {
      setType(item.type);
      setName(item.name);
      setAmount(item.amount);
      setNote(item.note ?? '');
      setRecurrence(normalizeRecurrence(item.recurrence));
    } else {
      setType('minus');
      setName('');
      setAmount(0);
      setNote('');
      setRecurrence({
        freq: 'once',
        interval: 1,
        startDate: defaultDate || todayISODate(),
        weekendRule: 'none',
      });
    }
    setError('');
  }, [open, item, defaultDate, advance, advancePlanId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    if (amount <= 0) {
      setError('Amount must be greater than zero.');
      return;
    }
    if (recurrence.freq === 'custom' && !recurrence.dates?.length) {
      setError('Pick at least one date on the calendar.');
      return;
    }
    if (recurrence.endDate && recurrence.endDate < recurrence.startDate) {
      setError('End date must be on or after start date.');
      return;
    }
    setSaving(true);
    try {
      const payload: Omit<ProjectionItem, 'id'> = {
        projectionId,
        type,
        name: name.trim(),
        amount,
        note: note.trim() || undefined,
        recurrence,
      };
      if (item) {
        await api.updateProjectionItem(item.id, payload);
        toast('Projection item updated');
      } else {
        await api.createProjectionItem(payload);
        toast('Projection item added');
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save item');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={item ? 'Edit Projection Series' : advance ? 'Edit Advance Payment' : 'Add Projection Item'}
      subtitle={
        advanceMode
          ? 'Pay installments from Expenses ahead of their due dates.'
          : 'Add a recurring or one-time inflow or expense.'
      }
    >
      {!advance && (
        <div className={`grid ${item ? 'grid-cols-2' : 'grid-cols-3'} gap-2 mb-4`}>
          {(
            [
              { key: 'add', label: '+ Income / Add', active: 'bg-emerald-600' },
              { key: 'minus', label: '− Expense / Minus', active: 'bg-rose-600' },
              ...(item ? [] : [{ key: 'advance', label: '⏩ Pay in advance', active: 'bg-amber-500' }]),
            ] as const
          ).map((opt) => {
            const selected = opt.key === 'advance' ? advanceMode : !advanceMode && type === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  if (opt.key === 'advance') {
                    setAdvanceMode(true);
                  } else {
                    setAdvanceMode(false);
                    setType(opt.key as ProjectionItemType);
                  }
                }}
                className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  selected
                    ? `${opt.active} text-white border-transparent`
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}
      {advanceMode ? (
        <AdvancePaymentForm
          key={openCount}
          projectionId={projectionId}
          includeExpenseDues={includeExpenseDues}
          rangeStart={rangeStart ?? defaultDate ?? todayISODate()}
          rangeEnd={rangeEnd ?? '9999-12-31'}
          advance={advance}
          initialPlanId={advancePlanId}
          projectionAdvances={advances}
          onCancel={onClose}
          onSaved={() => {
            onSaved();
            onClose();
          }}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Label <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="e.g., Salary, Rent, Groceries"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          <MoneyInput
            label="Planned Amount"
            value={amount}
            onChange={(v) => {
              setAmount(v);
              setError('');
            }}
            required
          />

          <RecurrencePicker
            value={recurrence}
            onChange={(r) => {
              setRecurrence(r);
              setError('');
            }}
            allowOnce={true}
            minDate={rangeStart}
            maxDate={rangeEnd}
          />

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Note (optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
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
              {saving ? 'Saving...' : item ? 'Save Series' : 'Add Item'}
            </button>
          </div>
        </form>
      )}
    </Drawer>
  );
};
