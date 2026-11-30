import React from 'react';
import { useApp } from '../../context/AppContext';
import { IncomeSourceSummary } from '@shared/types';

/** "In profit" / "₱X to break even" / "Up 12%" / "Down 3%" at a glance. */
export const StandingBadge: React.FC<{ summary: IncomeSourceSummary }> = ({ summary: s }) => {
  const { formatCompact } = useApp();
  if (s.standing === 'no_activity') {
    return <Badge tone="slate">No activity yet</Badge>;
  }
  if (s.source.kind === 'investment') {
    const pct = s.returnRate !== null ? `${Math.abs(s.returnRate * 100).toFixed(1)}%` : null;
    return s.standing === 'profit' ? (
      <Badge tone="emerald">{pct ? `Up ${pct}` : 'Gaining'}</Badge>
    ) : (
      <Badge tone="rose">{pct ? `Down ${pct}` : 'At a loss'}</Badge>
    );
  }
  if (s.standing === 'profit') {
    return <Badge tone="emerald">{s.costsSoFar > 0 ? 'In profit' : 'Earning'}</Badge>;
  }
  return (
    <Badge tone="amber" title="Costs so far are still more than what it has earned">
      {formatCompact(-s.netSoFar)} to break even
    </Badge>
  );
};

const Badge: React.FC<{ tone: 'emerald' | 'amber' | 'rose' | 'slate'; title?: string; children: React.ReactNode }> = ({
  tone,
  title,
  children,
}) => (
  <span
    title={title}
    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 ${
      tone === 'emerald'
        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
        : tone === 'amber'
          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
          : tone === 'rose'
            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
    }`}
  >
    {children}
  </span>
);
