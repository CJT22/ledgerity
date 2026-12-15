import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CircleCheck,
  CreditCard,
  HandCoins,
  PiggyBank,
  Star,
} from 'lucide-react';
import React, { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../api';
import {
  accentHex,
  accentStripe,
  Card,
  EmptyState,
  IconTile,
  InlineIcon,
  PaymentDraftTarget,
  ProgressBar,
  QuickPaymentModal,
  StatCard,
  StatusBadge,
  CHART_CURVE,
  LoadError,
} from '../../components';
import { QuickAddMenu } from '../../components/QuickActions';
import { useApp, usePageData } from '../../context/AppContext';
import { addDaysISO, addMonthsISO, diffDaysISO, formatShortDate } from '@shared/domain';
import { DashboardData, DashboardIncome, DashboardSavings, ProjectionRow, UpcomingDueItem } from '@shared/types';
import { ProjectionEndBanner } from '../projections/ProjectionEnd';
import { MiniCalendar } from './MiniCalendar';

type ChartRange = '1m' | '3m' | 'all';
const RANGES: { value: ChartRange; label: string }[] = [
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: 'all', label: 'All' },
];
/** How many dues the Upcoming card lists before pointing to the Calendar. */
const UPCOMING_SHOWN = 6;

const whenText = (days: number) => (days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`);

export const DashboardPage: React.FC = () => {
  const { formatAmount, formatCompact, formatDate, resolvedTheme } = useApp();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [payTarget, setPayTarget] = useState<PaymentDraftTarget | null>(null);
  const [range, setRange] = useState<ChartRange>('3m');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getDashboard();
      setData(res);
      setLoadError(null);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  usePageData(load);

  const openPayDue = (due: UpcomingDueItem) => {
    setPayTarget({
      title: due.title,
      subtitle: due.expenseName,
      targetType: due.targetType,
      targetId: due.targetId,
      occurrenceDate: due.occurrenceDate,
      suggestedAmount: due.remaining,
    });
  };

  // What happened on each day of the main projection, for the chart's tooltip
  const rowsByDate = useMemo(() => {
    const map = new Map<string, ProjectionRow[]>();
    for (const r of data?.activeProjection?.rows ?? []) {
      if (r.skipped || r.excluded || r.effectiveAmount === 0) continue;
      const list = map.get(r.effectiveDate) ?? [];
      list.push(r);
      map.set(r.effectiveDate, list);
    }
    return map;
  }, [data]);

  if (loadError && !loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Dashboard</h1>
        <LoadError what="the dashboard" error={loadError} onRetry={load} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      </div>
    );
  }

  const isDark = resolvedTheme === 'dark';
  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const dotRing = isDark ? '#0f172a' : '#ffffff';
  const main = data.activeProjection;

  // Chart: from a few days before today to the chosen range (or the whole projection)
  const timeline = main?.timeline ?? [];
  const rangeFrom = range === 'all' ? '' : addDaysISO(data.today, -7);
  const rangeTo = range === 'all' ? '9999-12-31' : addMonthsISO(data.today, range === '1m' ? 1 : 3);
  const visible = timeline.filter((pt) => pt.date >= rangeFrom && pt.date <= rangeTo);
  const chartData = visible.map((pt) => ({ date: pt.date, balance: pt.total / 100 }));
  const low = visible.reduce<(typeof visible)[number] | null>((m, pt) => (!m || pt.total < m.total ? pt : m), null);
  const todayInChart = visible.some((pt) => pt.date === data.today);

  // With no expenses there is nothing to be "caught up" on, so the card stays neutral.
  const allCaughtUp = data.overdueDues.length === 0 && data.expenseSummaries.length > 0;
  const allCalendarDues = [...data.overdueDues, ...data.upcomingDues30Days];

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Dashboard
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            As of {formatDate(data.today)} · {data.currentCutoffLabel}
          </p>
          {main && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-1.5">
              <Star className="w-3 h-3 text-amber-500 fill-current" aria-hidden="true" />
              <span>
                Following{' '}
                <Link
                  to={`/projections/${main.projection.id}`}
                  className="font-medium text-slate-700 dark:text-slate-200 hover:underline"
                >
                  {main.projection.name}
                </Link>
                {main.projection.rolling ? ' (rolling)' : ''}
              </span>
              <span aria-hidden="true">·</span>
              <Link to="/projections" className="font-medium text-emerald-600 dark:text-emerald-400 hover:underline">
                Change
              </Link>
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <QuickAddMenu />
          {main && (
            <Link
              to={`/projections/${main.projection.id}`}
              className="px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-700 transition-colors whitespace-nowrap"
            >
              Open Projection
            </Link>
          )}
        </div>
      </div>

      {main && (
        <ProjectionEndBanner
          projection={main.projection}
          endState={data.mainProjectionEndState}
          context="The Dashboard follows it, so its balance and chart stop there."
          onChanged={() => void load()}
        />
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Projected Balance Today"
          value={main ? formatAmount(data.totalBalance) : '—'}
          tone={data.totalBalance < 0 ? 'negative' : 'default'}
          subtext={main ? `From ${main.projection.name}` : 'Create a projection to see this'}
        />

        <StatCard
          label="Cutoff & Next Payday"
          value={
            data.daysUntilNextPayday === null
              ? '—'
              : data.daysUntilNextPayday === 0
                ? 'Payday today'
                : `${data.daysUntilNextPayday} day${data.daysUntilNextPayday === 1 ? '' : 's'} to payday`
          }
          tone="positive"
          subtext={
            <span>
              {data.nextPaydayDate ? formatDate(data.nextPaydayDate) : ''}
              {/* Without a projection there's no balance to project, so don't show a made-up 0 */}
              {main && (
                <>
                  {data.nextPaydayDate ? ' · ' : ''}
                  Projected at cutoff end:{' '}
                  <strong className="font-mono-num tabular-nums text-slate-700 dark:text-slate-200">
                    {formatAmount(data.moneyLeftThisCutoff)}
                  </strong>
                </>
              )}
            </span>
          }
        />

        <StatCard
          label={main ? `End Balance (${main.projection.name})` : 'Projection End Balance'}
          value={main ? formatAmount(main.summary.endBalance) : '—'}
          tone={main && main.summary.endBalance < 0 ? 'negative' : 'default'}
          subtext={
            main
              ? `Low: ${formatAmount(main.summary.lowestBalance)} on ${formatShortDate(main.summary.lowestBalanceDate)}`
              : 'Create a projection to forecast balance'
          }
        />

        <StatCard
          label="Overdue Dues"
          value={formatAmount(data.totalOverdueAmount)}
          tone={data.overdueCount > 0 ? 'negative' : 'positive'}
          subtext={
            data.overdueCount > 0
              ? `${data.overdueCount} item${data.overdueCount === 1 ? '' : 's'} needing payment`
              : 'All committed dues are up to date'
          }
        />
      </div>

      {/* Income & Savings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <IncomeCard income={data.income} today={data.today} formatAmount={formatAmount} formatDate={formatDate} />
        <SavingsCard savings={data.savings} formatAmount={formatAmount} formatCompactAmount={formatCompact} />
      </div>

      {/* Main Chart + Calendar Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <Card className="lg:col-span-2 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {main ? `${main.projection.name} — Projected Cashflow` : 'Projected Cashflow'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <span>Balance at the end of each day</span>
                {main && (
                  <>
                    <ChartKey color="bg-emerald-500" label="Payday" />
                    <ChartKey color="bg-rose-500" label="Big outflow" />
                    <ChartKey color="bg-amber-500" label="Lowest" />
                  </>
                )}
              </p>
            </div>
            {main && (
              <div className="flex items-center gap-3">
                <div
                  className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800"
                  role="group"
                  aria-label="Chart range"
                >
                  {RANGES.map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      onClick={() => setRange(r.value)}
                      aria-pressed={range === r.value}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                        range === r.value
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <Link
                  to={`/projections/${main.projection.id}`}
                  className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  <span>Full ledger</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>

          {chartData.length > 0 ? (
            <div className="h-64 lg:h-auto lg:flex-1 lg:min-h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 22, right: 16, left: 4, bottom: 8 }}>
                  <defs>
                    <linearGradient id="dashBalGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(v) => formatShortDate(String(v))}
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    minTickGap={28}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompact(Math.round(Number(v) * 100))}
                    tick={{ fontSize: 11, fill: axisTickColor }}
                    width={64}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={({ active, label, payload }) =>
                      active && payload?.length ? (
                        <DayTooltip
                          date={String(label)}
                          balance={Math.round(Number(payload[0].value) * 100)}
                          rows={rowsByDate.get(String(label)) ?? []}
                          formatAmount={formatAmount}
                          formatDate={formatDate}
                        />
                      ) : null
                    }
                  />
                  {visible.some((pt) => pt.total < 0) && <ReferenceLine y={0} stroke="#ef4444" strokeOpacity={0.5} />}
                  {todayInChart && (
                    <ReferenceLine
                      x={data.today}
                      stroke={isDark ? '#38bdf8' : '#0284c7'}
                      strokeDasharray="4 4"
                      label={{
                        value: 'Today',
                        position: 'top',
                        fill: isDark ? '#38bdf8' : '#0284c7',
                        fontSize: 11,
                      }}
                    />
                  )}
                  <Area
                    type={CHART_CURVE}
                    dataKey="balance"
                    name="Total Balance"
                    stroke="#10b981"
                    strokeWidth={2}
                    fill="url(#dashBalGrad)"
                  />
                  {visible
                    .filter((pt) => pt.hasPayday)
                    .map((pt) => (
                      <ReferenceDot
                        key={`pd_${pt.date}`}
                        x={pt.date}
                        y={pt.total / 100}
                        r={3.5}
                        fill="#10b981"
                        stroke={dotRing}
                        strokeWidth={1.5}
                      />
                    ))}
                  {visible
                    .filter((pt) => pt.hasBigMinus)
                    .map((pt) => (
                      <ReferenceDot
                        key={`bm_${pt.date}`}
                        x={pt.date}
                        y={pt.total / 100}
                        r={4}
                        fill="#ef4444"
                        stroke={dotRing}
                        strokeWidth={1.5}
                      />
                    ))}
                  {low && (
                    <ReferenceDot
                      x={low.date}
                      y={low.total / 100}
                      r={5}
                      fill="#f59e0b"
                      stroke={dotRing}
                      strokeWidth={2}
                      label={{
                        value: `Low ${formatCompact(low.total)}`,
                        position: 'bottom',
                        fill: isDark ? '#fbbf24' : '#b45309',
                        fontSize: 11,
                        fontWeight: 600,
                      }}
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              icon={<CalendarClock className="w-5 h-5" />}
              title="No active projection"
              description="Create a cashflow projection to see your future balance curve."
            />
          )}
        </Card>

        <Card>
          <MiniCalendar
            today={data.today}
            paydayDates={data.paydayDatesInRange}
            dues={allCalendarDues}
            marks={data.calendarMarks}
          />
        </Card>
      </div>

      {/* Overdue & Upcoming Dues Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              {data.overdueDues.length > 0 ? (
                <AlertTriangle className="w-4 h-4 text-rose-500" />
              ) : (
                <CircleCheck
                  className={`w-4 h-4 ${allCaughtUp ? 'text-emerald-500' : 'text-slate-400'}`}
                />
              )}
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Overdue Dues
                {data.overdueDues.length > 0 && ` (${data.overdueDues.length})`}
              </h2>
            </div>
          </div>

          {allCaughtUp ? (
            <AllCaughtUp
              today={data.today}
              upcoming={data.upcomingDues30Days}
              formatAmount={formatAmount}
              formatDate={formatDate}
            />
          ) : data.overdueDues.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              No dues yet. Add an expense to start tracking them.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.overdueDues.map((due) => (
                <DueRow
                  key={due.id}
                  due={due}
                  overdue
                  amount={formatAmount(due.remaining)}
                  dateText={`Due ${formatDate(due.dueDate)}`}
                  onPay={() => openPayDue(due)}
                />
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-amber-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Upcoming Dues (Next 30 Days)
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {data.upcomingDues30Days.length} scheduled
            </span>
          </div>

          {data.upcomingDues30Days.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              No dues scheduled within the next 30 days.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.upcomingDues30Days.slice(0, UPCOMING_SHOWN).map((due) => (
                <DueRow
                  key={due.id}
                  due={due}
                  amount={formatAmount(due.remaining)}
                  dateText={formatDate(due.dueDate)}
                  onPay={() => openPayDue(due)}
                />
              ))}
            </div>
          )}
          {data.upcomingDues30Days.length > UPCOMING_SHOWN && (
            <Link
              to="/calendar"
              className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              See all {data.upcomingDues30Days.length} in the Calendar
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </Card>
      </div>

      {/* Expense Progress + Recent Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Expense Progress
            </h2>
            <Link
              to="/expenses"
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              All expenses
            </Link>
          </div>
          <div className="space-y-4">
            {data.expenseSummaries.map((es) => (
              <Link
                key={es.expense.id}
                to={`/expenses/${es.expense.id}`}
                className="block rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                style={accentStripe(es.expense.color)}
              >
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <IconTile icon={es.expense.icon} color={es.expense.color} size="sm" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {es.expense.name}
                    </span>
                    <span className="shrink-0">
                      <StatusBadge status={es.status} />
                    </span>
                  </div>
                  <div className="text-xs font-mono-num tabular-nums sm:text-right sm:shrink-0">
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatAmount(es.paidSoFar)}
                    </span>
                    <span className="text-slate-400 dark:text-slate-500"> paid</span>
                    {es.remainingCommitted > 0 && (
                      <span className="text-slate-500 dark:text-slate-400">
                        {' '}
                        · {formatAmount(es.remainingCommitted)} left
                      </span>
                    )}
                    {es.plannedEstimated > 0 && (
                      <span className="text-violet-600 dark:text-violet-400">
                        {' '}
                        · {formatAmount(es.plannedEstimated)} planned
                      </span>
                    )}
                  </div>
                </div>
                <ProgressBar
                  segments={[
                    {
                      key: 'paid',
                      label: `Paid: ${formatAmount(es.paidSoFar)}`,
                      value: es.paidSoFar,
                      colorClass: 'bg-emerald-500',
                    },
                    {
                      key: 'remaining',
                      label: `Remaining: ${formatAmount(
                        Math.max(0, es.remainingCommitted - es.financingRemaining)
                      )}`,
                      value: Math.max(0, es.remainingCommitted - es.financingRemaining),
                      colorClass: 'bg-slate-300 dark:bg-slate-600',
                    },
                    {
                      key: 'interest',
                      label: `Interest & fees left: ${formatAmount(es.financingRemaining)}`,
                      value: es.financingRemaining,
                      colorClass: 'bg-amber-400',
                    },
                    {
                      key: 'planned',
                      label: `Planned: ${formatAmount(es.plannedEstimated)}`,
                      value: es.plannedEstimated,
                      colorClass: 'bg-violet-400',
                      dashed: true,
                    },
                  ]}
                />
              </Link>
            ))}
          </div>
        </Card>

        <Card>
          <div className="flex items-center gap-2 mb-4">
            <CreditCard className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Payments
            </h2>
          </div>
          {data.recentPayments.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No payments logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.recentPayments.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {p.expenseIcon && (
                        <>
                          <InlineIcon icon={p.expenseIcon} color={p.expenseColor} />{' '}
                        </>
                      )}
                      {p.targetLabel}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {formatDate(p.date)}
                    </div>
                  </div>
                  <span className="text-xs font-semibold font-mono-num tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                    {formatAmount(p.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <QuickPaymentModal
        target={payTarget}
        onClose={() => setPayTarget(null)}
        onSaved={() => void load()}
      />
    </div>
  );
};

type Fmt = (cents: number) => string;

const ChartKey: React.FC<{ color: string; label: string }> = ({ color, label }) => (
  <span className="inline-flex items-center gap-1">
    <span className={`w-2 h-2 rounded-full ${color}`} aria-hidden="true" />
    {label}
  </span>
);

/** Chart tooltip: the day's closing balance and what happened that day. */
const DayTooltip: React.FC<{
  date: string;
  balance: number;
  rows: ProjectionRow[];
  formatAmount: Fmt;
  formatDate: (iso: string) => string;
}> = ({ date, balance, rows, formatAmount, formatDate }) => {
  const shown = rows.slice(0, 4);
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 shadow-lg text-xs max-w-[16rem]">
      <div className="font-medium text-slate-500 dark:text-slate-400">{formatDate(date)}</div>
      <div className="mt-0.5 text-sm font-semibold font-mono-num tabular-nums text-slate-900 dark:text-slate-100">
        {formatAmount(balance)}
      </div>
      {shown.length > 0 && (
        <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 space-y-0.5">
          {shown.map((r) => (
            <div key={r.rowKey} className="flex items-center justify-between gap-3">
              <span className="truncate text-slate-600 dark:text-slate-300">{r.name}</span>
              <span
                className={`shrink-0 font-mono-num tabular-nums ${
                  r.type === 'add' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {/* A checkpoint sets the balance: show what it was set to, not the correction */}
                {r.type === 'adjustment'
                  ? `set to ${formatAmount(r.runningTotal)}`
                  : `${r.type === 'add' ? '+' : '−'}${formatAmount(Math.abs(r.effectiveAmount))}`}
              </span>
            </div>
          ))}
          {rows.length > shown.length && (
            <div className="text-slate-400 dark:text-slate-500">and {rows.length - shown.length} more</div>
          )}
        </div>
      )}
    </div>
  );
};

const CardHeader: React.FC<{ icon: React.ReactNode; title: string; to: string; linkLabel: string }> = ({
  icon,
  title,
  to,
  linkLabel,
}) => (
  <div className="flex items-center justify-between mb-3">
    <div className="flex items-center gap-2">
      {icon}
      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
    </div>
    <Link to={to} className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline">
      {linkLabel}
    </Link>
  </div>
);

const bigNumber = 'text-xl sm:text-2xl font-semibold tracking-tight font-mono-num tabular-nums text-slate-900 dark:text-slate-100';
const tileLink =
  'rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors';

/** Income at a glance: expected soon, the next pay, and earned this month. */
const IncomeCard: React.FC<{
  income: DashboardIncome | null;
  today: string;
  formatAmount: Fmt;
  formatDate: (iso: string) => string;
}> = ({ income, today, formatAmount, formatDate }) => (
  <Card className="flex flex-col">
    <CardHeader
      icon={<HandCoins className="w-4 h-4 text-sky-500" />}
      title="Income"
      to="/income"
      linkLabel={income ? 'All income' : 'Open Income'}
    />
    {!income ? (
      <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
        Add your job, a side business or an investment on the Income page to see your pay here.
      </p>
    ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <div className={bigNumber}>{formatAmount(income.expectedNext30Days)}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">expected in the next 30 days</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            Earned this month:{' '}
            <span className="font-medium font-mono-num tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatAmount(income.earnedThisMonth)}
            </span>
          </div>
        </div>
        {income.nextIncomeDate && income.nextIncomeSourceId ? (
          <Link to={`/income/${income.nextIncomeSourceId}`} className={tileLink}>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Next pay {whenText(diffDaysISO(income.nextIncomeDate, today))} · {formatDate(income.nextIncomeDate)}
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {income.nextIncomeName}
              </span>
              <span className="shrink-0 text-sm font-semibold font-mono-num tabular-nums text-emerald-600 dark:text-emerald-400">
                +{formatAmount(income.nextIncomeAmount)}
              </span>
            </div>
          </Link>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400 self-center">No pay scheduled yet.</p>
        )}
      </div>
    )}
  </Card>
);

/** Savings at a glance: total saved, this month's change, and the goal closest to its target. */
const SavingsCard: React.FC<{ savings: DashboardSavings | null; formatAmount: Fmt; formatCompactAmount: Fmt }> = ({
  savings,
  formatAmount,
  formatCompactAmount,
}) => {
  const header = (
    <CardHeader
      icon={<PiggyBank className="w-4 h-4 text-violet-500" />}
      title="Savings"
      to="/savings"
      linkLabel={savings ? 'All goals' : 'Open Savings'}
    />
  );
  if (!savings) {
    return (
      <Card className="flex flex-col">
        {header}
        <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
          Save up for something, or keep an emergency fund, on the Savings page to see your progress here.
        </p>
      </Card>
    );
  }
  const c = savings.closest;
  const size = 44;
  const stroke = 5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <Card className="flex flex-col">
      {header}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <div className={bigNumber}>{formatAmount(savings.totalSaved)}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            saved across {savings.goalCount} goal{savings.goalCount === 1 ? '' : 's'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            This month:{' '}
            <span
              className={`font-medium font-mono-num tabular-nums ${
                savings.thisMonth < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {savings.thisMonth < 0 ? '−' : '+'}
              {formatAmount(Math.abs(savings.thisMonth))}
            </span>
          </div>
        </div>
        {c ? (
          <Link to={`/savings/${c.id}`} className={`${tileLink} flex items-center gap-3`}>
            <svg width={size} height={size} className="shrink-0 -rotate-90" aria-hidden="true">
              <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                strokeWidth={stroke}
                className="stroke-slate-200 dark:stroke-slate-800"
              />
              <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                strokeWidth={stroke}
                strokeLinecap="round"
                stroke={accentHex(c.color)}
                strokeDasharray={circ}
                strokeDashoffset={circ * (1 - Math.min(1, Math.max(0, c.progress)))}
              />
            </svg>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Closest to its target · {Math.floor(c.progress * 100)}%
              </div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{c.name}</div>
              <div className="text-xs font-mono-num tabular-nums text-slate-500 dark:text-slate-400 truncate">
                {formatCompactAmount(c.saved)} of {formatCompactAmount(c.target)}
              </div>
            </div>
          </Link>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400 self-center">No target goals running.</p>
        )}
      </div>
    </Card>
  );
};

/** Shown in the Overdue card when nothing is overdue: a short well-done, plus what's next. */
const AllCaughtUp: React.FC<{
  today: string;
  /** Sorted by due date, soonest first. */
  upcoming: UpcomingDueItem[];
  formatAmount: (amount: number) => string;
  formatDate: (date: string) => string;
}> = ({ today, upcoming, formatAmount, formatDate }) => {
  const next = upcoming[0];
  const days = next ? diffDaysISO(next.dueDate, today) : 0;
  const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  const othersSameDay = next ? upcoming.filter((d) => d.dueDate === next.dueDate).length - 1 : 0;

  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-5 py-4">
      <div className="flex flex-col items-center text-center">
        <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-3">
          <Check className="w-6 h-6" strokeWidth={2.5} aria-hidden="true" />
        </div>
        <p className="text-base font-semibold text-slate-900 dark:text-slate-100">
          You're all caught up
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Every due so far is taken care of.
        </p>
      </div>

      {next ? (
        <Link
          to={`/expenses/${next.expenseId}`}
          title={next.title}
          className="w-full max-w-md flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <IconTile icon={next.expenseIcon} color={next.expenseColor} size="sm" />
            <div className="min-w-0">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Next due {when} · {formatDate(next.dueDate)}
              </p>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 line-clamp-2">
                {next.title}
              </p>
              {othersSameDay > 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  and {othersSameDay} more that day
                </p>
              )}
            </div>
          </div>
          <span className="shrink-0 text-sm font-semibold font-mono-num tabular-nums text-slate-900 dark:text-slate-100">
            {formatAmount(next.remaining)}
          </span>
        </Link>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Nothing due in the next 30 days either.
        </p>
      )}
    </div>
  );
};

/** One due in the Overdue / Upcoming lists. Badge sits on the meta line so it never shifts. */
const DueRow: React.FC<{
  due: UpcomingDueItem;
  overdue?: boolean;
  amount: string;
  dateText: string;
  onPay: () => void;
}> = ({ due, overdue = false, amount, dateText, onPay }) => (
  <div className="py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
    <div className="min-w-0">
      <Link
        to={`/expenses/${due.expenseId}`}
        className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:underline min-w-0"
        title={due.title}
      >
        <IconTile icon={due.expenseIcon} color={due.expenseColor} size="sm" />
        <span className="truncate">{due.title}</span>
      </Link>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
        <StatusBadge status={overdue ? 'overdue' : due.status} />
        <span>
          {dateText} · {due.subtitle}
        </span>
      </div>
    </div>
    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
      <span
        className={`text-sm font-semibold font-mono-num tabular-nums ${
          overdue ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
        }`}
      >
        {amount}
      </span>
      <button
        type="button"
        onClick={onPay}
        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
          overdue
            ? 'bg-rose-600 text-white hover:bg-rose-700'
            : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        Log payment
      </button>
    </div>
  </div>
);
