import {
  Archive,
  ArchiveRestore,
  CalendarCog,
  Edit3,
  ExternalLink,
  HandCoins,
  Link2,
  Plus,
  SkipForward,
  Trash2,
  TrendingUp,
  Unlink,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../api';
import { ChartMarkerSettings, lineSweep, renderChartLegend, Card, StatusText, EmptyState, IconSelect, IconTile, StatCard, CHART_CURVE, isNotFoundError, LoadError } from '../../components';
import { useApp } from '../../context/AppContext';
import { formatShortDate, todayISODate } from '@shared/domain';
import {
  ExpenseSummary,
  IncomeEntry,
  IncomeFlow,
  IncomeFlowType,
  IncomeSchedule,
  IncomeSourceDetailPayload,
  IncomeValuation,
} from '@shared/types';
import { IncomeDateModal } from './IncomeDateModal';
import { IncomeEntryModal } from './IncomeEntryModal';
import { IncomeScheduleDrawer } from './IncomeScheduleDrawer';
import { IncomeSourceFormModal } from './IncomeSourceFormModal';
import {
  CATEGORY_LABELS,
  describeRecurrence,
  FLOW_LABELS,
  flowSignChar,
  flowToneClass,
  KIND_LABELS,
  primaryBtn,
  secondaryBtn,
} from './incomeLabels';
import { StandingBadge } from './StandingBadge';
import { ValuationModal } from './ValuationModal';

const UPCOMING_LIMIT = 60;
const iconBtn =
  'p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-800';

export const IncomeSourceDetailPage: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { formatAmount, formatCompact, formatDate, resolvedTheme, toast, toastDeleted, confirm, dataVersion } = useApp();

  const [data, setData] = useState<IncomeSourceDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [tab, setTab] = useState<'past' | 'upcoming'>('past');
  const [allExpenses, setAllExpenses] = useState<ExpenseSummary[]>([]);
  const [linkPick, setLinkPick] = useState('');

  const [editSourceOpen, setEditSourceOpen] = useState(false);
  const [scheduleDrawer, setScheduleDrawer] = useState<{ open: boolean; schedule: IncomeSchedule | null }>({
    open: false,
    schedule: null,
  });
  const [entryModal, setEntryModal] = useState<{ open: boolean; entry: IncomeEntry | null; type?: IncomeFlowType }>({
    open: false,
    entry: null,
  });
  const [valuationModal, setValuationModal] = useState<{ open: boolean; valuation: IncomeValuation | null }>({
    open: false,
    valuation: null,
  });
  const [editingDate, setEditingDate] = useState<IncomeFlow | null>(null);

  const load = useCallback(async () => {
    try {
      const [detail, expenses] = await Promise.all([api.getIncomeSource(id), api.getExpenses()]);
      setData(detail);
      setAllExpenses(expenses);
      setNotFound(false);
      setLoadError(null);
    } catch (err) {
      // Only a missing item is "not found"; anything else (e.g. the server is down) can be retried
      setNotFound(isNotFoundError(err));
      setLoadError(isNotFoundError(err) ? null : err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load, dataVersion]);

  const today = todayISODate();
  const isDark = resolvedTheme === 'dark';
  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const axisTickColor = isDark ? '#94a3b8' : '#64748b';
  const settledDates = useRef<string | null>(null);
  const markers: ChartMarkerSettings = {
    settledDates,
    lines: [{ date: today, label: 'Today', color: axisTickColor, dash: '2 4', fontSize: 10 }],
  };

  const chartData = useMemo(() => {
    if (!data) return [];
    const inv = data.source.kind === 'investment';
    const toUnits = (c: number | null | undefined) => (c === null || c === undefined ? null : c / 100);
    return data.summary.series.map((p) => {
      const actual = !p.projected;
      const bridge = p.date === today; // today belongs to both lines so they connect
      return inv
        ? {
            date: p.date,
            Value: actual ? toUnits(p.value) : null,
            'Put in': actual ? toUnits(p.invested) : null,
            'Put in (expected)': !actual || bridge ? toUnits(p.invested) : null,
          }
        : {
            date: p.date,
            Earned: actual ? toUnits(p.income) : null,
            Costs: actual ? toUnits(p.costs) : null,
            Net: actual ? toUnits(p.net) : null,
            'Net (expected)': !actual || bridge ? toUnits(p.net) : null,
          };
    });
  }, [data, today]);

  if (loading && !data) {
    return <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />;
  }
  if (loadError && !isNotFoundError(loadError)) {
    return <LoadError what="this income source" error={loadError} onRetry={load} />;
  }
  if (notFound || !data) {
    return (
      <EmptyState
        icon={<HandCoins className="w-5 h-5" />}
        title="Income source not found"
        description="It may have been deleted."
        actionLabel="Back to Income"
        onAction={() => navigate('/income')}
      />
    );
  }

  const { source, schedules, entries, valuations, linkedExpenses, flows, summary } = data;
  const isInvestment = source.kind === 'investment';
  const pastFlows = flows.filter((f) => !f.upcoming).reverse();
  const upcomingFlows = flows.filter((f) => f.upcoming).slice(0, UPCOMING_LIMIT);
  const shownFlows = tab === 'past' ? pastFlows : upcomingFlows;
  const linkable = allExpenses.filter((e) => !e.expense.incomeSourceId && !e.expense.archived);
  const entryById = new Map(entries.map((e) => [e.id, e]));

  const nextOfSchedule = (s: IncomeSchedule) =>
    flows.find((f) => f.scheduleId === s.id && f.upcoming && !f.skipped)?.date ?? null;

  // ---- Actions ------------------------------------------------------------

  const handleArchiveToggle = async () => {
    await api.updateIncomeSource(source.id, { archived: !source.archived });
    toast(source.archived ? 'Unarchived' : 'Archived. It no longer appears in projections.');
    void load();
  };

  const handleDeleteSource = async () => {
    const ok = await confirm({
      title: `Delete "${source.name}"?`,
      message:
        'This deletes its schedules, logged entries and value updates. Linked expenses are kept, just unlinked. You can undo this for a few minutes.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    toastDeleted('Income source deleted', await api.deleteIncomeSource(source.id));
    navigate('/income');
  };

  const handleDeleteSchedule = async (s: IncomeSchedule) => {
    const ok = await confirm({
      title: `Delete "${s.name}"?`,
      message: 'All of its dates, past and upcoming, stop counting here and in projections. You can undo this for a few minutes.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    toastDeleted('Schedule deleted', await api.deleteIncomeSchedule(s.id));
    void load();
  };

  const handleDeleteEntry = async (entry: IncomeEntry) => {
    toastDeleted('Entry deleted', await api.deleteIncomeEntry(entry.id));
    void load();
  };

  const handleDeleteValuation = async (v: IncomeValuation) => {
    toastDeleted('Value update deleted', await api.deleteIncomeValuation(v.id));
    void load();
  };

  const handleLinkExpense = async () => {
    if (!linkPick) return;
    await api.updateExpense(linkPick, { incomeSourceId: source.id });
    setLinkPick('');
    toast('Expense linked');
    void load();
  };

  const handleUnlinkExpense = async (expenseId: string, name: string) => {
    const ok = await confirm({
      title: `Unlink "${name}"?`,
      message: 'The expense stays on the Expenses page; it just stops counting as a cost here.',
      confirmLabel: 'Unlink',
    });
    if (!ok) return;
    await api.updateExpense(expenseId, { incomeSourceId: null });
    toast('Expense unlinked');
    void load();
  };

  // ---- Break-even message -------------------------------------------------

  const standingLine = (() => {
    if (isInvestment || summary.standing === 'no_activity') return null;
    if (summary.standing === 'profit') {
      if (summary.costsSoFar === 0) return null;
      return {
        tone: 'emerald' as const,
        text: summary.breakEvenDate
          ? `In profit since ${formatDate(summary.breakEvenDate)}: it has earned back everything it cost, and ${formatAmount(summary.netSoFar)} more.`
          : `It has always earned more than it cost: ${formatAmount(summary.netSoFar)} ahead.`,
      };
    }
    const gap = formatAmount(-summary.netSoFar);
    return {
      tone: 'amber' as const,
      text: summary.projectedBreakEvenDate
        ? `Costs are still ${gap} more than earnings. With what's scheduled, it should break even around ${formatDate(summary.projectedBreakEvenDate)}.`
        : `Costs are still ${gap} more than earnings, and what's scheduled doesn't close the gap within the next few months.`,
    };
  })();

  const breakdown = (Object.keys(summary.costBreakdown) as (keyof typeof summary.costBreakdown)[])
    .filter((k) => summary.costBreakdown[k] > 0)
    .map((k) => `${k === 'expenses' ? 'Linked expenses' : CATEGORY_LABELS[k]} ${formatCompact(summary.costBreakdown[k])}`)
    .join(' · ');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs text-slate-500 dark:text-slate-400 mb-1 break-words [overflow-wrap:anywhere]">
            <Link to="/income" className="hover:underline">
              Income
            </Link>{' '}
            / <span>{source.name}</span>
          </div>
          <div className="flex items-center gap-3">
            <IconTile icon={source.icon} color={source.color} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 break-words [overflow-wrap:anywhere]">{source.name}</h1>
                <StandingBadge summary={summary} />
                {source.archived && <span className="text-xs text-slate-500 dark:text-slate-400">· Archived</span>}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words [overflow-wrap:anywhere]">
                {KIND_LABELS[source.kind]}
                {source.description ? ` · ${source.description}` : ''}
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setEditSourceOpen(true)} className={secondaryBtn}>
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
          <button type="button" onClick={() => void handleArchiveToggle()} className={secondaryBtn}>
            {source.archived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
            <span>{source.archived ? 'Unarchive' : 'Archive'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDeleteSource()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* Stats */}
      {isInvestment ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Current Value"
            value={summary.currentValue !== null ? formatAmount(summary.currentValue) : '—'}
            size="lg"
            subtext={
              summary.lastValuation
                ? `Last updated ${formatDate(summary.lastValuation.date)}${
                    summary.currentValue !== summary.lastValuation.value ? ', plus money put in since' : ''
                  }`
                : 'No value update yet: shown as what you put in'
            }
          />
          <StatCard
            label="Put In"
            value={formatAmount(summary.contributedSoFar)}
            subtext={summary.withdrawnSoFar > 0 ? `Taken out ${formatAmount(summary.withdrawnSoFar)}` : 'Nothing taken out'}
          />
          <StatCard
            label="Gain / Loss"
            value={summary.gain !== null ? formatAmount(summary.gain, { showSign: summary.gain !== 0 }) : '—'}
            tone={(summary.gain ?? 0) >= 0 ? 'positive' : 'negative'}
            subtext={
              summary.returnRate !== null
                ? `${summary.returnRate >= 0 ? '+' : ''}${(summary.returnRate * 100).toFixed(2)}% on what you put in`
                : 'Value, plus withdrawals and payouts, minus what you put in'
            }
          />
          <StatCard
            label="Paid Out to You"
            value={formatAmount(summary.earnedSoFar)}
            tone="positive"
            subtext={
              summary.costsSoFar > 0
                ? `Paid out to you · fees & costs ${formatAmount(summary.costsSoFar)}`
                : 'Dividends or interest paid out to you'
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Earned So Far"
            value={formatAmount(summary.earnedSoFar)}
            tone="positive"
            size="lg"
            subtext={`${flows.filter((f) => !f.upcoming && !f.skipped && f.type === 'income').length} payments received`}
          />
          <StatCard
            label="Costs So Far"
            value={formatAmount(summary.costsSoFar)}
            tone={summary.costsSoFar > 0 ? 'negative' : 'default'}
            subtext={breakdown || 'No costs recorded'}
          />
          <StatCard
            label="Net So Far"
            value={formatAmount(summary.netSoFar, { showSign: summary.netSoFar !== 0 })}
            tone={summary.netSoFar >= 0 ? 'positive' : 'negative'}
            subtext="Earned minus costs"
          />
          <StatCard
            label="Next Income"
            value={summary.nextIncomeDate ? formatAmount(summary.nextIncomeAmount) : '—'}
            tone="planned"
            subtext={
              summary.nextIncomeDate
                ? `${formatDate(summary.nextIncomeDate)} · ${formatAmount(summary.expectedNext30Days)} in the next 30 days`
                : 'Nothing scheduled'
            }
          />
        </div>
      )}

      {standingLine && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs ${
            standingLine.tone === 'emerald'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
          }`}
        >
          {standingLine.text}
        </div>
      )}

      {/* Chart */}
      {chartData.length > 1 && (
        <Card>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
            {isInvestment ? 'Value vs. Money Put In' : 'Earnings vs. Costs Over Time'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            {isInvestment
              ? 'Value comes from your value updates. Dashed = scheduled top-ups ahead.'
              : 'Running totals. Net above zero means it has paid for itself. Dashed = expected from schedules.'}
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 20, right: 24, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v) => formatShortDate(String(v))}
                  tick={{ fontSize: 10, fill: axisTickColor }}
                  minTickGap={24}
                />
                <YAxis
                  tickFormatter={(v) => formatCompact(Math.round(Number(v) * 100))}
                  tick={{ fontSize: 10, fill: axisTickColor }}
                  width={58}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#e2e8f0',
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                  labelFormatter={(l) => formatDate(String(l))}
                  formatter={(v) => (v !== null ? formatAmount(Math.round(Number(v) * 100)) : '—')}
                />
                <Legend content={renderChartLegend} wrapperStyle={{ fontSize: '11px' }} />
                {isInvestment ? (
                  <>
                    <ReferenceLine y={0} stroke={gridStroke} />
                    <Line type={CHART_CURVE} dataKey="Value" stroke="#0ea5e9" strokeWidth={2.5} dot={false} connectNulls shape={lineSweep()} />
                    <Line type={CHART_CURVE} dataKey="Put in" stroke="#64748b" strokeWidth={2} dot={false} connectNulls shape={lineSweep(markers)} />
                    <Line
                      type={CHART_CURVE}
                      dataKey="Put in (expected)"
                      stroke="#64748b"
                      strokeWidth={2}
                      strokeDasharray="5 5"
                      dot={false}
                      connectNulls
                      shape={lineSweep()}
                    />
                  </>
                ) : (
                  <>
                    <ReferenceLine y={0} stroke={axisTickColor} />
                    <Line type={CHART_CURVE} dataKey="Earned" stroke="#10b981" strokeWidth={2} dot={false} connectNulls shape={lineSweep()} />
                    <Line type={CHART_CURVE} dataKey="Costs" stroke="#f43f5e" strokeWidth={2} dot={false} connectNulls shape={lineSweep()} />
                    <Line type={CHART_CURVE} dataKey="Net" stroke="#6366f1" strokeWidth={2.5} dot={false} connectNulls shape={lineSweep(markers)} />
                    <Line
                      type={CHART_CURVE}
                      dataKey="Net (expected)"
                      stroke="#6366f1"
                      strokeWidth={2}
                      strokeDasharray="5 5"
                      dot={false}
                      connectNulls
                      shape={lineSweep()}
                    />
                  </>
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Activity */}
        <Card padding="none" className="lg:col-span-3 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(
                [
                  { value: 'past', label: `History (${pastFlows.length})` },
                  { value: 'upcoming', label: 'Upcoming' },
                ] as const
              ).map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setTab(t.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    tab === t.value
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setEntryModal({ open: true, entry: null })} className={primaryBtn}>
              <Plus className="w-3.5 h-3.5" />
              <span>Log entry</span>
            </button>
          </div>
          {shownFlows.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {tab === 'past'
                ? 'Nothing yet. Add a schedule (like a salary) or log an entry.'
                : 'Nothing scheduled ahead.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[32rem] overflow-y-auto">
              {shownFlows.map((f) => (
                <FlowRow
                  key={f.key}
                  flow={f}
                  formatAmount={formatAmount}
                  formatDate={formatDate}
                  onEditDate={() => setEditingDate(f)}
                  onEditEntry={() => {
                    const entry = f.entryId ? entryById.get(f.entryId) : undefined;
                    if (entry) setEntryModal({ open: true, entry });
                  }}
                  onDeleteEntry={() => {
                    const entry = f.entryId ? entryById.get(f.entryId) : undefined;
                    if (entry) void handleDeleteEntry(entry);
                  }}
                />
              ))}
            </ul>
          )}
          {tab === 'upcoming' && flows.filter((f) => f.upcoming).length > UPCOMING_LIMIT && (
            <p className="px-4 py-2 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
              Showing the next {UPCOMING_LIMIT}.
            </p>
          )}
        </Card>

        <div className="lg:col-span-2 space-y-6">
          {/* Schedules */}
          <Card padding="none">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Scheduled</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Past dates count automatically</p>
              </div>
              <button type="button" onClick={() => setScheduleDrawer({ open: true, schedule: null })} className={secondaryBtn}>
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
            {schedules.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {source.kind === 'job'
                  ? 'Add your salary to have paydays fill in automatically.'
                  : isInvestment
                    ? 'Add a regular top-up, if you have one.'
                    : 'Add regular income or costs (like a subscription).'}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {schedules.map((s) => {
                  const next = nextOfSchedule(s);
                  return (
                    <li key={s.id} className="px-4 py-2.5 flex items-center gap-3 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{s.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {FLOW_LABELS[s.type]}
                          {s.type === 'cost' && s.category ? ` · ${CATEGORY_LABELS[s.category]}` : ''} ·{' '}
                          {describeRecurrence(s.recurrence)}
                          {next ? ` · next ${formatDate(next)}` : ' · ended'}
                        </div>
                      </div>
                      <span className={`font-mono-num tabular-nums font-semibold whitespace-nowrap ${flowToneClass(s.type)}`}>
                        {flowSignChar(s.type)}
                        {formatAmount(s.amount)}
                      </span>
                      <button
                        type="button"
                        aria-label="Edit schedule"
                        onClick={() => setScheduleDrawer({ open: true, schedule: s })}
                        className={iconBtn}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" aria-label="Delete schedule" onClick={() => void handleDeleteSchedule(s)} className={iconBtn}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Investment value updates */}
          {isInvestment && (
            <Card padding="none">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Value Updates</h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">What it was worth when you checked</p>
                </div>
                <button type="button" onClick={() => setValuationModal({ open: true, valuation: null })} className={secondaryBtn}>
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Update value</span>
                </button>
              </div>
              {valuations.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Check your bank, broker or app and record the value here to track growth.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {[...valuations].reverse().map((v, i, arr) => {
                    const prev = arr[i + 1];
                    const change = prev ? v.value - prev.value : null;
                    return (
                      <li key={v.id} className="px-4 py-2.5 flex items-center gap-3 text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{formatDate(v.date)}</div>
                          {(v.note || change !== null) && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {change !== null && `${formatAmount(change, { showSign: change !== 0 })} since previous`}
                              {change !== null && v.note ? ' · ' : ''}
                              {v.note}
                            </div>
                          )}
                        </div>
                        <span className="font-mono-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatAmount(v.value)}
                        </span>
                        <button
                          type="button"
                          aria-label="Edit value update"
                          onClick={() => setValuationModal({ open: true, valuation: v })}
                          className={iconBtn}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Delete value update"
                          onClick={() => void handleDeleteValuation(v)}
                          className={iconBtn}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          )}

          {/* Linked expenses */}
          <Card padding="none">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Linked Expenses</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                What you've paid on these counts as a cost here. Projections already get their dues from
                Expenses, so nothing is counted twice.
              </p>
            </div>
            {linkedExpenses.length > 0 && (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {linkedExpenses.map((e) => (
                  <li key={e.id} className="px-4 py-2.5 flex items-center gap-3 text-xs">
                    <IconTile icon={e.icon} color={e.color} size="sm" />
                    <div className="min-w-0 flex-1">
                      <Link to={`/expenses/${e.id}`} className="font-medium text-slate-900 dark:text-slate-100 hover:underline truncate block">
                        {e.name}
                      </Link>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Paid {formatAmount(e.paidSoFar)}
                        {e.remaining > 0 && ` · ${formatAmount(e.remaining)} still to pay`}
                      </div>
                    </div>
                    <Link to={`/expenses/${e.id}`} aria-label="Open expense" className={iconBtn}>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      aria-label="Unlink expense"
                      onClick={() => void handleUnlinkExpense(e.id, e.name)}
                      className={iconBtn}
                    >
                      <Unlink className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="px-4 py-3 flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <IconSelect
                  size="sm"
                  value={linkPick}
                  onChange={setLinkPick}
                  aria-label="Expense to link"
                  disabled={linkable.length === 0}
                  placeholder={linkable.length ? 'Link an expense…' : 'No unlinked expenses'}
                  options={linkable.map((e) => ({
                    value: e.expense.id,
                    label: e.expense.name,
                    icon: e.expense.icon,
                    color: e.expense.color,
                  }))}
                />
              </div>
              <button type="button" disabled={!linkPick} onClick={() => void handleLinkExpense()} className={`${secondaryBtn} disabled:opacity-50`}>
                <Link2 className="w-3.5 h-3.5" />
                <span>Link</span>
              </button>
            </div>
          </Card>
        </div>
      </div>

      {source.notes && (
        <Card>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">Notes</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{source.notes}</p>
        </Card>
      )}

      <IncomeSourceFormModal open={editSourceOpen} source={source} onClose={() => setEditSourceOpen(false)} onSaved={() => void load()} />
      <IncomeScheduleDrawer
        open={scheduleDrawer.open}
        source={source}
        schedule={scheduleDrawer.schedule}
        onClose={() => setScheduleDrawer({ open: false, schedule: null })}
        onSaved={() => void load()}
      />
      <IncomeEntryModal
        open={entryModal.open}
        source={source}
        entry={entryModal.entry}
        initialType={entryModal.type}
        onClose={() => setEntryModal({ open: false, entry: null })}
        onSaved={() => void load()}
      />
      <ValuationModal
        open={valuationModal.open}
        source={source}
        valuation={valuationModal.valuation}
        estimate={summary.currentValue}
        onClose={() => setValuationModal({ open: false, valuation: null })}
        onSaved={() => void load()}
      />
      <IncomeDateModal flow={editingDate} onClose={() => setEditingDate(null)} onSaved={() => void load()} />
    </div>
  );
};

const FlowRow: React.FC<{
  flow: IncomeFlow;
  formatAmount: (c: number, o?: { showSign?: boolean }) => string;
  formatDate: (d: string | null | undefined) => string;
  onEditDate: () => void;
  onEditEntry: () => void;
  onDeleteEntry: () => void;
}> = ({ flow: f, formatAmount, formatDate, onEditDate, onEditEntry, onDeleteEntry }) => {
  const muted = f.skipped;
  const originLabel = f.origin === 'schedule' ? 'Scheduled' : f.origin === 'entry' ? 'Logged' : 'Expense';
  return (
    <li className="px-3 sm:px-4 py-2.5 flex items-center gap-2 sm:gap-3 text-xs">
      <span className={`w-14 sm:w-20 shrink-0 font-mono-num tabular-nums ${muted ? 'text-slate-400 line-through' : 'text-slate-600 dark:text-slate-400'}`}>
        {formatShortDate(f.date)}
        <span className="block text-[10px] text-slate-500 dark:text-slate-400">{f.date.slice(0, 4)}</span>
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={`font-medium break-words min-w-0 ${muted ? 'text-slate-400 line-through' : 'text-slate-900 dark:text-slate-100'}`}>
            {f.name}
          </span>
          <Tag>{originLabel}</Tag>
          {f.category && <Tag>{CATEGORY_LABELS[f.category]}</Tag>}
          {f.type !== 'income' && f.type !== 'cost' && <Tag>{FLOW_LABELS[f.type]}</Tag>}
          {f.skipped && (
            <StatusText tone="rose" icon={SkipForward}>
              Missed
            </StatusText>
          )}
          {f.edited && !f.skipped && (
            <StatusText tone="amber" icon={Edit3}>
              Edited
            </StatusText>
          )}
        </div>
        {(f.note || (f.edited && f.originalDate && f.originalDate !== f.date)) && (
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate" title={f.note}>
            {f.edited && f.originalDate && f.originalDate !== f.date ? `Scheduled ${formatDate(f.originalDate)}` : ''}
            {f.edited && f.originalDate && f.originalDate !== f.date && f.note ? ' · ' : ''}
            {f.note}
          </div>
        )}
      </div>
      <span
        className={`font-mono-num tabular-nums font-semibold whitespace-nowrap ${
          muted ? 'text-slate-400 line-through' : f.upcoming ? 'text-slate-500 dark:text-slate-400' : flowToneClass(f.type)
        }`}
      >
        {flowSignChar(f.type)}
        {formatAmount(f.amount)}
      </span>
      <span className="w-12 sm:w-14 shrink-0 flex justify-end gap-0.5">
        {f.origin === 'schedule' && (
          <button type="button" aria-label="Edit this date" title="Edit this date" onClick={onEditDate} className={iconBtn}>
            <CalendarCog className="w-3.5 h-3.5" />
          </button>
        )}
        {f.origin === 'entry' && (
          <>
            <button type="button" aria-label="Edit entry" onClick={onEditEntry} className={iconBtn}>
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button type="button" aria-label="Delete entry" onClick={onDeleteEntry} className={iconBtn}>
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </>
        )}
        {f.origin === 'expense' && f.expenseId && (
          <Link to={`/expenses/${f.expenseId}`} aria-label="Open expense" title="Open expense" className={iconBtn}>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        )}
      </span>
    </li>
  );
};

const Tag: React.FC<{ tone?: 'slate' | 'rose' | 'amber'; children: React.ReactNode }> = ({ tone = 'slate', children }) => (
  <span
    className={`inline-flex items-center px-1.5 rounded text-[10px] font-medium leading-4 ${
      tone === 'rose'
        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
        : tone === 'amber'
          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
    }`}
  >
    {children}
  </span>
);
