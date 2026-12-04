import { CheckCircle2, Flag, Infinity as InfinityIcon, ShoppingBag, Trophy } from 'lucide-react';
import React from 'react';
import { accentHex, accentTint } from '../../components';
import { SavingsGoalSummary } from '@shared/types';
import { isBoughtOutcome, OUTCOME_LABELS, pct } from './savingsLabels';

/** Progress ring for target goals; turns gold with a trophy once the target is reached. */
export const GoalRing: React.FC<{ summary: SavingsGoalSummary; size?: number; stroke?: number }> = ({
  summary,
  size = 72,
  stroke = 7,
}) => {
  const ratio = Math.max(0, Math.min(1, summary.progress ?? 0));
  const reached = summary.status === 'reached' || summary.goal.outcome === 'reached';
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = reached ? '#f59e0b' : accentHex(summary.goal.color);
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-slate-200 dark:stroke-slate-800" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - ratio)}
          strokeLinecap="round"
          stroke={color}
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        {reached ? (
          <Trophy className="text-amber-500" style={{ width: size * 0.36, height: size * 0.36 }} />
        ) : (
          <span
            className="font-semibold font-mono-num tabular-nums text-slate-900 dark:text-slate-100"
            style={{ fontSize: Math.max(11, size * 0.2) }}
          >
            {pct(summary.progress)}
          </span>
        )}
      </div>
    </div>
  );
};

/** Status chip: running target, ongoing, reached (gold), or how a finished goal ended. */
export const GoalBadge: React.FC<{ summary: SavingsGoalSummary }> = ({ summary }) => {
  const base = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap';
  const { goal, status } = summary;
  if (status === 'completed' && goal.outcome) {
    if (goal.outcome === 'reached') {
      return (
        <span className={`${base} bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300`}>
          <Trophy className="w-3 h-3" />
          {OUTCOME_LABELS.reached}
        </span>
      );
    }
    if (isBoughtOutcome(goal.outcome)) {
      // Bought before the finish: the goal's own colour, a step below the gold of a reached goal
      return (
        <span className={`${base} text-slate-800 dark:text-slate-100`} style={{ backgroundColor: accentTint(goal.color) }}>
          <ShoppingBag className="w-3 h-3" style={{ color: accentHex(goal.color) }} />
          {OUTCOME_LABELS[goal.outcome]}
        </span>
      );
    }
    return (
      <span className={`${base} bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300`}>
        <CheckCircle2 className="w-3 h-3" />
        {OUTCOME_LABELS[goal.outcome]}
      </span>
    );
  }
  if (status === 'reached') {
    return (
      <span className={`${base} bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300`}>
        <Trophy className="w-3 h-3" />
        Target reached
      </span>
    );
  }
  if (goal.kind === 'open') {
    return (
      <span className={`${base} bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300`}>
        <InfinityIcon className="w-3 h-3" />
        Ongoing
      </span>
    );
  }
  return (
    <span className={`${base} bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300`}>
      <Flag className="w-3 h-3" />
      Target
    </span>
  );
};
