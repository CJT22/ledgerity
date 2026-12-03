import { CalendarClock, PartyPopper, Wallet } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { DateInput, Modal } from '../../components';
import { useApp } from '../../context/AppContext';
import { savingsBalanceOn, todayISODate } from '@shared/domain';
import { Part, SavingsGoalDetailPayload } from '@shared/types';
import { PlanDrawer } from '../expenses/PlanDrawer';
import { secondaryBtn } from '../income/incomeLabels';

interface SavingsPurchaseModalProps {
  open: boolean;
  data: SavingsGoalDetailPayload;
  onClose: () => void;
  onDone: () => void;
}

/** "Mark as bought": pay for the goal's planned parts in full, or finance them with savings as the down payment. */
export const SavingsPurchaseModal: React.FC<SavingsPurchaseModalProps> = ({ open, data, onClose, onDone }) => {
  const { formatAmount, toast } = useApp();
  const { goal, flows, summary } = data;
  const [date, setDate] = useState(todayISODate());
  const [parts, setParts] = useState<Part[]>([]);
  const [planOpen, setPlanOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !goal.expenseId) return;
    setDate(todayISODate());
    setError('');
    void api.getExpense(goal.expenseId).then((d) => setParts(d.parts));
  }, [open, goal.expenseId]);

  const buying = useMemo(
    () => parts.filter((p) => goal.partIds.includes(p.id) && p.isPlanned),
    [parts, goal.partIds]
  );
  const price = buying.reduce((s, p) => s + p.price, 0);
  const available = Math.max(0, savingsBalanceOn(flows, date));
  const fromSavings = Math.min(available, price);
  const fromCash = price - fromSavings;
  const fullyFunded = summary.target !== null && summary.target > 0 && available >= summary.target;

  const handleFull = async () => {
    setSaving(true);
    setError('');
    try {
      await api.purchaseWithSavings(goal.id, { date, mode: 'full' });
      toast(fullyFunded ? 'Bought with your savings. Goal reached!' : 'Marked as bought');
      onDone();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        open={open && !planOpen}
        onClose={onClose}
        title="Mark as Bought"
        subtitle={buying.map((p) => p.name).join(', ') || 'Linked parts'}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          {fullyFunded ? (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 flex gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <PartyPopper className="w-5 h-5 shrink-0" />
              <span>You saved the full amount. Buying it now completes this goal.</span>
            </div>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              You've saved {formatAmount(available)} of {formatAmount(summary.target ?? price)}. Buying now finishes the goal
              early; the rest comes from your cash or an installment plan.
            </p>
          )}

          <DateInput label="Bought on" value={date} onChange={setDate} required />

          {buying.length === 0 ? (
            <p className="text-xs text-rose-600 dark:text-rose-400">None of the linked parts are still planned.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFull()}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-700 p-3 hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 disabled:opacity-50"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Wallet className="w-4 h-4 text-emerald-600" />
                  Paid in full
                </div>
                <dl className="mt-2 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                  <div className="flex justify-between gap-2">
                    <dt>From savings</dt>
                    <dd className="font-mono-num tabular-nums">{formatAmount(fromSavings)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>From cash</dt>
                    <dd className="font-mono-num tabular-nums">{formatAmount(fromCash)}</dd>
                  </div>
                </dl>
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">Logs the payments on the expense.</p>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setPlanOpen(true)}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-700 p-3 hover:border-violet-500 hover:bg-violet-50/50 dark:hover:bg-violet-950/20 disabled:opacity-50"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <CalendarClock className="w-4 h-4 text-violet-600" />
                  On installment
                </div>
                <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-300">
                  Savings pays the down payment (up to {formatAmount(available)}); set up the rest as a plan.
                </p>
              </button>
            </div>
          )}

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex justify-end">
            <button type="button" onClick={onClose} className={secondaryBtn}>
              Cancel
            </button>
          </div>
        </div>
      </Modal>

      {goal.expenseId && (
        <PlanDrawer
          open={open && planOpen}
          expenseId={goal.expenseId}
          parts={parts}
          initial={{
            name: `${goal.name} installment`,
            partIds: buying.map((p) => p.id),
            downPayment: Math.max(0, Math.min(available, price - 100)),
            downPaymentDate: date,
          }}
          savingsNote={{ goalName: goal.name, available }}
          onSubmitOverride={async ({ expenseId: _e, ...plan }) => {
            await api.purchaseWithSavings(goal.id, { date, mode: 'plan', plan });
          }}
          onClose={() => setPlanOpen(false)}
          onSaved={() => {
            onDone();
            onClose();
          }}
        />
      )}
    </>
  );
};
