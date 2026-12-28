import { HandCoins, Plus, Search } from 'lucide-react';
import React, { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { accentStripe, Card, EmptyState, IconTile, StatCard, LoadError, useSessionFlag } from '../../components';
import { useApp, usePageData } from '../../context/AppContext';
import { IncomeSourceKind, IncomeSourceSummary } from '@shared/types';
import { IncomeSourceFormModal } from './IncomeSourceFormModal';
import { KIND_LABELS, primaryBtn } from './incomeLabels';
import { StandingBadge } from './StandingBadge';

export const IncomeListPage: React.FC = () => {
  const { formatAmount, formatDate } = useApp();
  const navigate = useNavigate();
  const [summaries, setSummaries] = useState<IncomeSourceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [kindFilter, setKindFilter] = useState<'all' | IncomeSourceKind>('all');
  const [showArchived, setShowArchived] = useSessionFlag('ledgerity_show_archived_income');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setSummaries(await api.getIncomeSources());
      setLoadError(null);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  usePageData(load);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summaries.filter((s) => {
      if (!showArchived && s.source.archived) return false;
      if (kindFilter !== 'all' && s.source.kind !== kindFilter) return false;
      if (
        q &&
        !s.source.name.toLowerCase().includes(q) &&
        !(s.source.description ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [summaries, showArchived, kindFilter, search]);

  const totals = useMemo(() => {
    const visible = summaries.filter((s) => showArchived || !s.source.archived);
    const next = visible
      .filter((s) => s.nextIncomeDate)
      .sort((a, b) => a.nextIncomeDate!.localeCompare(b.nextIncomeDate!))[0];
    return {
      earned: visible.reduce((sum, s) => sum + s.earnedSoFar, 0),
      costs: visible.reduce((sum, s) => sum + s.costsSoFar, 0),
      net: visible.reduce((sum, s) => sum + s.netSoFar, 0),
      next30: visible.reduce((sum, s) => sum + s.expectedNext30Days, 0),
      next,
    };
  }, [summaries, showArchived]);


  if (loadError && !loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Income</h1>
        <LoadError what="your income sources" error={loadError} onRetry={load} />
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Income</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            What you've earned from each job, business and investment, what it cost you, and what's coming
          </p>
        </div>
        <button type="button" onClick={() => setCreateOpen(true)} className={`${primaryBtn} whitespace-nowrap`}>
          <Plus className="w-4 h-4" />
          <span>New income source</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Earned So Far" value={formatAmount(totals.earned)} tone="positive" />
        <StatCard label="Costs So Far" value={formatAmount(totals.costs)} subtext="Setup, running costs, tax & linked expenses" />
        <StatCard
          label="Net So Far"
          value={formatAmount(totals.net, { showSign: totals.net !== 0 })}
          tone={totals.net >= 0 ? 'positive' : 'negative'}
          subtext="Earned minus costs, plus investment gains"
        />
        <StatCard
          label="Expected Next 30 Days"
          value={formatAmount(totals.next30)}
          tone="planned"
          subtext={
            totals.next
              ? `Next: ${formatDate(totals.next.nextIncomeDate)} · ${formatAmount(totals.next.nextIncomeAmount)}`
              : 'No scheduled income'
          }
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {(
              [
                { value: 'all', label: 'All' },
                { value: 'job', label: 'Jobs' },
                { value: 'business', label: 'Ventures' },
                { value: 'investment', label: 'Investments' },
                { value: 'other', label: 'Other' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setKindFilter(tab.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  kindFilter === tab.value
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Show archived</span>
          </label>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search income sources..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<HandCoins className="w-5 h-5" />}
          title={summaries.length === 0 ? 'No income sources yet' : 'No income sources match your filter'}
          description="Add a job, business or investment to see what it has earned you, what it cost, and what's coming next."
          actionLabel="New income source"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((s) => (
            <SourceCard key={s.source.id} s={s} formatAmount={formatAmount} formatDate={formatDate} />
          ))}
        </div>
      )}

      <IncomeSourceFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={(created) => {
          void load();
          navigate(`/income/${created.id}`);
        }}
      />
    </div>
  );
};

const SourceCard: React.FC<{
  s: IncomeSourceSummary;
  formatAmount: (c: number, o?: { showSign?: boolean }) => string;
  formatDate: (d: string | null | undefined) => string;
}> = ({ s, formatAmount, formatDate }) => {
  const isInvestment = s.source.kind === 'investment';
  const totalFlow = Math.max(1, s.earnedSoFar + s.costsSoFar);
  return (
    <Link to={`/income/${s.source.id}`} className="block">
      <Card
        className="h-full hover:border-slate-300 dark:hover:border-slate-700 flex flex-col justify-between gap-4"
        style={accentStripe(s.source.color)}
      >
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <IconTile icon={s.source.icon} color={s.source.color} />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">{s.source.name}</h2>
                  {s.source.archived && (
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">· Archived</span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {KIND_LABELS[s.source.kind]}
                  {s.source.description ? ` · ${s.source.description}` : ''}
                </p>
              </div>
            </div>
            <StandingBadge summary={s} />
          </div>

          {isInvestment ? (
            <div className="mt-4 flex items-baseline justify-between gap-4">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Current value</div>
                <div className="text-2xl font-bold font-mono-num tabular-nums text-slate-900 dark:text-slate-100">
                  {s.currentValue !== null ? formatAmount(s.currentValue) : '—'}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Gain{s.returnRate !== null ? ` (${(s.returnRate * 100).toFixed(1)}%)` : ''}
                </div>
                <div
                  className={`text-sm font-semibold font-mono-num tabular-nums ${
                    (s.gain ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {s.gain !== null ? formatAmount(s.gain, { showSign: s.gain !== 0 }) : '—'}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex items-baseline justify-between gap-4">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Earned so far</div>
                <div className="text-2xl font-bold font-mono-num tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatAmount(s.earnedSoFar)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Net after costs</div>
                <div
                  className={`text-sm font-semibold font-mono-num tabular-nums ${
                    s.netSoFar >= 0 ? 'text-slate-900 dark:text-slate-100' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatAmount(s.netSoFar, { showSign: s.netSoFar < 0 })}
                </div>
              </div>
            </div>
          )}

          {isInvestment ? (
            <div className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Put in {formatAmount(s.contributedSoFar)}
              {s.withdrawnSoFar > 0 && ` · Taken out ${formatAmount(s.withdrawnSoFar)}`}
              {s.lastValuation && ` · Value as of ${formatDate(s.lastValuation.date)}`}
            </div>
          ) : (
            s.costsSoFar > 0 && (
              <div className="mt-3">
                <div className="flex h-2 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <div className="bg-emerald-500" style={{ width: `${(s.earnedSoFar / totalFlow) * 100}%` }} />
                  <div className="bg-rose-400" style={{ width: `${(s.costsSoFar / totalFlow) * 100}%` }} />
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-4 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1" />
                    Earned {formatAmount(s.earnedSoFar)}
                  </span>
                  <span>
                    <span className="inline-block w-2 h-2 rounded-full bg-rose-400 mr-1" />
                    Costs {formatAmount(s.costsSoFar)}
                  </span>
                </div>
              </div>
            )
          )}
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>
            {s.scheduleCount} scheduled
            {s.linkedExpenseCount > 0 && ` · ${s.linkedExpenseCount} linked expense${s.linkedExpenseCount === 1 ? '' : 's'}`}
          </span>
          {s.nextIncomeDate ? (
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Next {formatDate(s.nextIncomeDate)} ·{' '}
              <span className="font-mono-num tabular-nums">{formatAmount(s.nextIncomeAmount)}</span>
            </span>
          ) : (
            <span>No upcoming income</span>
          )}
        </div>
      </Card>
    </Link>
  );
};
