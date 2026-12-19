import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { DateInput, Drawer, MoneyInput } from '../../components';
import { useApp } from '../../context/AppContext';
import {
  buildSchedule,
  computePlanDueKey,
  draftsSpan,
  planAlreadyPaidPayments,
  planTermMonths,
  todayISODate,
} from '@shared/domain';
import {
  InstallmentPlan,
  InterestMode,
  ISODate,
  Money,
  Part,
  Payment,
  PlanFrequency,
  WeekendRule,
} from '@shared/types';

interface PlanDrawerProps {
  open: boolean;
  expenseId: string;
  parts: Part[];
  plan?: InstallmentPlan | null;
  /** The expense's payments, so "Already paid" knows which dues are still unpaid. */
  payments?: Payment[];
  onClose: () => void;
  onSaved: () => void;
  /** New plans only: start with these parts and this down payment. */
  initial?: { name?: string; partIds: string[]; downPayment: Money; downPaymentDate: ISODate };
  /** Buying with savings: the down payment is paid from this goal (up to `available`). */
  savingsNote?: { goalName: string; available: Money };
  /** Replaces creating the plan (e.g. buying with savings creates it on the server). */
  onSubmitOverride?: (payload: Omit<InstallmentPlan, 'id' | 'charges'>) => Promise<void>;
}

export const PlanDrawer: React.FC<PlanDrawerProps> = ({
  open,
  expenseId,
  parts,
  plan,
  payments = [],
  onClose,
  onSaved,
  initial,
  savingsNote,
  onSubmitOverride,
}) => {
  const { settings, formatAmount, formatDate, toast } = useApp();

  const oneTimeParts = useMemo(
    () => parts.filter((p) => p.kind === 'one_time'),
    [parts]
  );

  const [name, setName] = useState('');
  const [selectedMap, setSelectedMap] = useState<Record<string, Money>>({});
  const [downPayment, setDownPayment] = useState<Money>(0);
  const [downPaymentDate, setDownPaymentDate] = useState<ISODate>(todayISODate());
  const [interestMode, setInterestMode] = useState<InterestMode>('none');
  const [interestValue, setInterestValue] = useState<number>(0);
  const [installmentAmount, setInstallmentAmount] = useState<Money>(0);
  const [fees, setFees] = useState<Money>(0);
  const [feesSpread, setFeesSpread] = useState<'first_due' | 'all_dues'>('all_dues');
  const [termCount, setTermCount] = useState<number>(12);
  const [frequency, setFrequency] = useState<PlanFrequency>('monthly');
  const [firstDueDate, setFirstDueDate] = useState<ISODate>(todayISODate());
  const [weekendRule, setWeekendRule] = useState<WeekendRule>(settings.defaultWeekendRule);
  const [notes, setNotes] = useState('');
  const [alreadyPaid, setAlreadyPaid] = useState(false);
  const [paidThrough, setPaidThrough] = useState<ISODate>(todayISODate());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAlreadyPaid(false);
    setPaidThrough(todayISODate());
    if (plan) {
      setName(plan.name);
      const map: Record<string, Money> = {};
      for (const a of plan.partAllocations) map[a.partId] = a.amount;
      setSelectedMap(map);
      setDownPayment(plan.downPayment);
      setDownPaymentDate(plan.downPaymentDate || plan.firstDueDate);
      setInterestMode(plan.interestMode);
      setInterestValue(plan.interestValue);
      setInstallmentAmount(plan.installmentAmount ?? 0);
      setFees(plan.fees);
      setFeesSpread(plan.feesSpread);
      setTermCount(plan.termCount);
      setFrequency(plan.frequency);
      setFirstDueDate(plan.firstDueDate);
      setWeekendRule(plan.weekendRule);
      setNotes(plan.notes ?? '');
    } else {
      setName(initial?.name ?? '');
      const defaultSelected: Record<string, Money> = {};
      if (initial) {
        for (const p of oneTimeParts) if (initial.partIds.includes(p.id)) defaultSelected[p.id] = p.price;
      } else {
        const candidate = oneTimeParts.find((p) => p.paymentMode === 'installment') ?? oneTimeParts[0];
        if (candidate) defaultSelected[candidate.id] = candidate.price;
      }
      setSelectedMap(defaultSelected);
      setDownPayment(initial?.downPayment ?? 0);
      setDownPaymentDate(initial?.downPaymentDate ?? todayISODate());
      setInterestMode('add_on_rate');
      setInterestValue(0.5);
      setInstallmentAmount(0);
      setFees(0);
      setFeesSpread('all_dues');
      setTermCount(12);
      setFrequency('monthly');
      setFirstDueDate(todayISODate());
      setWeekendRule(settings.defaultWeekendRule);
      setNotes('');
    }
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan, oneTimeParts, settings]);

  const partAllocations = useMemo(
    () =>
      Object.entries(selectedMap)
        .filter(([, amt]) => amt > 0)
        .map(([partId, amount]) => ({ partId, amount })),
    [selectedMap]
  );

  const principal = useMemo(
    () => partAllocations.reduce((s, a) => s + a.amount, 0),
    [partAllocations]
  );

  const previewPlan: InstallmentPlan = useMemo(
    () => ({
      id: plan?.id ?? 'preview',
      expenseId,
      name: name || 'Preview Plan',
      partAllocations,
      principal,
      downPayment,
      downPaymentDate: downPayment > 0 ? downPaymentDate : undefined,
      interestMode,
      interestValue,
      installmentAmount: interestMode === 'from_installment_amount' ? installmentAmount : undefined,
      fees,
      feesSpread,
      termCount: Math.max(1, termCount),
      frequency,
      firstDueDate: firstDueDate || todayISODate(),
      weekendRule,
      notes,
      charges: plan?.charges ?? [],
    }),
    [
      plan,
      expenseId,
      name,
      partAllocations,
      principal,
      downPayment,
      downPaymentDate,
      interestMode,
      interestValue,
      installmentAmount,
      fees,
      feesSpread,
      termCount,
      frequency,
      firstDueDate,
      weekendRule,
      notes,
    ]
  );

  const previewSchedule = useMemo(
    () => buildSchedule(previewPlan, [], todayISODate()),
    [previewPlan]
  );

  // "Already paid": only for plans made here (buying with savings logs its own payments), and only
  // when a due falls on or before today and isn't paid yet
  const today = todayISODate();
  const ownPayments = plan ? payments : [];
  const canMarkPaid =
    !onSubmitOverride &&
    principal > 0 &&
    planAlreadyPaidPayments(previewPlan, ownPayments, today).payments.length > 0;
  const paidResult = alreadyPaid && canMarkPaid ? planAlreadyPaidPayments(previewPlan, ownPayments, paidThrough) : null;
  const paidSpan = paidResult ? draftsSpan(paidResult.payments) : null;
  const markedKeys = new Set(paidResult?.payments.map((p) => p.targetId) ?? []);
  const alreadyPaidKeys = new Set(
    buildSchedule(previewPlan, ownPayments, today)
      .dues.filter((d) => d.paid >= d.amount)
      .map((d) => computePlanDueKey(previewPlan.id, d.seq))
  );

  const togglePart = (p: Part) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[p.id] !== undefined) {
        delete next[p.id];
      } else {
        next[p.id] = p.price;
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Plan name is required.');
      return;
    }
    if (partAllocations.length === 0 || principal <= 0) {
      setError('Select at least one part with a positive allocation.');
      return;
    }
    if (downPayment >= principal) {
      setError('Down payment must be less than the principal.');
      return;
    }
    if (termCount < 1) {
      setError('Term count must be at least 1.');
      return;
    }
    if (paidResult?.problem) {
      setError(paidResult.problem);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        expenseId,
        name: name.trim(),
        partAllocations,
        principal,
        downPayment,
        downPaymentDate: downPayment > 0 ? downPaymentDate : undefined,
        interestMode,
        interestValue,
        installmentAmount:
          interestMode === 'from_installment_amount' ? installmentAmount : undefined,
        fees,
        feesSpread,
        termCount,
        frequency,
        firstDueDate,
        weekendRule,
        notes: notes.trim() || undefined,
      };
      const markPaid = paidResult ? { alreadyPaid: { date: paidThrough } } : {};
      if (onSubmitOverride && !plan) {
        await onSubmitOverride(payload);
      } else if (plan) {
        await api.updateInstallmentPlan(plan.id, { ...payload, ...markPaid });
        toast(paidResult ? 'Installment plan updated and past dues marked paid' : 'Installment plan updated');
      } else {
        await api.createInstallmentPlan({ ...payload, ...markPaid });
        toast(paidResult ? 'Installment plan created and past dues marked paid' : 'Installment plan created');
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save plan');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={plan ? 'Edit Installment Plan' : 'New Installment Plan'}
      subtitle="One plan can cover multiple parts with live schedule & interest preview."
      widthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Plan Name <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            placeholder="e.g., 12-Month Store Installment, Auto Loan 36m"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>

        {/* Multi-part selection */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Covered Parts &amp; Allocations <span className="text-rose-500">*</span>
            </label>
            <span className="text-xs font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
              Principal: <strong>{formatAmount(principal)}</strong>
            </span>
          </div>
          {oneTimeParts.length === 0 ? (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              Add at least one one-time part first before creating an installment plan.
            </p>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {oneTimeParts.map((p) => {
                const checked = selectedMap[p.id] !== undefined;
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePart(p)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                        ({formatAmount(p.price)})
                      </span>
                    </label>
                    {checked && (
                      <MoneyInput
                        compact
                        className="w-36 shrink-0"
                        value={selectedMap[p.id]}
                        onChange={(amt) =>
                          setSelectedMap((prev) => ({ ...prev, [p.id]: amt }))
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Down payment + Terms + Frequency */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <MoneyInput
            label="Down Payment"
            value={downPayment}
            onChange={setDownPayment}
          />
          {downPayment > 0 && (
            <DateInput
              label="Down Payment Date"
              value={downPaymentDate}
              onChange={setDownPaymentDate}
            />
          )}
          {savingsNote && (
            <p className="sm:col-span-2 text-[11px] text-violet-700 dark:text-violet-300">
              {formatAmount(Math.min(savingsNote.available, downPayment))} of the down payment is paid from{' '}
              <strong>{savingsNote.goalName}</strong> ({formatAmount(savingsNote.available)} saved) and logged as paid.
              {downPayment > savingsNote.available &&
                ` The other ${formatAmount(downPayment - savingsNote.available)} is due on the down payment date.`}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Terms (Installments)
            </label>
            <input
              type="number"
              min={1}
              max={120}
              value={termCount}
              onChange={(e) => setTermCount(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num tabular-nums text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Frequency
            </label>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as PlanFrequency)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="monthly">Monthly</option>
              <option value="semi_monthly">Twice a month (15 days apart)</option>
              <option value="biweekly">Every 2 weeks</option>
              <option value="weekly">Weekly</option>
            </select>
          </div>
          <DateInput
            label="First Due Date"
            value={firstDueDate}
            onChange={setFirstDueDate}
            required
          />
        </div>

        {/* Interest Mode */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Interest Calculation
            </label>
            <select
              value={interestMode}
              onChange={(e) => {
                // The value means something different in each mode (a % or an amount), so
                // don't carry it over: a ₱5,000 fixed interest would become a 5,000% rate
                const mode = e.target.value as InterestMode;
                setInterestMode(mode);
                setInterestValue(
                  plan && mode === plan.interestMode ? plan.interestValue : mode === 'add_on_rate' ? 0.5 : 0
                );
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="none">0% (No interest)</option>
              <option value="add_on_rate">Monthly add-on rate (%)</option>
              <option value="fixed_amount">Fixed total interest amount</option>
              <option value="from_installment_amount">From known installment amount</option>
            </select>
          </div>

          {interestMode === 'add_on_rate' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Monthly Rate (%)
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={interestValue}
                onChange={(e) => setInterestValue(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num tabular-nums text-slate-900 dark:text-slate-100"
              />
              {frequency !== 'monthly' && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Charged per month: {termCount} {frequency === 'semi_monthly' ? 'twice-a-month' : frequency === 'biweekly' ? 'every-2-weeks' : 'weekly'} dues
                  are about {Math.round(planTermMonths(termCount, frequency) * 10) / 10} months.
                </p>
              )}
            </div>
          )}

          {interestMode === 'fixed_amount' && (
            <MoneyInput
              label="Total Interest Amount"
              value={interestValue}
              onChange={setInterestValue}
            />
          )}

          {interestMode === 'from_installment_amount' && (
            <MoneyInput
              label="Installment Amount (per due)"
              value={installmentAmount}
              onChange={setInstallmentAmount}
            />
          )}
        </div>

        {/* Fees + Weekend */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <MoneyInput label="Processing / Setup Fees" value={fees} onChange={setFees} />
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Fees Allocation
            </label>
            <select
              value={feesSpread}
              onChange={(e) => setFeesSpread(e.target.value as 'first_due' | 'all_dues')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="all_dues">Spread across all dues</option>
              <option value="first_due">Add to first due</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Weekend Rule
            </label>
            <select
              value={weekendRule}
              onChange={(e) => setWeekendRule(e.target.value as WeekendRule)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              <option value="none">Keep exact weekend date</option>
              <option value="next_business_day">Next business day (Sat/Sun → Monday after)</option>
              <option value="previous_business_day">Previous business day (Sat/Sun → Friday before)</option>
            </select>
          </div>
        </div>

        {/* Live Calculator Preview */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Live Schedule Preview
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {termCount} installment{termCount === 1 ? '' : 's'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400">Per installment</div>
              <div className="font-mono-num tabular-nums font-semibold text-sm text-slate-900 dark:text-slate-100">
                {formatAmount(previewSchedule.regularInstallmentAmount)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Interest + Fees</div>
              <div className="font-mono-num tabular-nums font-semibold text-sm text-amber-600 dark:text-amber-400">
                {formatAmount(previewSchedule.totalInterest + previewSchedule.totalFees)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Total Cost</div>
              <div className="font-mono-num tabular-nums font-semibold text-sm text-slate-900 dark:text-slate-100">
                {formatAmount(previewSchedule.totalPayable)}
              </div>
            </div>
          </div>

          <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 sticky top-0">
                <tr>
                  <th className="px-2.5 py-1.5 text-left font-medium">#</th>
                  <th className="px-2.5 py-1.5 text-left font-medium">Due Date</th>
                  <th className="px-2.5 py-1.5 text-right font-medium">Amount</th>
                  <th className="px-2.5 py-1.5" aria-label="Status" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {previewSchedule.dues.map((d) => (
                  <tr key={d.seq}>
                    <td className="px-2.5 py-1.5 text-slate-500">
                      {d.kind === 'down_payment' ? 'DP' : d.seq}
                    </td>
                    <td className="px-2.5 py-1.5 text-slate-700 dark:text-slate-300">
                      {formatDate(d.dueDate)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono-num tabular-nums text-slate-900 dark:text-slate-100">
                      {formatAmount(d.amount)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right w-16">
                      {(markedKeys.has(computePlanDueKey(previewPlan.id, d.seq)) ||
                        alreadyPaidKeys.has(computePlanDueKey(previewPlan.id, d.seq))) && (
                        <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">Paid</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {canMarkPaid && (
          <div className="rounded-lg border border-emerald-300/70 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={alreadyPaid}
                onChange={(e) => {
                  setAlreadyPaid(e.target.checked);
                  setPaidThrough(today);
                  setError('');
                }}
                className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <div>
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100">Already paid up to a date</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Logs a payment for each due up to the date you pick
                  {downPayment > 0 ? ', the down payment included' : ''}, so they don't show as overdue.
                </div>
              </div>
            </label>
            {alreadyPaid && (
              <div className="pl-6 space-y-2">
                <DateInput
                  label="Paid up to"
                  value={paidThrough}
                  max={today}
                  onChange={(d) => {
                    setPaidThrough(d);
                    setError('');
                  }}
                  required
                />
                {paidResult?.problem ? (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">{paidResult.problem}</p>
                ) : (
                  paidSpan && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Marks {paidSpan.count === 1 ? '1 due' : `${paidSpan.count} dues`} as paid
                      {paidSpan.count === 1
                        ? ` (${formatDate(paidSpan.first)})`
                        : ` (${formatDate(paidSpan.first)} – ${formatDate(paidSpan.last)})`}
                      , <span className="font-mono-num tabular-nums">{formatAmount(paidSpan.total)}</span> in all. Each is
                      paid on the date it was due.
                    </p>
                  )
                )}
              </div>
            )}
          </div>
        )}

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : plan ? 'Save Plan' : 'Create Plan'}
          </button>
        </div>
      </form>
    </Drawer>
  );
};
