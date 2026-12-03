import { Flag, Infinity as InfinityIcon } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { accentHex, accentName, accentTint, DateInput, Modal, MoneyInput } from '../../components';
import { useApp } from '../../context/AppContext';
import { ExpenseSummary, ISODate, Money, SavingsGoal, SavingsGoalKind, SavingsTargetSource } from '@shared/types';
import { inputClass, labelClass, primaryBtn, secondaryBtn } from '../income/incomeLabels';
import { SAVINGS_COLORS, SAVINGS_EMOJIS } from './savingsLabels';

export interface SavingsGoalPreset {
  name?: string;
  icon?: string;
  color?: string;
  expenseId: string;
  partIds: string[];
}

interface SavingsGoalFormModalProps {
  open: boolean;
  goal?: SavingsGoal | null;
  /** New goal saving for an expense's planned parts. */
  preset?: SavingsGoalPreset | null;
  onClose: () => void;
  onSaved: (goal: SavingsGoal) => void;
}

const KIND_INFO: Record<SavingsGoalKind, { label: string; hint: string }> = {
  target: {
    label: 'Saving up to an amount',
    hint: 'Like a gadget, a trip or a down payment. Shows progress, milestones and when you will get there. Automatic deposits stop once it is reached.',
  },
  open: {
    label: 'Ongoing savings',
    hint: 'No end amount, like an emergency fund. Shows how it grows and what you take out.',
  },
};

export const SavingsGoalFormModal: React.FC<SavingsGoalFormModalProps> = ({ open, goal, preset, onClose, onSaved }) => {
  const { toast, formatAmount } = useApp();
  const [expenses, setExpenses] = useState<ExpenseSummary[]>([]);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<SavingsGoalKind>('target');
  const [icon, setIcon] = useState(SAVINGS_EMOJIS[0]);
  const [color, setColor] = useState(SAVINGS_COLORS[0]);
  const [targetSource, setTargetSource] = useState<SavingsTargetSource>('custom');
  const [targetAmount, setTargetAmount] = useState<Money>(0);
  const [targetDate, setTargetDate] = useState<ISODate>('');
  const [expenseId, setExpenseId] = useState('');
  const [partIds, setPartIds] = useState<string[]>([]);
  const [startingAmount, setStartingAmount] = useState<Money>(0);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    void api.getExpenses().then(setExpenses);
    setName(goal?.name ?? preset?.name ?? '');
    setKind(goal?.kind ?? 'target');
    setIcon(goal?.icon ?? preset?.icon ?? SAVINGS_EMOJIS[0]);
    setColor(goal?.color ?? preset?.color ?? SAVINGS_COLORS[0]);
    setTargetSource(goal?.targetSource ?? (preset ? 'parts' : 'custom'));
    setTargetAmount(goal?.targetAmount ?? 0);
    setTargetDate(goal?.targetDate ?? '');
    setExpenseId(goal?.expenseId ?? preset?.expenseId ?? '');
    setPartIds(goal?.partIds ?? preset?.partIds ?? []);
    setStartingAmount(0);
    setNotes(goal?.notes ?? '');
    setError('');
  }, [open, goal, preset]);

  // Expenses with planned parts (plus the one already linked)
  const expenseOptions = useMemo(
    () =>
      expenses.filter(
        (e) =>
          e.expense.id === expenseId ||
          (!e.expense.archived && e.partSummaries.some((ps) => ps.part.isPlanned && ps.part.kind === 'one_time'))
      ),
    [expenses, expenseId]
  );
  const selectedExpense = expenses.find((e) => e.expense.id === expenseId);
  const partOptions = (selectedExpense?.partSummaries ?? [])
    .map((ps) => ps.part)
    .filter((p) => (p.isPlanned && p.kind === 'one_time') || partIds.includes(p.id));
  const partsTotal = partOptions.filter((p) => partIds.includes(p.id)).reduce((s, p) => s + p.price, 0);
  const finished = Boolean(goal?.completedAt);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    const useParts = kind === 'target' && targetSource === 'parts';
    if (useParts && partIds.length === 0) {
      setError('Pick at least one planned part to save for.');
      return;
    }
    if (kind === 'target' && !useParts && targetAmount <= 0 && !finished) {
      setError('Enter the amount you want to save.');
      return;
    }
    setSaving(true);
    try {
      const fields: Omit<SavingsGoal, 'id'> = {
        name: name.trim(),
        kind,
        icon,
        color,
        targetSource: useParts ? 'parts' : 'custom',
        targetAmount: useParts ? goal?.targetAmount ?? 0 : targetAmount,
        targetDate: kind === 'target' && targetDate ? targetDate : null,
        expenseId: kind === 'target' && expenseId ? expenseId : null,
        partIds: kind === 'target' && expenseId ? partIds : [],
        completedAt: goal?.completedAt ?? null,
        outcome: goal?.outcome ?? null,
        notes: notes.trim() || undefined,
      };
      const saved = goal
        ? await api.updateSavingsGoal(goal.id, fields)
        : await api.createSavingsGoal({ ...fields, startingAmount: startingAmount || undefined });
      toast(goal ? 'Goal updated' : 'Savings goal created');
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const toggleBtn = (active: boolean) =>
    `px-3 py-2 text-xs font-medium rounded-lg border transition-colors text-left ${
      active
        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
    }`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={goal ? 'Edit Savings Goal' : 'New Savings Goal'}
      subtitle="Set money aside for something, or keep an ongoing fund."
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className={labelClass} htmlFor="goal-name">
            Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="goal-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            placeholder="e.g., Emergency fund, New laptop, Japan trip"
            className={inputClass}
          />
        </div>

        <div>
          <span className={labelClass}>Kind</span>
          <div className="grid grid-cols-2 gap-1.5">
            {(['target', 'open'] as const).map((k) => {
              const Icon = k === 'target' ? Flag : InfinityIcon;
              return (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={toggleBtn(kind === k)}>
                  <span className="inline-flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5" />
                    {KIND_INFO[k].label}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">{KIND_INFO[kind].hint}</p>
        </div>

        {kind === 'target' && (
          <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3">
            <div>
              <span className={labelClass}>Target</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" aria-pressed={targetSource === 'custom'} onClick={() => setTargetSource('custom')} className={toggleBtn(targetSource === 'custom')}>
                  An amount
                </button>
                <button type="button" aria-pressed={targetSource === 'parts'} onClick={() => setTargetSource('parts')} className={toggleBtn(targetSource === 'parts')}>
                  Planned parts of an expense
                </button>
              </div>
            </div>

            {targetSource === 'custom' ? (
              <MoneyInput label="Target amount" value={targetAmount} onChange={setTargetAmount} required />
            ) : null}

            {(targetSource === 'parts' || expenseId) && (
              <div>
                <label className={labelClass} htmlFor="goal-expense">
                  {targetSource === 'parts' ? 'Expense' : 'Saving for an expense (optional)'}
                </label>
                <select
                  id="goal-expense"
                  value={expenseId}
                  onChange={(e) => {
                    setExpenseId(e.target.value);
                    const exp = expenses.find((x) => x.expense.id === e.target.value);
                    setPartIds(
                      (exp?.partSummaries ?? [])
                        .filter((ps) => ps.part.isPlanned && ps.part.kind === 'one_time')
                        .map((ps) => ps.part.id)
                    );
                  }}
                  className={inputClass}
                >
                  <option value="">{targetSource === 'parts' ? 'Pick an expense…' : 'None'}</option>
                  {expenseOptions.map((e) => (
                    <option key={e.expense.id} value={e.expense.id}>
                      {e.expense.icon} {e.expense.name}
                    </option>
                  ))}
                </select>
                {targetSource === 'parts' && expenseOptions.length === 0 && (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    No expense has planned parts yet. Mark a part as "Planned / Wishlist" on an expense first.
                  </p>
                )}
              </div>
            )}

            {expenseId && partOptions.length > 0 && (
              <fieldset>
                <legend className={labelClass}>Parts to save for</legend>
                <div className="space-y-1">
                  {partOptions.map((p) => (
                    <label key={p.id} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={partIds.includes(p.id)}
                        onChange={(e) =>
                          setPartIds((prev) => (e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id)))
                        }
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="flex-1 truncate">{p.name}</span>
                      <span className="font-mono-num tabular-nums text-slate-500 dark:text-slate-400">{formatAmount(p.price)}</span>
                    </label>
                  ))}
                </div>
                {targetSource === 'parts' && (
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Target: <strong className="font-mono-num">{formatAmount(partsTotal)}</strong>. It follows the parts'
                    prices if you change them later.
                  </p>
                )}
              </fieldset>
            )}

            {targetSource === 'custom' && !expenseId && expenseOptions.length > 0 && (
              <button
                type="button"
                onClick={() => setTargetSource('parts')}
                className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Saving for something on the Expenses page? Link it
              </button>
            )}

            <div>
              <DateInput label="Target date (optional)" value={targetDate} onChange={setTargetDate} />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Shows whether you're on track, and how much to save each month to get there.
                {targetDate && (
                  <>
                    {' '}
                    <button type="button" onClick={() => setTargetDate('')} className="font-medium text-slate-700 dark:text-slate-200 hover:underline">
                      Clear date
                    </button>
                  </>
                )}
              </p>
            </div>
          </div>
        )}

        {!goal && (
          <MoneyInput label="Already saved (optional)" value={startingAmount} onChange={setStartingAmount} />
        )}

        <div>
          <span className={labelClass}>Icon</span>
          <div className="flex flex-wrap gap-1.5">
            {SAVINGS_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setIcon(em)}
                aria-pressed={icon === em}
                style={icon === em ? { borderColor: accentHex(color), backgroundColor: accentTint(color) } : undefined}
                className={`w-9 h-9 rounded-lg border text-lg flex items-center justify-center transition-colors ${
                  icon === em ? '' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {em}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className={labelClass}>Accent Color</span>
          <div className="flex items-center gap-2">
            {SAVINGS_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={accentName(c)}
                aria-pressed={color === c}
                title={accentName(c)}
                style={{ backgroundColor: c }}
                className={`w-6 h-6 rounded-full transition-transform ${
                  color === c ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110' : ''
                }`}
              />
            ))}
          </div>
        </div>

        <div>
          <label className={labelClass} htmlFor="goal-notes">
            Notes (optional)
          </label>
          <textarea id="goal-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </div>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={primaryBtn}>
            {saving ? 'Saving...' : goal ? 'Save Changes' : 'Create Goal'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
