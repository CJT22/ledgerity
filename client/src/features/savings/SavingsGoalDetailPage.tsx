import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Edit3,
  ExternalLink,
  PartyPopper,
  PiggyBank,
  Plus,
  RotateCcw,
  ShoppingBag,
  SkipForward,
  Trash2,
  Trophy,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../api';
import { areaWithMarkers, ChartMarkerSettings, lineSweep, MarkerLine, renderChartLegend, accentHex, accentStripe, Card, EmptyState, IconTile, InlineIcon, StatCard, StatusText, CHART_CURVE, isNotFoundError, LoadError } from '../../components';
import { useApp } from '../../context/AppContext';
import { diffDaysISO, formatShortDate, todayISODate } from '@shared/domain';
import {
  SavingsEntry,
  SavingsEntryType,
  SavingsFlow,
  SavingsGoalDetailPayload,
  SavingsGoalSummary,
  SavingsSchedule,
} from '@shared/types';
import { describeRecurrence, primaryBtn, secondaryBtn } from '../income/incomeLabels';
import { GoalBadge, GoalRing } from './GoalVisuals';
import { MilestoneBar } from './SavingsListPage';
import { SavingsDateModal } from './SavingsDateModal';
import { SavingsEntryModal } from './SavingsEntryModal';
import { SavingsGoalFormModal } from './SavingsGoalFormModal';
import { SavingsPurchaseModal } from './SavingsPurchaseModal';
import { SavingsScheduleDrawer } from './SavingsScheduleDrawer';
import { ENTRY_LABELS, entrySignChar, entryToneClass, isBoughtOutcome, OUTCOME_LABELS, pct } from './savingsLabels';

const UPCOMING_LIMIT = 60;
const iconBtn =
  'p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:text-slate-100 dark:hover:bg-slate-800';
const goldBtn =
  'inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50';

export const SavingsGoalDetailPage: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const app = useApp();
  const { formatAmount, formatCompact, formatDate, resolvedTheme, toast, toastDeleted, confirm, dataVersion } = app;

  const [data, setData] = useState<SavingsGoalDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [tab, setTab] = useState<'past' | 'upcoming'>('past');
  const [editOpen, setEditOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [scheduleDrawer, setScheduleDrawer] = useState<{ open: boolean; schedule: SavingsSchedule | null }>({
    open: false,
    schedule: null,
  });
  const [entryModal, setEntryModal] = useState<{ open: boolean; entry: SavingsEntry | null; type?: SavingsEntryType }>({
    open: false,
    entry: null,
  });
  const [editingDate, setEditingDate] = useState<SavingsFlow | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api.getSavingsGoal(id));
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

  const chartData = useMemo(() => {
    if (!data) return [];
    return data.summary.series.map((p) => ({
      date: p.date,
      Saved: !p.projected ? p.saved / 100 : null,
      // Today belongs to both lines so they connect
      Expected: p.projected || p.date === today ? p.saved / 100 : null,
    }));
  }, [data, today]);

  if (loading && !data) {
    return <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />;
  }
  if (loadError && !isNotFoundError(loadError)) {
    return <LoadError what="this savings goal" error={loadError} onRetry={load} />;
  }
  if (notFound || !data) {
    return (
      <EmptyState
        icon={<PiggyBank className="w-5 h-5" />}
        title="Savings goal not found"
        description="It may have been deleted."
        actionLabel="Back to Savings"
        onAction={() => navigate('/savings')}
      />
    );
  }

  const { goal, schedules, entries, flows, summary } = data;
  const isTarget = goal.kind === 'target';
  const finished = summary.status === 'completed';
  const canBuy = Boolean(goal.expenseId) && !finished && summary.linkedParts.some((p) => p.isPlanned);
  const pastFlows = flows.filter((f) => !f.upcoming).reverse();
  const upcomingFlows = flows.filter((f) => f.upcoming).slice(0, UPCOMING_LIMIT);
  const shownFlows = tab === 'past' ? pastFlows : upcomingFlows;
  const entryById = new Map(entries.map((e) => [e.id, e]));
  const color = accentHex(goal.color);

  // Date lines ride on the Saved area, so they fade in as it reaches them, like the other charts
  const markerLines: MarkerLine[] = [];
  if (goal.targetDate && !finished) {
    markerLines.push({ date: goal.targetDate, label: 'Target date', color: axisTickColor, dash: '2 4', fontSize: 10 });
  }
  if (finished && goal.completedAt) {
    // The chart ends where the goal finished: mark it with how it ended
    markerLines.push({
      date: goal.completedAt,
      label: goal.kind === 'open' ? 'Closed' : OUTCOME_LABELS[goal.outcome ?? 'closed'],
      color: goal.outcome === 'reached' ? '#f59e0b' : axisTickColor,
      dash: '2 4',
      fontSize: 10,
    });
  } else {
    markerLines.push({ date: today, label: 'Today', color: axisTickColor, dash: '2 4', fontSize: 10 });
  }
  const markers: ChartMarkerSettings = { settledDates, lines: markerLines };

  // ---- Actions ------------------------------------------------------------

  const handleClose = async () => {
    const reached = summary.status === 'reached';
    const ok = await confirm({
      title: reached ? `Complete "${goal.name}"?` : `Close "${goal.name}"?`,
      message: reached
        ? 'It moves to Finished as a reached goal. Automatic deposits stop after today. What it holds stays recorded.'
        : isTarget
          ? `It hasn't reached its target (${pct(summary.progress)}). It moves to Finished as closed, and automatic deposits stop after today. You can reopen it later.`
          : 'Automatic deposits stop after today and it moves to Finished. You can reopen it later.',
      confirmLabel: reached ? 'Complete goal' : 'Close goal',
    });
    if (!ok) return;
    await api.closeSavingsGoal(goal.id, today);
    toast(reached ? 'Goal reached. Well done!' : 'Goal closed');
    void load();
  };

  const handleReopen = async () => {
    await api.reopenSavingsGoal(goal.id);
    toast('Goal reopened');
    void load();
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: `Delete "${goal.name}"?`,
      message:
        'This deletes its automatic deposits and entries. Expense payments made from it are kept, but count as paid in cash. You can undo this for a few minutes.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    toastDeleted('Savings goal deleted', await api.deleteSavingsGoal(goal.id));
    navigate('/savings');
  };

  const handleMoveLeftover = async () => {
    await api.createSavingsEntry({
      goalId: goal.id,
      type: 'withdrawal',
      date: today,
      amount: summary.balance,
      name: 'Leftover moved back to cash',
    });
    toast('Leftover moved back to cash');
    void load();
  };

  const handleDeleteSchedule = async (s: SavingsSchedule) => {
    const ok = await confirm({
      title: `Delete "${s.name}"?`,
      message: 'All of its dates, past and upcoming, stop counting here and in projections. You can undo this for a few minutes.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    toastDeleted('Automatic deposit deleted', await api.deleteSavingsSchedule(s.id));
    void load();
  };

  const handleDeleteEntry = async (entry: SavingsEntry) => {
    toastDeleted('Entry deleted', await api.deleteSavingsEntry(entry.id));
    void load();
  };

  const nextOfSchedule = (s: SavingsSchedule) => flows.find((f) => f.scheduleId === s.id && f.upcoming && !f.skipped)?.date ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs text-slate-500 dark:text-slate-400 mb-1 break-words [overflow-wrap:anywhere]">
            <Link to="/savings" className="hover:underline">
              Savings
            </Link>{' '}
            / <span>{goal.name}</span>
          </div>
          <div className="flex items-center gap-3">
            <IconTile icon={goal.icon} color={goal.color} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 break-words [overflow-wrap:anywhere]">{goal.name}</h1>
                <GoalBadge summary={summary} />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words [overflow-wrap:anywhere]">
                {isTarget ? 'Saving up to an amount' : 'Ongoing savings'}
                {summary.expense && (
                  <>
                    {' · for '}
                    <Link to={`/expenses/${summary.expense.id}`} className="hover:underline">
                      <InlineIcon icon={summary.expense.icon} color={summary.expense.color} /> {summary.expense.name}
                    </Link>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setEditOpen(true)} className={secondaryBtn}>
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
          {finished ? (
            <button type="button" onClick={() => void handleReopen()} className={secondaryBtn}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reopen</span>
            </button>
          ) : (
            summary.status !== 'reached' && (
              <button type="button" onClick={() => void handleClose()} className={secondaryBtn}>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Close goal</span>
              </button>
            )
          )}
          <button
            type="button"
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-300 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* Hero */}
      {finished ? (
        <FinishedHero summary={summary} app={app} onMoveLeftover={() => void handleMoveLeftover()} />
      ) : summary.status === 'reached' ? (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-gradient-to-br from-amber-50 via-white to-amber-100/60 dark:from-amber-950/50 dark:via-slate-900 dark:to-amber-950/30 p-6">
          <div className="flex flex-wrap items-center gap-5">
            <GoalRing summary={summary} size={104} stroke={9} />
            <div className="flex-1 min-w-[14rem]">
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 text-xs font-semibold uppercase tracking-wide">
                <PartyPopper className="w-4 h-4" />
                Target reached
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
                You saved <span className="font-mono-num tabular-nums">{formatAmount(summary.balance)}</span>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {summary.reachedDate ? `Reached on ${formatDate(summary.reachedDate)}. ` : ''}
                {goal.expenseId
                  ? 'Mark it as bought when you get it. Automatic deposits have stopped.'
                  : 'Complete it to file it under Finished, or keep it running. Automatic deposits have stopped.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canBuy ? (
                <button type="button" onClick={() => setPurchaseOpen(true)} className={goldBtn}>
                  <ShoppingBag className="w-4 h-4" />
                  Mark as bought
                </button>
              ) : (
                <button type="button" onClick={() => void handleClose()} className={goldBtn}>
                  <Trophy className="w-4 h-4" />
                  Complete goal
                </button>
              )}
              <EntryButtons onOpen={(type) => setEntryModal({ open: true, entry: null, type })} />
            </div>
          </div>
        </div>
      ) : isTarget ? (
        <Card>
          <div className="flex flex-wrap items-center gap-6">
            <GoalRing summary={summary} size={112} stroke={10} />
            <div className="flex-1 min-w-[14rem] space-y-3">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Saved</div>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-3xl font-bold font-mono-num tabular-nums text-slate-900 dark:text-slate-100">
                    {formatAmount(summary.balance)}
                  </span>
                  <span className="text-sm text-slate-500 dark:text-slate-400">of {formatAmount(summary.target ?? 0)}</span>
                </div>
              </div>
              <MilestoneBar s={summary} />
              <TargetForecast summary={summary} app={app} />
            </div>
            <div className="flex flex-wrap gap-2">
              <EntryButtons onOpen={(type) => setEntryModal({ open: true, entry: null, type })} />
              {canBuy && (
                <button type="button" onClick={() => setPurchaseOpen(true)} className={secondaryBtn}>
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Bought it early</span>
                </button>
              )}
            </div>
          </div>
          <Milestones summary={summary} app={app} />
        </Card>
      ) : (
        <Card>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Balance</div>
              <div className="text-3xl font-bold font-mono-num tabular-nums text-slate-900 dark:text-slate-100">
                {formatAmount(summary.balance)}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {summary.thisMonth !== 0
                  ? `${formatAmount(summary.thisMonth, { showSign: true })} this month`
                  : 'No change this month yet'}
                {summary.nextDepositDate &&
                  ` · next ${formatAmount(summary.nextDepositAmount)} on ${formatDate(summary.nextDepositDate)}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <EntryButtons onOpen={(type) => setEntryModal({ open: true, entry: null, type })} />
            </div>
          </div>
        </Card>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {isTarget && !finished ? (
          <>
            <StatCard label="Still to Save" value={formatAmount(summary.remaining ?? 0)} tone={summary.remaining ? 'planned' : 'positive'} />
            <StatCard
              label="Set Aside Automatically"
              value={`${formatAmount(summary.scheduledPerMonth)}/mo`}
              subtext={summary.scheduleCount ? `${summary.scheduleCount} automatic deposit${summary.scheduleCount === 1 ? '' : 's'}` : 'None yet'}
            />
            <StatCard
              label={goal.targetDate ? 'Needed per Month' : 'Target Date'}
              value={goal.targetDate ? (summary.neededPerMonth !== null ? `${formatAmount(summary.neededPerMonth)}/mo` : '—') : 'Not set'}
              subtext={goal.targetDate ? `To reach it by ${formatDate(goal.targetDate)}` : 'Add one to see if you are on track'}
              tone={summary.targetDateStatus === 'behind' || summary.targetDateStatus === 'missed' ? 'warning' : 'default'}
              valueFont={goal.targetDate ? 'mono' : 'sans'}
            />
            <StatCard
              label="Used So Far"
              value={formatAmount(summary.withdrawnSoFar + summary.spentSoFar)}
              subtext="Taken back to cash or spent"
            />
          </>
        ) : (
          <>
            <StatCard label="Added So Far" value={formatAmount(summary.depositedSoFar)} tone="positive" />
            {finished ? (
              <StatCard
                label="Time Saving"
                value={savingTime(flows[0]?.date, goal.completedAt)}
                subtext={flows[0] ? `${formatDate(flows[0].date)} to ${formatDate(goal.completedAt)}` : 'No deposits'}
                valueFont="sans"
              />
            ) : (
              <StatCard
                label="Average per Month"
                value={formatAmount(summary.averagePerMonth)}
                subtext="Growth over the last 12 months"
              />
            )}
            <StatCard
              label="Back to Cash"
              value={formatAmount(summary.withdrawnSoFar)}
              subtext="Counts as money back in projections"
            />
            <StatCard label="Spent from Savings" value={formatAmount(summary.spentSoFar)} subtext="Paid straight from this goal" />
          </>
        )}
      </div>

      {/* Chart */}
      {chartData.length > 1 && (
        <Card>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
            {isTarget ? 'Progress to Target' : 'Balance Over Time'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            {isTarget
              ? finished
                ? `What it held up to ${goal.outcome === 'reached' || isBoughtOutcome(goal.outcome) ? 'the finish' : 'closing'} on ${formatDate(goal.completedAt)}. Payments made that day and anything after are in History.`
                : 'Solid = saved so far. Dashed = expected from automatic deposits, up to when the target is reached.'
              : finished
                ? `What it held up to closing on ${formatDate(goal.completedAt)}. Anything moved or spent that day or after is in History.`
                : 'Solid = balance so far. Dashed = expected from automatic deposits.'}
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 20, right: 44, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="savedFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={color} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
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
                  domain={[0, (max: number) => Math.max(max, (summary.target ?? 0) / 100) * 1.05]}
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
                {!finished && <Legend content={renderChartLegend} wrapperStyle={{ fontSize: '11px' }} />}
                {isTarget && summary.target ? (
                  <ReferenceLine
                    y={summary.target / 100}
                    stroke="#f59e0b"
                    strokeDasharray="6 3"
                    label={{ value: `Target ${formatCompact(summary.target)}`, fontSize: 10, fill: '#f59e0b', position: 'insideTopLeft' }}
                  />
                ) : null}
                <Area
                  type={CHART_CURVE}
                  dataKey="Saved"
                  stroke={color}
                  strokeWidth={2.5}
                  fill="url(#savedFill)"
                  connectNulls
                  shape={areaWithMarkers(markers)}
                />
                {!finished && (
                  // Uncovered by the same sweep as Saved, so it carries on from where Saved ends
                  <Line type={CHART_CURVE} dataKey="Expected" stroke={color} strokeWidth={2} strokeDasharray="5 5" dot={false} connectNulls shape={lineSweep()} />
                )}
              </ComposedChart>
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
          </div>
          {shownFlows.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {tab === 'past'
                ? 'Nothing yet. Add money, or set up an automatic deposit.'
                : isTarget && summary.status !== 'active'
                  ? 'Nothing ahead: automatic deposits stop once the target is reached.'
                  : 'Nothing scheduled ahead.'}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[32rem] overflow-y-auto">
              {shownFlows.map((f) => {
                const entry = f.entryId ? entryById.get(f.entryId) : undefined;
                return (
                  <li key={f.key} className="px-4 py-2.5 flex items-center gap-3 text-xs">
                    <span className="w-20 shrink-0 font-mono-num tabular-nums text-slate-500 dark:text-slate-400">{formatShortDate(f.date)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`font-medium truncate ${f.skipped ? 'text-slate-400 line-through' : 'text-slate-900 dark:text-slate-100'}`}>
                          {f.name}
                        </span>
                        {f.origin === 'schedule' && <Chip>Automatic</Chip>}
                        {f.type !== 'deposit' && <Chip>{ENTRY_LABELS[f.type]}</Chip>}
                        {f.skipped && (
                          <StatusText tone="slate" icon={SkipForward}>
                            Skipped
                          </StatusText>
                        )}
                        {f.edited && !f.skipped && (
                          <StatusText tone="slate" icon={Edit3}>
                            Edited
                          </StatusText>
                        )}
                        {f.capped && (
                          <StatusText tone="amber" icon={Trophy}>
                            Cut short: target reached
                          </StatusText>
                        )}
                      </div>
                      {f.note && <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{f.note}</div>}
                    </div>
                    <span className={`font-mono-num tabular-nums font-semibold whitespace-nowrap ${f.skipped ? 'text-slate-400 line-through' : entryToneClass(f.type)}`}>
                      {entrySignChar(f.type)}
                      {formatAmount(f.amount)}
                    </span>
                    <span className="w-24 text-right font-mono-num tabular-nums text-slate-500 dark:text-slate-400 hidden sm:block">
                      {formatAmount(f.balanceAfter)}
                    </span>
                    <span className="w-16 flex justify-end gap-0.5">
                      {f.origin === 'schedule' && (
                        <button type="button" aria-label="Edit this date" onClick={() => setEditingDate(f)} className={iconBtn}>
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {entry && (
                        <>
                          <button type="button" aria-label="Edit entry" onClick={() => setEntryModal({ open: true, entry })} className={iconBtn}>
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" aria-label="Delete entry" onClick={() => void handleDeleteEntry(entry)} className={iconBtn}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {f.origin === 'payment' && f.expenseId && (
                        <Link to={`/expenses/${f.expenseId}`} aria-label="Open expense" className={iconBtn}>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {tab === 'upcoming' && flows.filter((f) => f.upcoming).length > UPCOMING_LIMIT && (
            <p className="px-4 py-2 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
              Showing the next {UPCOMING_LIMIT}.
            </p>
          )}
        </Card>

        <div className="lg:col-span-2 space-y-6">
          {/* Automatic deposits */}
          <Card padding="none">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Automatic Deposits</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isTarget ? 'Past dates count automatically; they stop at the target' : 'Past dates count automatically'}
                </p>
              </div>
              {!finished && (
                <button type="button" onClick={() => setScheduleDrawer({ open: true, schedule: null })} className={secondaryBtn}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              )}
            </div>
            {schedules.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Set aside a fixed amount every payday or month, and it fills in on its own.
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
                          {describeRecurrence(s.recurrence)}
                          {next ? ` · next ${formatDate(next)}` : finished || summary.status === 'reached' ? ' · stopped' : ' · ended'}
                        </div>
                      </div>
                      <span className="font-mono-num tabular-nums font-semibold whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                        +{formatAmount(s.amount)}
                      </span>
                      <button type="button" aria-label="Edit automatic deposit" onClick={() => setScheduleDrawer({ open: true, schedule: s })} className={iconBtn}>
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" aria-label="Delete automatic deposit" onClick={() => void handleDeleteSchedule(s)} className={iconBtn}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Linked expense */}
          {summary.expense && (
            <Card padding="none">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
                <IconTile icon={summary.expense.icon} color={summary.expense.color} size="sm" />
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">Saving for {summary.expense.name}</h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {goal.targetSource === 'parts' && !finished ? 'The target follows these prices' : 'Linked parts'}
                  </p>
                </div>
                <Link to={`/expenses/${summary.expense.id}`} aria-label="Open expense" className={iconBtn}>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
              {summary.linkedParts.length === 0 ? (
                <p className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">No parts linked.</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {summary.linkedParts.map((p) => (
                    <li key={p.id} className="px-4 py-2 flex items-center gap-3 text-xs">
                      <span className="flex-1 min-w-0 truncate text-slate-900 dark:text-slate-100" title={p.name}>
                        {p.name}
                      </span>
                      <span className={`shrink-0 whitespace-nowrap text-[11px] ${p.isPlanned ? 'text-violet-600 dark:text-violet-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {p.isPlanned ? 'Planned' : 'Bought'}
                      </span>
                      <span className="shrink-0 whitespace-nowrap font-mono-num tabular-nums text-slate-700 dark:text-slate-300">
                        {formatAmount(p.price)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {goal.notes && (
            <Card>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">Notes</h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{goal.notes}</p>
            </Card>
          )}
        </div>
      </div>

      <SavingsGoalFormModal open={editOpen} goal={goal} onClose={() => setEditOpen(false)} onSaved={() => void load()} />
      <SavingsScheduleDrawer
        open={scheduleDrawer.open}
        goal={goal}
        schedule={scheduleDrawer.schedule}
        onClose={() => setScheduleDrawer({ open: false, schedule: null })}
        onSaved={() => void load()}
      />
      <SavingsEntryModal
        open={entryModal.open}
        goalId={goal.id}
        entry={entryModal.entry}
        type={entryModal.type}
        balance={summary.balance}
        onClose={() => setEntryModal({ open: false, entry: null })}
        onSaved={() => void load()}
      />
      <SavingsDateModal flow={editingDate} onClose={() => setEditingDate(null)} onSaved={() => void load()} />
      {goal.expenseId && (
        <SavingsPurchaseModal open={purchaseOpen} data={data} onClose={() => setPurchaseOpen(false)} onDone={() => void load()} />
      )}
    </div>
  );
};

type App = ReturnType<typeof useApp>;

/** "7 months", "1 year 2 months", "12 days". */
function savingTime(from: string | undefined, to: string | null | undefined): string {
  if (!from || !to) return '—';
  const days = Math.max(0, diffDaysISO(to, from));
  if (days < 45) return `${days} day${days === 1 ? '' : 's'}`;
  const months = Math.round(days / 30.44);
  const y = Math.floor(months / 12);
  const m = months % 12;
  const part = (n: number, unit: string) => (n ? `${n} ${unit}${n === 1 ? '' : 's'}` : '');
  return [part(y, 'year'), part(m, 'month')].filter(Boolean).join(' ');
}

const Chip: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="inline-flex items-center px-1.5 rounded text-[10px] font-medium leading-4 bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
    {children}
  </span>
);

const EntryButtons: React.FC<{ onOpen: (type: SavingsEntryType) => void }> = ({ onOpen }) => (
  <>
    <button type="button" onClick={() => onOpen('deposit')} className={primaryBtn}>
      <ArrowDownToLine className="w-3.5 h-3.5" />
      <span>Add money</span>
    </button>
    <button type="button" onClick={() => onOpen('withdrawal')} className={secondaryBtn}>
      <ArrowUpFromLine className="w-3.5 h-3.5" />
      <span>Use savings</span>
    </button>
  </>
);

const TargetForecast: React.FC<{ summary: SavingsGoalSummary; app: App }> = ({ summary, app }) => {
  const { formatAmount, formatDate } = app;
  const { goal } = summary;
  if (summary.targetDateStatus === 'missed') {
    return (
      <p className="text-xs text-rose-600 dark:text-rose-400">
        The target date ({formatDate(goal.targetDate)}) has passed with {formatAmount(summary.remaining ?? 0)} still to save.
        Pick a new date in Edit.
      </p>
    );
  }
  if (summary.targetDateStatus === 'behind') {
    return (
      <p className="text-xs text-amber-700 dark:text-amber-300">
        Behind for {formatDate(goal.targetDate)}
        {summary.projectedReachDate ? ` (at this pace: ${formatDate(summary.projectedReachDate)})` : ''}. Save about{' '}
        <strong className="font-mono-num">{formatAmount(summary.neededPerMonth ?? 0)}</strong> a month to make it.
      </p>
    );
  }
  if (summary.projectedReachDate) {
    return (
      <p className={`text-xs ${summary.targetDateStatus === 'on_track' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'}`}>
        {summary.targetDateStatus === 'on_track' ? `On track for ${formatDate(goal.targetDate)}. ` : ''}At this pace you'll reach it on{' '}
        <strong>{formatDate(summary.projectedReachDate)}</strong>.
      </p>
    );
  }
  return (
    <p className="text-xs text-slate-500 dark:text-slate-400">
      Add an automatic deposit to see when you'll get there
      {summary.neededPerMonth ? `; ${formatAmount(summary.neededPerMonth)} a month makes the target date` : ''}.
    </p>
  );
};

const Milestones: React.FC<{ summary: SavingsGoalSummary; app: App }> = ({ summary, app }) => (
  <ol className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2" aria-label="Milestones">
    {summary.milestones.map((m) => {
      const done = m.date !== null && !m.projected;
      return (
        <li
          key={m.percent}
          className={`rounded-lg border px-3 py-2 text-xs ${
            done
              ? m.percent === 100
                ? 'border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40'
                : 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30'
              : 'border-dashed border-slate-200 dark:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className={`font-semibold ${done ? 'text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'}`}>
              {m.percent}%
            </span>
            {done && (m.percent === 100 ? <Trophy className="w-3.5 h-3.5 text-amber-500" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />)}
          </div>
          <div className="font-mono-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400">{app.formatAmount(m.amount)}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {m.date ? `${m.projected ? 'Expected ' : ''}${app.formatDate(m.date)}` : 'Not scheduled yet'}
          </div>
        </li>
      );
    })}
  </ol>
);

const FinishedHero: React.FC<{ summary: SavingsGoalSummary; app: App; onMoveLeftover: () => void }> = ({ summary, app, onMoveLeftover }) => {
  const { formatAmount, formatDate } = app;
  const { goal } = summary;
  const reached = goal.outcome === 'reached';
  const leftover = summary.balance > 0 && (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
      <span>
        <strong className="font-mono-num">{formatAmount(summary.balance)}</strong> left over in this goal.
      </span>
      <button type="button" onClick={onMoveLeftover} className={secondaryBtn}>
        <ArrowUpFromLine className="w-3.5 h-3.5" />
        Move back to cash
      </button>
    </div>
  );

  if (reached) {
    return (
      <div className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-gradient-to-br from-amber-50 via-white to-amber-100/60 dark:from-amber-950/50 dark:via-slate-900 dark:to-amber-950/30 p-6 space-y-3">
        <div className="flex flex-wrap items-center gap-5">
          <span className="w-20 h-20 rounded-2xl bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center shrink-0">
            <Trophy className="w-10 h-10 text-amber-500" />
          </span>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">Goal reached</div>
            <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
              Saved <span className="font-mono-num tabular-nums">{formatAmount(summary.saved)}</span> in full
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              {summary.reachedDate && summary.reachedDate !== goal.completedAt
                ? `Reached ${formatDate(summary.reachedDate)}, finished ${formatDate(goal.completedAt)}.`
                : `Finished ${formatDate(goal.completedAt)}.`}
            </p>
          </div>
        </div>
        {leftover}
      </div>
    );
  }

  // Bought before the finish: recognised in the goal's own colour, a step below the gold of a reached goal
  if (goal.kind === 'target' && isBoughtOutcome(goal.outcome)) {
    const how =
      goal.outcome === 'financed'
        ? `Bought on installment on ${formatDate(goal.completedAt)}. Your savings went to the down payment.`
        : `Bought on ${formatDate(goal.completedAt)}. The rest was paid in cash.`;
    return (
      <Card className="space-y-3" style={accentStripe(goal.color)}>
        <div className="flex flex-wrap items-center gap-5">
          <GoalRing summary={summary} size={80} stroke={8} />
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
              <ShoppingBag className="w-3.5 h-3.5" style={{ color: accentHex(goal.color) }} />
              {OUTCOME_LABELS[goal.outcome ?? 'bought_early']}
            </div>
            <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
              Saved <span className="font-mono-num tabular-nums">{formatAmount(summary.saved)}</span> toward it
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              {pct(summary.progress)} of {formatAmount(summary.target ?? 0)}. {how}
            </p>
          </div>
        </div>
        {leftover}
      </Card>
    );
  }

  const text =
    goal.kind === 'open'
      ? `Closed on ${formatDate(goal.completedAt)} with ${formatAmount(summary.saved)} saved.`
      : `Closed on ${formatDate(goal.completedAt)} at ${pct(summary.progress)} of ${formatAmount(summary.target ?? 0)}.`;
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        {goal.kind === 'target' && <GoalRing summary={summary} size={80} stroke={8} />}
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {OUTCOME_LABELS[goal.outcome ?? 'closed']}
          </div>
          <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{text}</p>
        </div>
      </div>
      {leftover}
    </Card>
  );
};
