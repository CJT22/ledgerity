import { AlertTriangle, CheckCircle2, CopyPlus, PiggyBank, PlusCircle, X } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../api';
import { renderChartLegend, Card, DateInput, MoneyInput, CHART_CURVE } from '../../components';
import { useApp } from '../../context/AppContext';
import { addMonthsISO, formatShortDate, todayISODate } from '@shared/domain';
import { AffordabilityResult, ISODate, Money, Part, ProjectionResult, SavingsGoalSummary } from '@shared/types';

interface AffordabilityPanelProps {
  expenseName: string;
  /** The expense's planned one-time parts. */
  plannedParts: Part[];
  /** Savings goals of this expense (to show which parts they pay for). */
  goals: SavingsGoalSummary[];
  /** Parts ticked when the panel opens. */
  initialPartIds: string[];
  onClose: () => void;
}

interface Pick {
  checked: boolean;
  amount: Money;
  date: ISODate;
}

const suggestedDate = (proj?: ProjectionResult['projection']): ISODate => {
  const d = addMonthsISO(todayISODate(), 1);
  if (!proj) return d;
  return d >= proj.startDate && d <= proj.endDate ? d : proj.startDate;
};

const clampTo = (date: ISODate, proj?: ProjectionResult['projection']) =>
  !proj ? date : date < proj.startDate ? proj.startDate : date > proj.endDate ? proj.endDate : date;

/** "Can I afford it?": test buying some planned parts against a projection, with a before/after chart. */
export const AffordabilityPanel: React.FC<AffordabilityPanelProps> = ({
  expenseName,
  plannedParts,
  goals,
  initialPartIds,
  onClose,
}) => {
  const { formatAmount, formatCompact, formatDate, resolvedTheme, toast, settings } = useApp();
  const navigate = useNavigate();

  const [projections, setProjections] = useState<ProjectionResult[]>([]);
  const [projectionId, setProjectionId] = useState('');
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [useSavings, setUseSavings] = useState(true);
  const [result, setResult] = useState<AffordabilityResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [acting, setActing] = useState(false);

  const selectedProj = projections.find((p) => p.projection.id === projectionId)?.projection;

  useEffect(() => {
    void api.getProjections().then((list) => {
      setProjections(list);
      // The main projection (the one the Dashboard follows), as the server picks it
      const first =
        list.find((p) => p.projection.id === settings.mainProjectionId) ??
        list.find((p) => !p.projection.parentProjectionId) ??
        list[0];
      if (first) setProjectionId(first.projection.id);
      const date = suggestedDate(first?.projection);
      const next: Record<string, Pick> = {};
      for (const p of plannedParts) next[p.id] = { checked: initialPartIds.includes(p.id), amount: p.price, date };
      setPicks(next);
    });
    // Only on open: the parent remounts the panel when the starting parts change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep new parts (added while open) in the list, unticked
  useEffect(() => {
    setPicks((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const p of plannedParts) {
        if (!next[p.id]) {
          next[p.id] = { checked: false, amount: p.price, date: suggestedDate(selectedProj) };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [plannedParts, selectedProj]);

  const goalOfPart = useMemo(() => {
    const m = new Map<string, SavingsGoalSummary>();
    for (const g of goals) if (g.status !== 'completed') for (const pid of g.goal.partIds) m.set(pid, g);
    return m;
  }, [goals]);

  const purchases = useMemo(
    () =>
      plannedParts
        .filter((p) => picks[p.id]?.checked && picks[p.id].amount > 0)
        .map((p) => ({ label: `${expenseName}: ${p.name}`, date: picks[p.id].date, amount: picks[p.id].amount, partId: p.id })),
    [plannedParts, picks, expenseName]
  );
  const anyLinked = purchases.some((p) => goalOfPart.has(p.partId));
  const purchasesKey = JSON.stringify(purchases);

  useEffect(() => {
    if (!projectionId || purchases.length === 0) {
      setResult(null);
      setCheckError('');
      return;
    }
    let cancelled = false;
    setChecking(true);
    setCheckError('');
    const timer = window.setTimeout(() => {
      void api
        .checkAffordability({ projectionId, purchases, useSavings })
        .then((res) => {
          if (!cancelled) setResult(res);
        })
        .catch((err: unknown) => {
          // Never leave an old verdict on screen for new inputs
          if (!cancelled) {
            setResult(null);
            setCheckError(err instanceof Error ? err.message : 'Could not check this purchase');
          }
        })
        .finally(() => {
          if (!cancelled) setChecking(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectionId, purchasesKey, useSavings]);

  const setPick = (id: string, patch: Partial<Pick>) => setPicks((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const addPurchasesTo = async (targetProjectionId: string) => {
    if (!result) return;
    for (const p of result.purchases) {
      if (p.fromCash <= 0) continue;
      await api.createProjectionItem({
        projectionId: targetProjectionId,
        type: 'minus',
        name: p.label,
        amount: p.fromCash,
        note: p.fromSavings > 0 ? `${formatAmount(p.fromSavings)} paid from savings (${p.goalName})` : undefined,
        recurrence: { freq: 'once', interval: 1, startDate: p.date, weekendRule: 'none' },
      });
    }
  };

  const handleAddToProjection = async () => {
    if (!projectionId || !result) return;
    setActing(true);
    try {
      await addPurchasesTo(projectionId);
      toast(result.purchases.length > 1 ? 'Added purchases to projection' : 'Added purchase to projection');
      navigate(`/projections/${projectionId}`);
    } finally {
      setActing(false);
    }
  };

  const handleCreateScenario = async () => {
    if (!projectionId || !result) return;
    setActing(true);
    try {
      const names = result.purchases.length === 1 ? result.purchases[0].label.replace(`${expenseName}: `, '') : expenseName;
      const scenario = await api.duplicateProjection(projectionId, `${selectedProj?.name ?? 'Projection'} – buy ${names}`);
      await addPurchasesTo(scenario.id);
      toast('Scenario created with this purchase');
      navigate(`/projections/${scenario.id}`);
    } finally {
      setActing(false);
    }
  };

  const isDark = resolvedTheme === 'dark';
  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const chartData = useMemo(
    () =>
      (result?.timeline ?? []).map((pt) => ({
        date: pt.date,
        'As it is': pt.baseline / 100,
        'With purchases': pt.withPurchases / 100,
      })),
    [result]
  );
  const buyDates = [...new Set((result?.purchases ?? []).map((p) => p.date))];

  const checkedCount = plannedParts.filter((p) => picks[p.id]?.checked).length;

  return (
    <div id="affordability" className="scroll-mt-4">
    <Card className="border-dashed border-violet-300 dark:border-violet-800">
      <div className="flex items-start justify-between gap-2 mb-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Can I afford it?</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pick the planned parts you're thinking of buying and when. Nothing is saved until you add them to a projection.
          </p>
        </div>
        <button
          type="button"
          aria-label="Close affordability check"
          onClick={onClose}
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {projections.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Create a projection first: this check runs your purchases through one.
        </p>
      ) : (
        <>
          <div className="mb-4 max-w-sm">
            <label htmlFor="afford-projection" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Projection
            </label>
            <select
              id="afford-projection"
              value={projectionId}
              onChange={(e) => {
                const next = projections.find((p) => p.projection.id === e.target.value)?.projection;
                setProjectionId(e.target.value);
                // Keep the dates inside the newly picked projection
                setPicks((prev) =>
                  Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, { ...v, date: clampTo(v.date, next) }]))
                );
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {projections.map((p) => (
                <option key={p.projection.id} value={p.projection.id}>
                  {p.projection.name}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="mb-4 min-w-0">
            <legend className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Parts to buy</legend>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              {plannedParts.map((p) => {
                const pick = picks[p.id];
                if (!pick) return null;
                const goal = goalOfPart.get(p.id);
                return (
                  <li key={p.id} className="px-3 py-2.5 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_11rem_10rem] gap-2 sm:items-center">
                    <label className="flex items-center gap-2 text-xs cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={pick.checked}
                        onChange={(e) => setPick(p.id, { checked: e.target.checked })}
                        className="shrink-0 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium text-slate-900 dark:text-slate-100 truncate" title={p.name}>
                          {p.name}
                        </span>
                        {goal && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-violet-600 dark:text-violet-400">
                            <PiggyBank className="w-3 h-3" />
                            {goal.goal.name}: {formatAmount(goal.balance)} saved
                          </span>
                        )}
                      </span>
                    </label>
                    {pick.checked && (
                      <>
                        <div>
                          <DateInput
                            label="Buy on"
                            value={pick.date}
                            min={selectedProj?.startDate}
                            max={selectedProj?.endDate}
                            onChange={(d) => setPick(p.id, { date: d })}
                          />
                          {checkedCount > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPicks((prev) =>
                                  Object.fromEntries(
                                    Object.entries(prev).map(([k, v]) => [k, v.checked ? { ...v, date: pick.date } : v])
                                  )
                                )
                              }
                              className="mt-0.5 text-[11px] font-medium text-violet-700 dark:text-violet-400 hover:underline"
                            >
                              Use this date for all
                            </button>
                          )}
                        </div>
                        <MoneyInput label="Amount" value={pick.amount} onChange={(v) => setPick(p.id, { amount: v })} />
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>

          {anyLinked && (
            <label className="mb-4 flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={useSavings}
                onChange={(e) => setUseSavings(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
              />
              <span>
                Pay with savings where I have them
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  Uses what each savings goal will hold on the purchase date; only the rest comes out of your balance.
                </span>
              </span>
            </label>
          )}

          {checkedCount === 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">Tick a part above to see how buying it changes this projection.</p>
          )}
          {checkError && !checking && <p className="text-xs text-rose-600 dark:text-rose-400 py-2">{checkError}</p>}
          {checking && !result && <div className="text-xs text-slate-500 dark:text-slate-400 py-2">Calculating cashflow impact...</div>}

          {result && (
            <div className={`space-y-4 transition-opacity ${checking ? 'opacity-60' : ''}`}>
              <div
                className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4 ${
                  result.verdict === 'comfortable'
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30'
                    : result.verdict === 'tight'
                      ? 'border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30'
                      : 'border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {result.verdict === 'comfortable' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle
                      className={`w-5 h-5 shrink-0 ${result.verdict === 'tight' ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}`}
                    />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {result.verdict === 'comfortable'
                        ? 'Comfortable: your balance stays well cushioned'
                        : result.verdict === 'tight'
                          ? 'Tight: your balance dips into low-buffer territory'
                          : `Goes negative on ${formatDate(result.firstNegativeDate)}`}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {formatAmount(result.amount)} in total
                      {result.totalFromSavings > 0 && (
                        <>
                          {': '}
                          <span className="text-violet-700 dark:text-violet-300 font-medium">{formatAmount(result.totalFromSavings)} from savings</span>,{' '}
                          {formatAmount(result.totalFromCash)} from your balance
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-6 text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Lowest afterwards</div>
                    <div
                      className={`font-mono-num tabular-nums font-semibold ${
                        result.lowestBalanceAfter < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {formatAmount(result.lowestBalanceAfter)} ({formatDate(result.lowestBalanceAfterDate)})
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">End balance</div>
                    <div className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatAmount(result.endBalance)}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                      {formatAmount(result.endBalance - result.baselineEndBalance, { showSign: true })} vs. now
                    </div>
                  </div>
                </div>
              </div>

              {anyLinked && useSavings && !result.savingsCounted && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  This projection doesn't include savings, so the full price comes out of its balance. Turn on "Include
                  savings from Savings page" on the projection to count them.
                </p>
              )}

              <div className="h-60" role="img" aria-label="Projected balance as it is and with these purchases">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={chartData} margin={{ top: 18, right: 16, left: 4, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="date" tickFormatter={(v) => formatShortDate(String(v))} tick={{ fontSize: 10, fill: axisTickColor }} minTickGap={28} />
                    <YAxis tickFormatter={(v) => formatCompact(Math.round(Number(v) * 100))} tick={{ fontSize: 10, fill: axisTickColor }} width={58} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                        borderColor: isDark ? '#334155' : '#e2e8f0',
                        borderRadius: '0.75rem',
                        fontSize: '12px',
                      }}
                      labelFormatter={(l) => formatDate(String(l))}
                      formatter={(v) => formatAmount(Math.round(Number(v) * 100))}
                    />
                    <Legend content={renderChartLegend} wrapperStyle={{ fontSize: '11px' }} />
                    <ReferenceLine y={0} stroke="#ef4444" strokeOpacity={0.6} />
                    {buyDates.map((d) => (
                      <ReferenceLine
                        key={d}
                        x={d}
                        stroke="#8b5cf6"
                        strokeDasharray="2 3"
                        label={{ value: 'Buy', fontSize: 10, fill: '#8b5cf6', position: 'top' }}
                      />
                    ))}
                    <Line type={CHART_CURVE} dataKey="As it is" stroke={isDark ? '#94a3b8' : '#64748b'} strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line
                      type={CHART_CURVE}
                      dataKey="With purchases"
                      stroke="#8b5cf6"
                      strokeWidth={2.5}
                      strokeDasharray="6 3"
                      dot={false}
                      isAnimationActive={false}
                    />
                    {result.firstNegativeDate && (
                      <ReferenceDot
                        x={result.firstNegativeDate}
                        y={(result.timeline.find((t) => t.date === result.firstNegativeDate)?.withPurchases ?? 0) / 100}
                        r={4}
                        fill="#ef4444"
                        stroke="none"
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              {result.purchases.length > 1 || result.totalFromSavings > 0 ? (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 dark:text-slate-400">
                      <th className="font-medium py-1">Part</th>
                      <th className="font-medium py-1">Date</th>
                      <th className="font-medium py-1 text-right">From savings</th>
                      <th className="font-medium py-1 text-right">From balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {result.purchases.map((p) => (
                      <tr key={`${p.partId}-${p.date}`}>
                        <td className="py-1.5 text-slate-900 dark:text-slate-100">{p.label.replace(`${expenseName}: `, '')}</td>
                        <td className="py-1.5 text-slate-600 dark:text-slate-300">{formatDate(p.date)}</td>
                        <td className="py-1.5 text-right font-mono-num tabular-nums text-violet-700 dark:text-violet-300">
                          {p.fromSavings > 0 ? formatAmount(p.fromSavings) : '—'}
                        </td>
                        <td className="py-1.5 text-right font-mono-num tabular-nums text-slate-900 dark:text-slate-100">{formatAmount(p.fromCash)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={acting || checking || result.totalFromCash <= 0}
                  onClick={() => void handleAddToProjection()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Add to projection</span>
                </button>
                <button
                  type="button"
                  disabled={acting || checking || result.totalFromCash <= 0}
                  title={result.totalFromCash <= 0 ? 'Savings cover it all: nothing to add' : undefined}
                  onClick={() => void handleCreateScenario()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  <span>Create scenario with {result.purchases.length > 1 ? 'these purchases' : 'this purchase'}</span>
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </Card>
    </div>
  );
};
