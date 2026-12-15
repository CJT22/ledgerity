import { ArrowDownRight, ArrowUpRight, ChartNoAxesColumn, ChevronLeft, ChevronRight, Info, Minus } from 'lucide-react';
import React, { useCallback, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../api';
import { Card, EmptyState, IconTile, LoadError, renderChartLegend } from '../../components';
import { useApp, usePageData } from '../../context/AppContext';
import { formatDisplayDate, todayISODate } from '@shared/domain';
import { nextPeriod, previousPeriod } from '@shared/review';
import { ReviewData } from '@shared/types';

/**
 * Series colours, checked with the data-viz palette validator (colour-blind separation, lightness
 * band and contrast) on the light (#ffffff) and dark (#0f172a) chart surfaces.
 */
const SERIES = {
  light: { earned: '#0284c7', spent: '#f43f5e', setAside: '#8b5cf6' },
  dark: { earned: '#0ea5e9', spent: '#f43f5e', setAside: '#8b5cf6' },
};

const SERIES_ORDER = ['Earned', 'Spent', 'Set aside'];

const PERIOD_RE = /^\d{4}(-(0[1-9]|1[0-2]))?$/;

type Fmt = (cents: number) => string;

export const ReviewPage: React.FC = () => {
  const { formatAmount, formatCompact, resolvedTheme } = useApp();
  const navigate = useNavigate();
  const { period: periodParam } = useParams<{ period?: string }>();
  const today = todayISODate();
  const period = periodParam && PERIOD_RE.test(periodParam) ? periodParam : today.slice(0, 7);
  const kind = period.length === 4 ? 'year' : 'month';

  const [data, setData] = useState<ReviewData | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);

  // Only the reply for the latest request counts (moving through months quickly can reorder them)
  const latest = useRef(0);
  const load = useCallback(async () => {
    const req = ++latest.current;
    try {
      const res = await api.getReview(period);
      if (req !== latest.current) return;
      setData(res);
      setLoadError(null);
    } catch (err) {
      if (req === latest.current) setLoadError(err);
    }
  }, [period]);
  usePageData(load);

  const go = (p: string) => navigate(`/review/${p}`);
  const current = kind === 'month' ? today.slice(0, 7) : today.slice(0, 4);
  const first = data?.firstActivityDate ? (kind === 'month' ? data.firstActivityDate.slice(0, 7) : data.firstActivityDate.slice(0, 4)) : current;
  const canPrev = period > first;
  const canNext = period < current;
  const switchKind = (k: 'month' | 'year') => {
    if (k === kind) return;
    // Month → its year; year → its last month so far (or December of a past year)
    go(k === 'year' ? period.slice(0, 4) : period === today.slice(0, 4) ? today.slice(0, 7) : `${period}-12`);
  };

  const isDark = resolvedTheme === 'dark';
  const colors = isDark ? SERIES.dark : SERIES.light;
  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const axisTick = isDark ? '#94a3b8' : '#64748b';

  if (loadError && !data) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Review</h1>
        <LoadError what="the review" error={loadError} onRetry={load} />
      </div>
    );
  }

  const stale = !data || data.period !== period;
  const t = data?.totals;
  const prev = data?.previous;
  const hasAnything =
    data && (t!.earned || t!.spent || t!.setAside || t!.paidFromSavings || data.expenses.length || data.income.length || data.savings.length);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Review</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            What actually happened, from Expenses, Income and Savings
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800" role="group" aria-label="Review by">
            {(['month', 'year'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => switchKind(k)}
                aria-pressed={kind === k}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  kind === k
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {k === 'month' ? 'Month' : 'Year'}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canPrev}
              onClick={() => go(previousPeriod(period))}
              aria-label={kind === 'month' ? 'Previous month' : 'Previous year'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="min-w-[8.5rem] text-center text-sm font-semibold text-slate-900 dark:text-slate-100">
              {kind === 'month' ? formatDisplayDate(`${period}-01`, 'MMMM yyyy') : period}
            </div>
            <button
              type="button"
              disabled={!canNext}
              onClick={() => go(nextPeriod(period))}
              aria-label={kind === 'month' ? 'Next month' : 'Next year'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {data && data.partial && (
        <p className="text-xs text-slate-500 dark:text-slate-400 -mt-3">
          {kind === 'month' ? 'This month' : 'This year'} so far, up to {formatDisplayDate(today, 'MMM d')}. Only what
          already happened counts, nothing planned.
        </p>
      )}

      {/* Totals */}
      <div className={`grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 ${stale ? 'opacity-60 animate-pulse' : ''}`}>
        <TotalTile label="Earned" swatch={colors.earned} value={t?.earned} prev={prev?.earned} prevLabel={prev?.label} goodWhenUp formatAmount={formatAmount} />
        <TotalTile label="Spent" swatch={colors.spent} value={t?.spent} prev={prev?.spent} prevLabel={prev?.label} formatAmount={formatAmount} />
        <TotalTile label="Set aside" swatch={colors.setAside} value={t?.setAside} prev={prev?.setAside} prevLabel={prev?.label} goodWhenUp formatAmount={formatAmount} />
        <TotalTile label="Left over" value={t?.leftOver} prev={prev?.leftOver} prevLabel={prev?.label} goodWhenUp signed formatAmount={formatAmount} />
      </div>

      {data && !stale && data.future ? (
        <EmptyState
          icon={<ChartNoAxesColumn className="w-5 h-5" />}
          title="Nothing has happened yet"
          description="This review only counts what already happened. Come back once this period has started."
        />
      ) : data && !stale && !hasAnything ? (
        <EmptyState
          icon={<ChartNoAxesColumn className="w-5 h-5" />}
          title={`Nothing recorded in ${data.label}`}
          description="Payments, income and savings you log show up here."
        />
      ) : data && !stale ? (
        <>
          {data.kind === 'year' && (
            <Card>
              <div className="mb-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Month by month</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Select a month to see it in detail</p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.months.map((m) => ({
                      ...m,
                      earnedV: m.earned / 100,
                      spentV: m.spent / 100,
                      setAsideV: Math.max(0, m.setAside) / 100,
                    }))}
                    margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
                    barGap={2}
                    barCategoryGap="22%"
                    onClick={(state) => {
                      // Recharts 3 passes the month under the pointer (its index, or its axis label)
                      const idx = state?.activeTooltipIndex;
                      const m =
                        idx !== null && idx !== undefined && idx !== ''
                          ? data.months[Number(idx)]
                          : data.months.find((x) => x.label === state?.activeLabel);
                      if (m && !m.future) go(m.period);
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: axisTick }} axisLine={false} tickLine={false} />
                    <YAxis
                      tickFormatter={(v) => formatCompact(Math.round(Number(v) * 100))}
                      tick={{ fontSize: 11, fill: axisTick }}
                      width={60}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: isDark ? '#1e293b' : '#f1f5f9', opacity: 0.6 }}
                      content={({ active, payload }) => {
                        const m = active ? (payload?.[0]?.payload as (typeof data.months)[number] | undefined) : undefined;
                        if (!m) return null;
                        return (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 shadow-lg text-xs">
                            <div className="font-medium text-slate-900 dark:text-slate-100 mb-1">
                              {formatDisplayDate(`${m.period}-01`, 'MMMM yyyy')}
                              {m.partial ? ' (so far)' : m.future ? ' (not yet)' : ''}
                            </div>
                            {(
                              [
                                ['Earned', m.earned, colors.earned],
                                ['Spent', m.spent, colors.spent],
                                ['Set aside', m.setAside, colors.setAside],
                              ] as const
                            ).map(([label, v, c]) => (
                              <div key={label} className="flex items-center justify-between gap-4">
                                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                                  <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: c }} />
                                  {label}
                                </span>
                                <span className="font-mono-num tabular-nums text-slate-900 dark:text-slate-100">{formatAmount(v)}</span>
                              </div>
                            ))}
                            <div className="flex items-center justify-between gap-4 mt-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                              <span className="text-slate-600 dark:text-slate-300">Left over</span>
                              <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                {formatAmount(m.leftOver)}
                              </span>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend
                      content={renderChartLegend}
                      wrapperStyle={{ fontSize: '12px' }}
                      // Same order as the bars (Recharts sorts by name otherwise)
                      itemSorter={(item) => SERIES_ORDER.indexOf(String(item.value))}
                    />
                    <Bar dataKey="earnedV" name="Earned" fill={colors.earned} radius={[4, 4, 0, 0]} maxBarSize={18} className="cursor-pointer" />
                    <Bar dataKey="spentV" name="Spent" fill={colors.spent} radius={[4, 4, 0, 0]} maxBarSize={18} className="cursor-pointer" />
                    <Bar dataKey="setAsideV" name="Set aside" fill={colors.setAside} radius={[4, 4, 0, 0]} maxBarSize={18} className="cursor-pointer" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {/* The same numbers as a table (also what screen readers get) */}
              <div className="mt-4 overflow-x-auto -mx-1">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 dark:text-slate-400">
                      <th className="px-1 py-1.5 font-medium">Month</th>
                      <th className="px-1 py-1.5 font-medium text-right">Earned</th>
                      <th className="px-1 py-1.5 font-medium text-right">Spent</th>
                      <th className="px-1 py-1.5 font-medium text-right">Set aside</th>
                      <th className="px-1 py-1.5 font-medium text-right">Left over</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.months
                      .filter((m) => !m.future)
                      .map((m) => (
                        <tr key={m.period} className="font-mono-num tabular-nums text-slate-700 dark:text-slate-200">
                          <td className="px-1 py-1.5 font-sans">
                            <Link to={`/review/${m.period}`} className="font-medium text-slate-900 dark:text-slate-100 hover:underline">
                              {m.label}
                            </Link>
                            {m.partial && <span className="text-slate-400"> · so far</span>}
                          </td>
                          <td className="px-1 py-1.5 text-right">{formatAmount(m.earned)}</td>
                          <td className="px-1 py-1.5 text-right">{formatAmount(m.spent)}</td>
                          <td className="px-1 py-1.5 text-right">{formatAmount(m.setAside)}</td>
                          <td
                            className={`px-1 py-1.5 text-right font-semibold ${
                              m.leftOver < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {formatAmount(m.leftOver)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <BreakdownCard
              title="Paid on expenses"
              empty="No payments logged."
              total={data.expenses.reduce((s, e) => s + e.cash + e.fromSavings, 0)}
              formatAmount={formatAmount}
              rows={data.expenses.map((e) => ({
                key: e.id,
                to: `/expenses/${e.id}`,
                icon: e.icon,
                color: e.color,
                name: e.name,
                detail: `${e.count} payment${e.count === 1 ? '' : 's'}${e.fromSavings > 0 ? ` · ${formatAmount(e.fromSavings)} from savings` : ''}`,
                amount: e.cash + e.fromSavings,
              }))}
            />
            <BreakdownCard
              title="Income sources"
              empty="No income recorded."
              total={data.income.reduce((s, i) => s + i.earned, 0)}
              totalLabel="earned"
              formatAmount={formatAmount}
              rows={data.income.map((i) => ({
                key: i.id,
                to: `/income/${i.id}`,
                icon: i.icon,
                color: i.color,
                name: i.name,
                detail: [
                  i.costs > 0 ? `${formatAmount(i.costs)} costs` : '',
                  i.setAside !== 0 ? `${formatAmount(Math.abs(i.setAside))} ${i.setAside > 0 ? 'put in' : 'taken out'}` : '',
                ]
                  .filter(Boolean)
                  .join(' · '),
                amount: i.earned,
              }))}
            />
            <BreakdownCard
              title="Savings goals"
              empty="No savings activity."
              total={data.savings.reduce((s, g) => s + g.deposited - g.withdrawn, 0)}
              totalLabel="net"
              signed
              formatAmount={formatAmount}
              rows={data.savings.map((g) => ({
                key: g.id,
                to: `/savings/${g.id}`,
                icon: g.icon,
                color: g.color,
                name: g.name,
                detail: [
                  g.withdrawn > 0 ? `${formatAmount(g.withdrawn)} taken back` : '',
                  g.spent > 0 ? `${formatAmount(g.spent)} spent from it` : '',
                ]
                  .filter(Boolean)
                  .join(' · '),
                amount: g.deposited - g.withdrawn,
              }))}
            />
          </div>

          <div className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <p>
              {data.totals.paidFromSavings > 0 && (
                <>
                  {formatAmount(data.totals.paidFromSavings)} was paid straight from savings, so it isn't counted as spent
                  cash.{' '}
                </>
              )}
              Ledgerity only counts what you track here (expense payments, income sources and savings), not every
              purchase you make.
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
};

/** A total with how it compares with the period before. */
const TotalTile: React.FC<{
  label: string;
  value: number | undefined;
  prev: number | undefined;
  prevLabel: string | undefined;
  /** Colour swatch tying it to the chart series. */
  swatch?: string;
  /** More is better (earned, set aside, left over); less is better for spent. */
  goodWhenUp?: boolean;
  signed?: boolean;
  formatAmount: Fmt;
}> = ({ label, value, prev, prevLabel, swatch, goodWhenUp = false, signed = false, formatAmount }) => {
  const diff = value !== undefined && prev !== undefined ? value - prev : 0;
  const better = goodWhenUp ? diff > 0 : diff < 0;
  const Arrow = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : Minus;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 min-w-0">
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        {swatch && <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: swatch }} aria-hidden="true" />}
        {label}
      </div>
      <div
        className={`mt-1.5 text-lg sm:text-2xl font-semibold tracking-tight font-mono-num tabular-nums truncate ${
          signed && (value ?? 0) < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
        }`}
      >
        {value === undefined ? '—' : formatAmount(value)}
      </div>
      {value !== undefined && prev !== undefined && (
        <div className="mt-1.5 flex items-start gap-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-snug">
          <Arrow
            className={`w-3.5 h-3.5 shrink-0 ${
              diff === 0 ? 'text-slate-400' : better ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
            }`}
            aria-hidden="true"
          />
          <span>
            {diff === 0
              ? `Same as ${prevLabel}`
              : `${formatAmount(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${prevLabel}`}
          </span>
        </div>
      )}
    </div>
  );
};

const BreakdownCard: React.FC<{
  title: string;
  empty: string;
  total: number;
  totalLabel?: string;
  signed?: boolean;
  formatAmount: Fmt;
  rows: { key: string; to: string; icon: string; color: string; name: string; detail: string; amount: number }[];
}> = ({ title, empty, total, totalLabel = 'total', signed = false, formatAmount, rows }) => (
  <Card>
    <div className="flex items-baseline justify-between gap-2 mb-2">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
      {rows.length > 0 && (
        <span className="text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono-num tabular-nums font-medium text-slate-700 dark:text-slate-200">
            {signed && total > 0 ? '+' : ''}
            {formatAmount(total)}
          </span>{' '}
          {totalLabel}
        </span>
      )}
    </div>
    {rows.length === 0 ? (
      <p className="text-xs text-slate-500 dark:text-slate-400 py-3">{empty}</p>
    ) : (
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((r) => (
          <Link key={r.key} to={r.to} className="flex items-center gap-2.5 py-2.5 group">
            <IconTile icon={r.icon} color={r.color} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate group-hover:underline">{r.name}</div>
              {r.detail && <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{r.detail}</div>}
            </div>
            <span
              className={`shrink-0 text-sm font-semibold font-mono-num tabular-nums ${
                signed && r.amount < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {signed && r.amount > 0 ? '+' : ''}
              {formatAmount(r.amount)}
            </span>
          </Link>
        ))}
      </div>
    )}
  </Card>
);
