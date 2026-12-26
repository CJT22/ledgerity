import { Clock, Minus, TrendingDown, TrendingUp } from 'lucide-react';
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

/** Up, down, still to break even, or nothing yet. */
const TONE_ICON = { emerald: TrendingUp, rose: TrendingDown, amber: Clock, slate: Minus } as const;

/** Plain coloured text with an icon, like StatusBadge. */
const Badge: React.FC<{ tone: 'emerald' | 'amber' | 'rose' | 'slate'; title?: string; children: React.ReactNode }> = ({
  tone,
  title,
  children,
}) => {
  const Icon = TONE_ICON[tone];
  return (
    <span
      title={title}
      className={`inline-flex items-center align-middle gap-1 text-xs font-medium whitespace-nowrap shrink-0 ${
        tone === 'emerald'
          ? 'text-emerald-700 dark:text-emerald-400'
          : tone === 'amber'
            ? 'text-amber-700 dark:text-amber-400'
            : tone === 'rose'
              ? 'text-rose-700 dark:text-rose-400'
              : 'text-slate-500 dark:text-slate-400'
      }`}
    >
      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
      {children}
    </span>
  );
};
