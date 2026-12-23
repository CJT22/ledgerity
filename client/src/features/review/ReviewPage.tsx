import {
  ArrowDownRight,
  ArrowUpRight,
  ChartNoAxesColumn,
  ChevronLeft,
  ChevronRight,
  Info,
  Minus,
  PiggyBank,
  Receipt,
  Wallet,
} from 'lucide-react';
import React, { useCallback, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../api';
import { Card, CHART_CURVE, ChartMarkerSettings, EmptyState, IconTile, lineWithMarkers, LoadError, renderChartLegend } from '../../components';
import { useApp, usePageData } from '../../context/AppContext';
import { formatDisplayDate, todayISODate } from '@shared/domain';
import { nextPeriod, previousPeriod } from '@shared/review';
import { ReviewData, ReviewDay } from '@shared/types';

/**
 * Series colours, checked with the data-viz palette validator (colour-blind separation, lightness
 * band and contrast) on the light (#ffffff) and dark (#0f172a) chart surfaces.
 */
const SERIES = {
  light: { earned: '#0284c7', spent: '#f43f5e', setAside: '#8b5cf6', leftOver: '#cbd5e1' },
  dark: { earned: '#0ea5e9', spent: '#f43f5e', setAside: '#8b5cf6', leftOver: '#475569' },
};
type Colors = (typeof SERIES)['light'];
type SeriesKey = 'earned' | 'spent' | 'setAside';

const SERIES_ORDER = ['Earned', 'Spent', 'Set aside'];

const PERIOD_RE = /^\d{4}(-(0[1-9]|1[0-2]))?$/;

/** Whether the month chart shows last month as faint dashed lines (remembered on this device). */
const COMPARE_KEY = 'ledgerity_review_compare';

/** The breakdown's tabs: all three lists summarised, or one of them in full. */
/** A list is about one chart series, which is highlighted while it's open. */
type Focus = 'all' | SeriesKey;

/** How much a series fades while another list is open. */
const DIMMED = 0.18;

/** Most items a day's tooltip lists before "+N more". */
const TOOLTIP_ITEMS = 5;

type Fmt = (cents: number) => string;

interface ChartTheme {
  isDark: boolean;
  colors: Colors;
  gridStroke: string;
  axisTick: string;
}

export const ReviewPage: React.FC = () => {
  const { formatAmount, formatCompact, resolvedTheme } = useApp();
  const navigate = useNavigate();
  const { period: periodParam } = useParams<{ period?: string }>();
  const today = todayISODate();
  const period = periodParam && PERIOD_RE.test(periodParam) ? periodParam : today.slice(0, 7);
  const kind = period.length === 4 ? 'year' : 'month';

  const [data, setData] = useState<ReviewData | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [focus, setFocus] = useState<Focus>('all');
  const [compare, setCompareState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(COMPARE_KEY) === 'on';
    } catch {
      return false;
    }
  });
  const setCompare = (on: boolean) => {
    setCompareState(on);
    try {
      window.localStorage.setItem(COMPARE_KEY, on ? 'on' : 'off');
    } catch {
      // Private mode: it just isn't remembered
    }
  };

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
  const theme: ChartTheme = {
    isDark,
    colors: isDark ? SERIES.dark : SERIES.light,
    gridStroke: isDark ? '#1e293b' : '#e2e8f0',
    axisTick: isDark ? '#94a3b8' : '#64748b',
  };
  const { colors } = theme;
  const focusSeries = focus === 'all' ? null : focus;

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
          {/* The chart, with the breakdown beside it on wide screens (as tall as the chart, scrolling if longer) */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <Card className="xl:col-span-2 min-w-0">
              {data.kind === 'month' ? (
                <MonthChart
                  data={data}
                  theme={theme}
                  focusSeries={focusSeries}
                  compare={compare}
                  onCompareChange={setCompare}
                  formatAmount={formatAmount}
                  formatCompact={formatCompact}
                />
              ) : (
                <YearChart
                  data={data}
                  theme={theme}
                  focusSeries={focusSeries}
                  onSelectMonth={go}
                  formatAmount={formatAmount}
                  formatCompact={formatCompact}
                />
              )}
            </Card>
            <div className="relative min-w-0 xl:min-h-[24rem]">
              <BreakdownCard
                data={data}
                focus={focus}
                onFocus={setFocus}
                colors={colors}
                formatAmount={formatAmount}
                className="xl:absolute xl:inset-0"
              />
            </div>
          </div>

          {data.kind === 'year' ? (
            <YearTable data={data} formatAmount={formatAmount} />
          ) : (
            <DayList data={data} focusSeries={focusSeries} colors={colors} formatAmount={formatAmount} />
          )}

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

/** Opacity for a series: full, or faded while a list about another series is open. */
const seriesOpacity = (focusSeries: SeriesKey | null, key: SeriesKey) => (!focusSeries || focusSeries === key ? 1 : DIMMED);

// ---- Month: running totals ------------------------------------------------

type DayPoint = ReviewDay & {
  earnedV: number | null;
  spentV: number | null;
  setAsideV: number | null;
  prevEarnedV: number;
  prevSpentV: number;
  prevSetAsideV: number;
};

const MonthChart: React.FC<{
  data: ReviewData;
  theme: ChartTheme;
  focusSeries: SeriesKey | null;
  compare: boolean;
  onCompareChange: (on: boolean) => void;
  formatAmount: Fmt;
  formatCompact: Fmt;
}> = ({ data, theme, focusSeries, compare, onCompareChange, formatAmount, formatCompact }) => {
  const { colors, gridStroke, axisTick, isDark } = theme;
  // Already on when the chart opens: last month's lines wait for this month's to finish drawing.
  // Switched on by hand: they fade in right away. (The chart remounts for every month.)
  const [compareToggled, setCompareToggled] = useState(false);
  const v = (c: number | null) => (c === null ? null : c / 100);
  const points: DayPoint[] = data.days.map((d) => ({
    ...d,
    earnedV: v(d.earned),
    spentV: v(d.spent),
    setAsideV: v(d.setAside),
    prevEarnedV: d.prevEarned / 100,
    prevSpentV: d.prevSpent / 100,
    prevSetAsideV: d.prevSetAside / 100,
  }));
  // A starting point at zero, so the lines rise from the start of the month (a payday on the 1st included)
  const start: DayPoint = {
    date: data.from,
    day: 0,
    earned: 0,
    spent: 0,
    setAside: 0,
    prevEarned: 0,
    prevSpent: 0,
    prevSetAside: 0,
    items: [],
    earnedV: 0,
    spentV: 0,
    setAsideV: 0,
    prevEarnedV: 0,
    prevSpentV: 0,
    prevSetAsideV: 0,
  };
  const chartData = [start, ...points];
  const lastDay = data.days.length;
  const settledDates = useRef<string | null>(null);
  const markers: ChartMarkerSettings = {
    settledDates,
    lines: data.partial ? [{ date: data.today, label: 'Today', color: axisTick, opacity: 0.7 }] : [],
  };
  const prevMonth = formatDisplayDate(`${data.previous.period}-01`, 'MMMM');
  const ticks = [1, 8, 15, 22, 29].filter((d) => d <= lastDay);

  const series: { key: SeriesKey; name: string }[] = [
    { key: 'earned', name: 'Earned' },
    { key: 'spent', name: 'Spent' },
    { key: 'setAside', name: 'Set aside' },
  ];

  return (
    <>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Day by day</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Running totals through the month</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCompareToggled(true);
            onCompareChange(!compare);
          }}
          aria-pressed={compare}
          title={`Show ${prevMonth} as faint dashed lines`}
          className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
            compare
              ? 'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
              : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <svg width="18" height="6" viewBox="0 0 18 6" aria-hidden="true" className="shrink-0">
            <line x1="1" y1="3" x2="17" y2="3" stroke="currentColor" strokeWidth={2} strokeDasharray="3 3" opacity={compare ? 0.8 : 0.5} />
          </svg>
          Compare with last month
        </button>
      </div>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 16, right: 12, left: 4, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis
              dataKey="day"
              type="number"
              domain={[0, lastDay]}
              ticks={ticks}
              tick={{ fontSize: 11, fill: axisTick }}
              tickFormatter={(d) => formatDisplayDate(`${data.period}-${String(d).padStart(2, '0')}`, 'MMM d')}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tickFormatter={(n) => formatCompact(Math.round(Number(n) * 100))}
              tick={{ fontSize: 11, fill: axisTick }}
              width={60}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ stroke: axisTick, strokeOpacity: 0.4, strokeDasharray: '3 3' }}
              wrapperStyle={{ zIndex: 10, outline: 'none' }}
              content={({ active, payload }) => {
                const d = active ? (payload?.[0]?.payload as DayPoint | undefined) : undefined;
                if (!d || d.day === 0 || d.earned === null) return null;
                return (
                  <DayTooltip
                    day={d}
                    compare={compare}
                    monthShort={formatDisplayDate(data.from, 'MMM')}
                    prevShort={formatDisplayDate(`${data.previous.period}-01`, 'MMM')}
                    colors={colors}
                    formatAmount={formatAmount}
                  />
                );
              }}
            />
            {compare &&
              series.map((s) => (
                <Line
                  key={`prev-${s.key}`}
                  className={compareToggled ? 'chart-line-fade-in' : 'chart-line-fade-in chart-line-fade-in-after-draw'}
                  type={CHART_CURVE}
                  dataKey={`prev${s.key[0].toUpperCase()}${s.key.slice(1)}V`}
                  name={`${s.name} (${prevMonth})`}
                  stroke={colors[s.key]}
                  strokeOpacity={(isDark ? 0.5 : 0.45) * seriesOpacity(focusSeries, s.key)}
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
              ))}
            {series.map((s) => (
              <Line
                key={s.key}
                type={CHART_CURVE}
                dataKey={`${s.key}V`}
                name={s.name}
                stroke={colors[s.key]}
                strokeOpacity={seriesOpacity(focusSeries, s.key)}
                strokeWidth={focusSeries === s.key ? 2.75 : 2.25}
                dot={false}
                activeDot={focusSeries && focusSeries !== s.key ? false : { r: 3.5, strokeWidth: 0 }}
                connectNulls={false}
                // The lines all end at Today together, so any one of them can carry the marker
                shape={s.key === 'earned' ? lineWithMarkers(markers) : undefined}
              />
            ))}
            <Legend
              // Last month's lines are explained by the Compare button, not the legend
              content={({ payload }) =>
                renderChartLegend({ payload: payload?.filter((p) => !String(p.dataKey ?? '').startsWith('prev')) })
              }
              wrapperStyle={{ fontSize: '12px' }}
              itemSorter={(item) => SERIES_ORDER.indexOf(String(item.value))}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  );
};

/** A day in the month chart: the running totals so far and what happened that day (only the largest few). */
const DayTooltip: React.FC<{
  day: DayPoint;
  compare: boolean;
  monthShort: string;
  prevShort: string;
  colors: Colors;
  formatAmount: Fmt;
}> = ({ day, compare, monthShort, prevShort, colors, formatAmount }) => {
  const rows: [string, number, number, string][] = [
    ['Earned', day.earned ?? 0, day.prevEarned, colors.earned],
    ['Spent', day.spent ?? 0, day.prevSpent, colors.spent],
    ['Set aside', day.setAside ?? 0, day.prevSetAside, colors.setAside],
  ];
  const shown = day.items.slice(0, TOOLTIP_ITEMS);
  const more = day.items.length - shown.length;
  const itemColor = (b: (typeof day.items)[number]['bucket']) => (b === 'paidFromSavings' ? '#94a3b8' : colors[b]);
  return (
    <div className={`${compare ? 'w-[18.5rem]' : 'w-60'} max-w-[80vw] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 shadow-lg text-xs`}>
      <div className="font-medium text-slate-900 dark:text-slate-100 mb-1">{formatDisplayDate(day.date, 'EEE, MMM d')}</div>
      <div className={`grid gap-x-3 gap-y-0.5 items-center ${compare ? 'grid-cols-[1fr_auto_auto]' : 'grid-cols-[1fr_auto]'}`}>
        {compare && (
          <>
            <span className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">So far</span>
            <span className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400 text-right">{monthShort}</span>
            <span className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400 text-right">{prevShort}</span>
          </>
        )}
        {rows.map(([label, value, prevValue, c]) => (
          <React.Fragment key={label}>
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 min-w-0">
              <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: c }} />
              <span className="truncate">{label}</span>
            </span>
            <span className="font-mono-num tabular-nums text-right text-slate-900 dark:text-slate-100">{formatAmount(value)}</span>
            {compare && (
              <span className="font-mono-num tabular-nums text-right text-slate-500 dark:text-slate-400">{formatAmount(prevValue)}</span>
            )}
          </React.Fragment>
        ))}
      </div>
      <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800">
        {shown.length === 0 ? (
          <div className="text-slate-500 dark:text-slate-400">Nothing happened this day</div>
        ) : (
          <div className="space-y-0.5">
            {shown.map((it, i) => (
              <div key={i} className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 min-w-0 text-slate-600 dark:text-slate-300">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: itemColor(it.bucket) }} />
                  <span className="truncate">
                    {it.name}
                    {it.bucket === 'setAside' && it.amount < 0 && <span className="text-slate-500 dark:text-slate-400"> · taken out</span>}
                    {it.bucket === 'paidFromSavings' && <span className="text-slate-500 dark:text-slate-400"> · from savings</span>}
                  </span>
                </span>
                <span className="shrink-0 font-mono-num tabular-nums text-slate-900 dark:text-slate-100">
                  {formatAmount(Math.abs(it.amount))}
                </span>
              </div>
            ))}
            {more > 0 && (
              <div className="text-slate-500 dark:text-slate-400">
                +{more} more
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

type DayItem = ReviewDay['items'][number];

/** What an item did, in words (the dot's colour says the same). */
const itemKind = (it: DayItem) =>
  it.bucket === 'earned'
    ? 'earned'
    : it.bucket === 'spent'
      ? 'spent'
      : it.bucket === 'paidFromSavings'
        ? 'paid from savings'
        : it.amount < 0
          ? 'taken out of savings'
          : 'set aside';

/** Which chart series an item belongs to (paid from savings goes with Spent). */
const itemSeries = (it: DayItem): SeriesKey => (it.bucket === 'paidFromSavings' ? 'spent' : it.bucket);

/** The month's days that had something happen, newest first, with everything that happened on each. */
const DayList: React.FC<{
  data: ReviewData;
  focusSeries: SeriesKey | null;
  colors: Colors;
  formatAmount: Fmt;
}> = ({ data, focusSeries, colors, formatAmount }) => {
  const days = data.days.filter((d) => d.earned !== null && d.items.length > 0).reverse();
  if (days.length === 0) return null;
  const itemColor = (it: DayItem) => (it.bucket === 'paidFromSavings' ? '#94a3b8' : colors[it.bucket]);
  return (
    <Card>
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Every day</h2>
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">What happened each day, newest first</p>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {days.map((d) => (
          <li key={d.date} className="py-2 grid grid-cols-1 sm:grid-cols-[7rem_1fr] gap-x-4 gap-y-1">
            <div className="text-xs">
              <span className="font-medium text-slate-900 dark:text-slate-100">{formatDisplayDate(d.date, 'MMM d')}</span>
              <span className="text-slate-500 dark:text-slate-400"> · {formatDisplayDate(d.date, 'EEE')}</span>
            </div>
            <ul className="space-y-1 min-w-0">
              {d.items.map((it, i) => (
                <li
                  key={i}
                  className="flex items-center justify-between gap-3 text-xs transition-opacity"
                  style={{ opacity: seriesOpacity(focusSeries, itemSeries(it)) === 1 ? 1 : 0.4 }}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: itemColor(it) }} aria-hidden="true" />
                    <span className="truncate text-slate-700 dark:text-slate-200">{it.name}</span>
                    <span className="shrink-0 text-slate-500 dark:text-slate-400">· {itemKind(it)}</span>
                  </span>
                  <span className="shrink-0 font-mono-num tabular-nums text-slate-900 dark:text-slate-100">
                    {formatAmount(Math.abs(it.amount))}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Card>
  );
};

// ---- Year: month by month -------------------------------------------------

const YearChart: React.FC<{
  data: ReviewData;
  theme: ChartTheme;
  focusSeries: SeriesKey | null;
  onSelectMonth: (period: string) => void;
  formatAmount: Fmt;
  formatCompact: Fmt;
}> = ({ data, theme, focusSeries, onSelectMonth, formatAmount, formatCompact }) => {
  const { colors, gridStroke, axisTick, isDark } = theme;
  return (
    <>
      <div className="mb-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Month by month</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">Select a month to see it in detail</p>
      </div>
      <div className="h-72 w-full">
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
              if (m && !m.future) onSelectMonth(m.period);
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
            <Bar dataKey="earnedV" name="Earned" fill={colors.earned} fillOpacity={seriesOpacity(focusSeries, 'earned')} radius={[4, 4, 0, 0]} maxBarSize={18} className="cursor-pointer" />
            <Bar dataKey="spentV" name="Spent" fill={colors.spent} fillOpacity={seriesOpacity(focusSeries, 'spent')} radius={[4, 4, 0, 0]} maxBarSize={18} className="cursor-pointer" />
            <Bar dataKey="setAsideV" name="Set aside" fill={colors.setAside} fillOpacity={seriesOpacity(focusSeries, 'setAside')} radius={[4, 4, 0, 0]} maxBarSize={18} className="cursor-pointer" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
};

/** The year's numbers as a table (also what screen readers get for the chart). */
const YearTable: React.FC<{ data: ReviewData; formatAmount: Fmt }> = ({ data, formatAmount }) => (
  <Card>
    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">Every month</h2>
    <div className="overflow-x-auto -mx-1">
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
                  {m.partial && <span className="text-slate-500 dark:text-slate-400"> · so far</span>}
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
);

// ---- Totals ---------------------------------------------------------------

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

// ---- Breakdown ------------------------------------------------------------

interface BreakdownRow {
  key: string;
  to: string;
  icon: string;
  color: string;
  name: string;
  detail: string;
  amount: number;
}

interface BreakdownList {
  focus: Exclude<Focus, 'all'>;
  tab: string;
  title: string;
  icon: React.ReactNode;
  empty: string;
  /** What the list adds up to: the matching total above. */
  total: number;
  signed: boolean;
  /** What a row is called in the summary ("source", "item"). */
  noun: string;
  rows: BreakdownRow[];
}

/** Share of the list a row makes up, for "62%" (left out unless at least two rows have an amount). */
const shareOf = (amount: number, rows: BreakdownRow[]): string | null => {
  const base = rows.reduce((s, r) => s + Math.abs(r.amount), 0);
  if (rows.filter((r) => r.amount !== 0).length < 2 || amount === 0) return null;
  const pct = (Math.abs(amount) / base) * 100;
  return pct < 1 ? '<1%' : `${Math.round(pct)}%`;
};

const BreakdownCard: React.FC<{
  data: ReviewData;
  focus: Focus;
  onFocus: (f: Focus) => void;
  colors: Colors;
  formatAmount: Fmt;
  className?: string;
}> = ({ data, focus, onFocus, colors, formatAmount, className = '' }) => {
  const byAmount = (rows: BreakdownRow[]) => rows.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  // Each list is exactly what makes up its total above (and its line in the chart), so they add up
  const lists: BreakdownList[] = [
    {
      focus: 'earned',
      tab: 'Earned',
      title: 'Earned',
      icon: <Wallet className="w-4 h-4" style={{ color: colors.earned }} />,
      empty: 'Nothing earned.',
      total: data.totals.earned,
      signed: false,
      noun: 'source',
      rows: byAmount(
        data.income
          .filter((i) => i.earned !== 0)
          .map((i) => ({ key: i.id, to: `/income/${i.id}`, icon: i.icon, color: i.color, name: i.name, detail: '', amount: i.earned }))
      ),
    },
    {
      focus: 'spent',
      tab: 'Spent',
      title: 'Spent',
      icon: <Receipt className="w-4 h-4" style={{ color: colors.spent }} />,
      empty: 'Nothing spent.',
      total: data.totals.spent,
      signed: false,
      noun: 'item',
      rows: byAmount([
        // Expense payments; what was paid straight from savings is noted, not counted
        ...data.expenses.map((e) => ({
          key: `exp-${e.id}`,
          to: `/expenses/${e.id}`,
          icon: e.icon,
          color: e.color,
          name: e.name,
          detail: `${e.count} payment${e.count === 1 ? '' : 's'}${
            e.fromSavings > 0 ? ` · ${formatAmount(e.fromSavings)} from savings, not counted` : ''
          }`,
          amount: e.cash,
        })),
        // Costs logged on an income source
        ...data.income
          .filter((i) => i.costs !== 0)
          .map((i) => ({
            key: `cost-${i.id}`,
            to: `/income/${i.id}`,
            icon: i.icon,
            color: i.color,
            name: i.name,
            detail: 'Costs of this income source',
            amount: i.costs,
          })),
      ]),
    },
    {
      focus: 'setAside',
      tab: 'Set aside',
      title: 'Set aside',
      icon: <PiggyBank className="w-4 h-4" style={{ color: colors.setAside }} />,
      empty: 'Nothing set aside.',
      total: data.totals.setAside,
      signed: true,
      noun: 'item',
      rows: byAmount([
        // Savings goals: deposits minus what was taken back
        ...data.savings.map((g) => ({
          key: `goal-${g.id}`,
          to: `/savings/${g.id}`,
          icon: g.icon,
          color: g.color,
          name: g.name,
          detail: [
            g.withdrawn > 0 ? `${formatAmount(g.withdrawn)} taken back` : '',
            g.spent > 0 ? `${formatAmount(g.spent)} spent from it` : '',
          ]
            .filter(Boolean)
            .join(' · ') || 'Savings goal',
          amount: g.deposited - g.withdrawn,
        })),
        // Contributions to an income source (an investment), minus withdrawals
        ...data.income
          .filter((i) => i.setAside !== 0)
          .map((i) => ({
            key: `inv-${i.id}`,
            to: `/income/${i.id}`,
            icon: i.icon,
            color: i.color,
            name: i.name,
            detail: i.setAside > 0 ? 'Put in (Income)' : 'Taken out (Income)',
            amount: i.setAside,
          })),
      ]),
    },
  ];
  const open = lists.find((l) => l.focus === focus);
  const signedAmount = (amount: number, signed: boolean) => `${signed && amount > 0 ? '+' : ''}${formatAmount(amount)}`;

  return (
    <Card padding="none" className={`flex flex-col min-h-0 ${className}`}>
      <div className="px-5 pt-5 pb-3">
        <div className="flex items-baseline justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{open ? open.title : 'Breakdown'}</h2>
          {open && open.rows.length > 0 && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono-num tabular-nums font-medium text-slate-700 dark:text-slate-200">
                {signedAmount(open.total, open.signed)}
              </span>{' '}
              total
            </span>
          )}
        </div>
        <div className="grid grid-cols-4 p-1 rounded-lg bg-slate-100 dark:bg-slate-800" role="tablist" aria-label="Breakdown">
          {(['all', ...lists.map((l) => l.focus)] as Focus[]).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={focus === f}
              onClick={() => onFocus(f)}
              className={`px-1.5 py-1 text-xs font-medium rounded-md truncate transition-colors ${
                focus === f
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {f === 'all' ? 'All' : lists.find((l) => l.focus === f)!.tab}
            </button>
          ))}
        </div>
      </div>

      {/* Scrolls inside the card when a list is long; the bar sits just inside the edge, the rows stay aligned */}
      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin pl-5 pr-3.5 mr-1.5 pb-4" role="tabpanel">
        {!open ? (
          <>
            <MoneyFlowBar totals={data.totals} colors={colors} formatAmount={formatAmount} />
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {lists.map((l) => (
                <button
                  key={l.focus}
                  type="button"
                  onClick={() => onFocus(l.focus)}
                  className="w-full flex items-center gap-2.5 py-2 text-left group"
                >
                  <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-slate-100 dark:bg-slate-800" aria-hidden="true">
                    {l.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate group-hover:underline">{l.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {l.rows.length === 0
                        ? l.empty.replace(/\.$/, '')
                        : l.rows.length === 1
                          ? l.rows[0].name
                          : `${l.rows.length} ${l.noun}s · top: ${l.rows[0].name}`}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-sm font-semibold font-mono-num tabular-nums ${
                      l.signed && l.total < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {signedAmount(l.total, l.signed)}
                  </span>
                  <ChevronRight className="w-4 h-4 shrink-0 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300" />
                </button>
              ))}
            </div>
          </>
        ) : open.rows.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-3">{open.empty}</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {open.rows.map((r) => {
              const share = shareOf(r.amount, open.rows);
              return (
                <Link key={r.key} to={r.to} className="flex items-center gap-2.5 py-2.5 group">
                  <IconTile icon={r.icon} color={r.color} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate group-hover:underline">{r.name}</div>
                    {r.detail && <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{r.detail}</div>}
                  </div>
                  <div className="shrink-0 text-right">
                    <div
                      className={`text-sm font-semibold font-mono-num tabular-nums ${
                        open.signed && r.amount < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {signedAmount(r.amount, open.signed)}
                    </div>
                    {share && <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{share}</div>}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
};

/**
 * Where the money went, as one bar: spent, set aside and what's left, as shares of what came in
 * (earned, plus anything taken back out of savings). When more went out than came in, the bar
 * shows what went out instead and says by how much.
 */
const MoneyFlowBar: React.FC<{ totals: ReviewData['totals']; colors: Colors; formatAmount: Fmt }> = ({ totals, colors, formatAmount }) => {
  const putIn = Math.max(0, totals.setAside);
  const takenBack = Math.max(0, -totals.setAside);
  const cameIn = totals.earned + takenBack;
  const wentOut = totals.spent + putIn;
  const base = Math.max(cameIn, wentOut);
  if (base <= 0) return null;
  const parts = [
    { label: 'Spent', value: totals.spent, color: colors.spent },
    { label: 'Set aside', value: putIn, color: colors.setAside },
    { label: 'Left over', value: Math.max(0, totals.leftOver), color: colors.leftOver },
  ].filter((p) => p.value > 0);
  const pct = (n: number) => {
    const p = (n / base) * 100;
    return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
  };
  return (
    <div className="pb-2.5 border-b border-slate-100 dark:border-slate-800">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Where the money went</div>
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800 gap-px"
        role="img"
        aria-label={parts.map((p) => `${p.label} ${pct(p.value)}`).join(', ')}
      >
        {parts.map((p) => (
          <div key={p.label} style={{ width: `${(p.value / base) * 100}%`, backgroundColor: p.color }} />
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
        {parts.map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: p.color }} aria-hidden="true" />
            {p.label} <span className="font-medium tabular-nums text-slate-700 dark:text-slate-200">{pct(p.value)}</span>
          </span>
        ))}
      </div>
      {wentOut > cameIn ? (
        <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
          {formatAmount(wentOut - cameIn)} more went out than came in.
        </p>
      ) : takenBack > 0 ? (
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          Includes {formatAmount(takenBack)} taken back out of savings.
        </p>
      ) : null}
    </div>
  );
};
