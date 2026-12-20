import { Check, ChevronDown, ChevronRight, PiggyBank, Plus, Trophy } from 'lucide-react';
import React, { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import { api } from '../../api';
import { accentHex, accentStripe, Card, markOnAccent, EmptyState, IconTile, InlineIcon, StatCard, CHART_CURVE, LoadError } from '../../components';
import { useApp, usePageData } from '../../context/AppContext';
import { SavingsGoalSummary } from '@shared/types';
import { primaryBtn } from '../income/incomeLabels';
import { GoalBadge, GoalRing } from './GoalVisuals';
import { SavingsGoalFormModal } from './SavingsGoalFormModal';
import { isBoughtOutcome, OUTCOME_LABELS, pct } from './savingsLabels';

type Fmt = ReturnType<typeof useApp>;

export const SavingsListPage: React.FC = () => {
  const app = useApp();
  const { formatAmount } = app;
  const navigate = useNavigate();
  const [summaries, setSummaries] = useState<SavingsGoalSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [showCompleted, setShowCompleted] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSummaries(await api.getSavingsGoals());
      setLoadError(null);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  usePageData(load);

  const groups = useMemo(() => {
    const running = summaries.filter((s) => s.status !== 'completed');
    return {
      // Reached ones first: they're waiting for you to buy or complete them
      targets: running
        .filter((s) => s.goal.kind === 'target')
        .sort((a, b) => Number(b.status === 'reached') - Number(a.status === 'reached') || (b.progress ?? 0) - (a.progress ?? 0)),
      ongoing: running.filter((s) => s.goal.kind === 'open'),
      // Reached first, then bought before the finish, then closed; newest first within each
      completed: summaries
        .filter((s) => s.status === 'completed')
        .sort(
          (a, b) =>
            finishedRank(a) - finishedRank(b) || (b.goal.completedAt ?? '').localeCompare(a.goal.completedAt ?? ''),
        ),
    };
  }, [summaries]);

  const totals = useMemo(() => {
    const running = summaries.filter((s) => s.status !== 'completed');
    return {
      saved: running.reduce((s, g) => s + g.balance, 0),
      thisMonth: running.reduce((s, g) => s + g.thisMonth, 0),
      perMonth: running.reduce((s, g) => s + g.scheduledPerMonth, 0),
      reached: summaries.filter((s) => s.status === 'reached' || s.goal.outcome === 'reached').length,
      bought: summaries.filter((s) => s.status === 'completed' && isBoughtOutcome(s.goal.outcome)).length,
      leftover: summaries.filter((s) => s.status === 'completed').reduce((s, g) => s + Math.max(0, g.balance), 0),
    };
  }, [summaries]);


  if (loadError && !loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Savings</h1>
        <LoadError what="your savings goals" error={loadError} onRetry={load} />
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Savings</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Money set aside for the things you want and the days you need it
          </p>
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className={`${primaryBtn} whitespace-nowrap`}>
          <Plus className="w-4 h-4" />
          <span>New savings goal</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Saved Now"
          value={formatAmount(totals.saved)}
          tone="positive"
          subtext={totals.leftover > 0 ? `Plus ${formatAmount(totals.leftover)} left in finished goals` : 'Across goals still running'}
        />
        <StatCard
          label="This Month"
          value={formatAmount(totals.thisMonth, { showSign: totals.thisMonth !== 0 })}
          tone={totals.thisMonth >= 0 ? 'default' : 'negative'}
          subtext="Added minus taken out"
        />
        <StatCard label="Set Aside Automatically" value={`${formatAmount(totals.perMonth)}/mo`} tone="planned" subtext="From automatic deposits" />
        <StatCard
          label="Goals Reached"
          value={String(totals.reached)}
          tone={totals.reached > 0 ? 'warning' : 'default'}
          subtext={
            totals.bought > 0
              ? `${totals.reached > 0 ? 'Saved in full · plus' : 'None in full yet ·'} ${totals.bought} bought before the finish`
              : totals.reached > 0
                ? 'Every one saved in full'
                : 'Your first one is coming'
          }
          valueFont="sans"
        />
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
          ))}
        </div>
      ) : summaries.length === 0 ? (
        <EmptyState
          icon={<PiggyBank className="w-5 h-5" />}
          title="No savings goals yet"
          description="Save up for something on your wishlist, or keep an ongoing fund like an emergency fund. Add money by hand or automatically every payday."
          actionLabel="New savings goal"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <>
          {groups.targets.length > 0 && (
            <section className="space-y-3">
              <SectionTitle title="Saving Toward" hint="Goals with a target amount" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {groups.targets.map((s) => (
                  <TargetCard key={s.goal.id} s={s} app={app} />
                ))}
              </div>
            </section>
          )}

          {groups.ongoing.length > 0 && (
            <section className="space-y-3">
              <SectionTitle title="Ongoing" hint="Funds with no end amount" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {groups.ongoing.map((s) => (
                  <OngoingCard key={s.goal.id} s={s} app={app} />
                ))}
              </div>
            </section>
          )}

          {groups.completed.length > 0 && (
            <section className="space-y-3">
              <button
                type="button"
                onClick={() => setShowCompleted((v) => !v)}
                aria-expanded={showCompleted}
                className="flex items-center gap-1.5 text-left"
              >
                {showCompleted ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                <SectionTitle title={`Finished (${groups.completed.length})`} hint="Reached, bought or closed" />
              </button>
              {showCompleted && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {groups.completed.map((s) => (
                    <CompletedCard key={s.goal.id} s={s} app={app} />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      <SavingsGoalFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={(created) => {
          void load();
          navigate(`/savings/${created.id}`);
        }}
      />
    </div>
  );
};

const SectionTitle: React.FC<{ title: string; hint: string }> = ({ title, hint }) => (
  <div>
    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
    <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
  </div>
);

/** Order of the Finished section: reached, bought before the finish, then closed. */
const finishedRank = (s: SavingsGoalSummary): number =>
  s.goal.outcome === 'reached' ? 0 : s.goal.kind === 'target' && isBoughtOutcome(s.goal.outcome) ? 1 : 2;

/** Bar with ticks at 25/50/75%. */
export const MilestoneBar: React.FC<{ s: SavingsGoalSummary; thin?: boolean }> = ({ s, thin = false }) => {
  const ratio = Math.max(0, Math.min(1, s.progress ?? 0));
  const reached = s.status === 'reached' || s.goal.outcome === 'reached';
  return (
    <div className={`relative ${thin ? 'h-1.5' : 'h-2.5'} rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden`} role="img" aria-label={`${pct(s.progress)} saved`}>
      <div
        className="h-full rounded-full transition-all duration-500"
        style={{
          width: `${ratio * 100}%`,
          background: reached ? 'linear-gradient(90deg, #f59e0b, #fbbf24)' : accentHex(s.goal.color),
        }}
      />
      {[25, 50, 75].map((m) => (
        <span key={m} className="absolute top-0 bottom-0 w-px bg-white/70 dark:bg-slate-950/70" style={{ left: `${m}%` }} />
      ))}
    </div>
  );
};

const forecastLine = (s: SavingsGoalSummary, { formatAmount, formatDate }: Fmt): { text: string; tone: string } => {
  if (s.status === 'reached') {
    return {
      text: s.goal.expenseId ? 'Ready to buy: mark it as bought' : 'Saved in full: complete it to celebrate',
      tone: 'text-amber-700 dark:text-amber-300 font-medium',
    };
  }
  if (s.targetDateStatus === 'missed') {
    return { text: `Target date ${formatDate(s.goal.targetDate)} has passed`, tone: 'text-rose-600 dark:text-rose-400' };
  }
  if (s.targetDateStatus === 'behind') {
    return {
      text: `Behind for ${formatDate(s.goal.targetDate)}: save ${formatAmount(s.neededPerMonth ?? 0)}/mo`,
      tone: 'text-amber-600 dark:text-amber-400',
    };
  }
  if (s.projectedReachDate) {
    return {
      text: `${s.targetDateStatus === 'on_track' ? 'On track · ' : ''}Reached around ${formatDate(s.projectedReachDate)}`,
      tone: s.targetDateStatus === 'on_track' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400',
    };
  }
  return { text: 'Add an automatic deposit to see when you get there', tone: 'text-slate-500 dark:text-slate-400' };
};

const TargetCard: React.FC<{ s: SavingsGoalSummary; app: Fmt }> = ({ s, app }) => {
  const { formatAmount, formatDate } = app;
  const reached = s.status === 'reached';
  const line = forecastLine(s, app);
  return (
    <Link to={`/savings/${s.goal.id}`} className="block">
      <Card
        className={`h-full flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 ${
          reached ? 'border-amber-300 dark:border-amber-700 bg-gradient-to-br from-amber-50/80 to-white dark:from-amber-950/30 dark:to-slate-900' : ''
        }`}
        style={reached ? undefined : accentStripe(s.goal.color)}
      >
        <div className="flex items-start gap-4">
          <GoalRing summary={s} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <IconTile icon={s.goal.icon} color={s.goal.color} size="sm" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">{s.goal.name}</h3>
              </div>
              <GoalBadge summary={s} />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5 flex-wrap">
              <span className="text-xl font-bold font-mono-num tabular-nums text-slate-900 dark:text-slate-100">{formatAmount(s.balance)}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">of {formatAmount(s.target ?? 0)}</span>
            </div>
            {s.expense && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                For <InlineIcon icon={s.expense.icon} color={s.expense.color} /> {s.expense.name}
                {s.linkedParts.length > 0 && ` · ${s.linkedParts.map((p) => p.name).join(', ')}`}
              </p>
            )}
          </div>
        </div>
        <div className="space-y-2">
          <MilestoneBar s={s} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
            <span className={line.tone}>{line.text}</span>
            {!reached && s.remaining !== null && s.remaining > 0 && (
              <span className="text-slate-500 dark:text-slate-400">
                {formatAmount(s.remaining)} to go
                {s.nextDepositDate && ` · next ${formatDate(s.nextDepositDate)}`}
              </span>
            )}
          </div>
        </div>
      </Card>
    </Link>
  );
};

const OngoingCard: React.FC<{ s: SavingsGoalSummary; app: Fmt }> = ({ s, app }) => {
  const { formatAmount, formatDate } = app;
  const color = accentHex(s.goal.color);
  const spark = s.series.filter((p) => !p.projected).map((p) => ({ v: p.saved / 100 }));
  return (
    <Link to={`/savings/${s.goal.id}`} className="block">
      <Card className="h-full flex flex-col justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700" style={accentStripe(s.goal.color)}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <IconTile icon={s.goal.icon} color={s.goal.color} />
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">{s.goal.name}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{s.goal.notes || 'Ongoing fund'}</p>
            </div>
          </div>
          <GoalBadge summary={s} />
        </div>
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Balance</div>
            <div className="text-2xl font-bold font-mono-num tabular-nums text-slate-900 dark:text-slate-100">{formatAmount(s.balance)}</div>
          </div>
          {spark.length > 1 && (
            <div className="h-12 w-32" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={spark} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                  <Area type={CHART_CURVE} dataKey="v" stroke={color} fill={color} fillOpacity={0.15} strokeWidth={1.5} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>
            This month{' '}
            <span className={`font-mono-num tabular-nums font-medium ${s.thisMonth >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {formatAmount(s.thisMonth, { showSign: s.thisMonth !== 0 })}
            </span>
            {' · '}avg {formatAmount(s.averagePerMonth)}/mo
          </span>
          {s.nextDepositDate ? (
            <span>
              Next {formatDate(s.nextDepositDate)} · <span className="font-mono-num">{formatAmount(s.nextDepositAmount)}</span>
            </span>
          ) : (
            <span>No automatic deposits</span>
          )}
        </div>
      </Card>
    </Link>
  );
};

const CompletedCard: React.FC<{ s: SavingsGoalSummary; app: Fmt }> = ({ s, app }) => {
  const { formatAmount, formatDate } = app;
  const reached = s.goal.outcome === 'reached';
  // Bought before the finish: full strength in the goal's own colour, with how far the saving got
  const bought = !reached && s.goal.kind === 'target' && isBoughtOutcome(s.goal.outcome);
  const detail =
    s.goal.kind === 'open'
      ? `Closed ${formatDate(s.goal.completedAt)}`
      : reached
        ? `Saved ${formatAmount(s.saved)} · ${formatDate(s.goal.completedAt)}`
        : bought
          ? `Saved ${formatAmount(s.saved)} toward it · ${formatDate(s.goal.completedAt)}`
          : `${OUTCOME_LABELS[s.goal.outcome ?? 'closed']} at ${pct(s.progress)} · ${formatDate(s.goal.completedAt)}`;
  // Every finished card has a left stripe. Gold (and a bit thicker) for saved in full, the goal's colour for
  // bought before the finish, slate for closed, so the three levels read at a glance.
  const showBar = s.goal.kind === 'target' && (reached || bought);
  return (
    <Link to={`/savings/${s.goal.id}`} className="block">
      <Card
        padding="sm"
        className={`h-full ${
          reached
            ? 'border-amber-300 dark:border-amber-700/70 bg-gradient-to-br from-amber-50/80 to-white dark:from-amber-950/40 dark:to-slate-900 hover:border-amber-400 dark:hover:border-amber-600'
            : `hover:border-slate-300 dark:hover:border-slate-700 ${bought ? '' : 'opacity-80'}`
        }`}
        style={reached ? { boxShadow: 'inset 4px 0 0 #f59e0b' } : accentStripe(bought ? s.goal.color : null)}
      >
        <div className="flex items-center gap-3">
          {reached ? (
            <span className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5 text-amber-500" />
            </span>
          ) : bought ? (
            <span className="relative shrink-0">
              <IconTile icon={s.goal.icon} color={s.goal.color} />
              <span
                className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center ring-2 ring-white dark:ring-slate-900"
                style={{ backgroundColor: accentHex(s.goal.color) }}
                aria-hidden="true"
              >
                <Check className="w-2.5 h-2.5" style={{ color: markOnAccent(accentHex(s.goal.color)) }} strokeWidth={3} />
              </span>
            </span>
          ) : (
            <IconTile icon={s.goal.icon} color={s.goal.color} />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {reached && <InlineIcon icon={s.goal.icon} color={s.goal.color} className="mr-1" />}
                {s.goal.name}
              </h3>
              <GoalBadge summary={s} />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{detail}</p>
            {showBar && (
              <div className="mt-1.5 flex items-center gap-2">
                <div className="flex-1">
                  <MilestoneBar s={s} thin />
                </div>
                <span
                  className={`text-[11px] font-medium font-mono-num tabular-nums ${
                    reached ? 'text-amber-700 dark:text-amber-300' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {pct(s.progress)}
                </span>
              </div>
            )}
            {s.balance > 0 && (
              <p className="text-[11px] text-sky-600 dark:text-sky-400 mt-0.5">{formatAmount(s.balance)} left over</p>
            )}
          </div>
        </div>
      </Card>
    </Link>
  );
};
