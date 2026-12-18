import React from 'react';
import type { LegendPayload } from 'recharts';

/** What a series puts in its legend entry's `payload` (its own props, as drawn on the chart). */
interface SeriesStyle {
  stroke?: string;
  fill?: string;
  strokeDasharray?: string | number;
  fillOpacity?: number;
}

/**
 * Legend that draws each line as a short sample of the line itself: a dashed series (an
 * expected or planned amount) shows dashes, a solid one a solid stroke. Recharts' default icon
 * is the same for both, so dashed and solid series with one colour looked identical.
 * Bars show a filled square. Use as `<Legend content={renderChartLegend} />`.
 */
export const ChartLegend: React.FC<{ payload?: readonly LegendPayload[] }> = ({ payload }) => {
  if (!payload?.length) return null;
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-1">
      {payload.map((entry, i) => {
        const style = (entry.payload ?? {}) as SeriesStyle;
        const color = entry.inactive ? '#94a3b8' : (entry.color ?? style.stroke ?? '#64748b');
        const dashed = style.strokeDasharray !== undefined && String(style.strokeDasharray).trim() !== '';
        return (
          // The sample carries the series colour; the label stays a readable neutral, since many
          // series colours (light greys, mid greens) are too faint for small text on white
          <li
            key={`${String(entry.dataKey ?? entry.value)}-${i}`}
            className={`inline-flex items-center gap-1.5 ${
              entry.inactive ? 'text-slate-600 dark:text-slate-300 opacity-50' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <svg width="22" height="10" viewBox="0 0 22 10" aria-hidden="true" className="shrink-0">
              {entry.type === 'rect' || entry.type === 'square' ? (
                <rect x="6" y="0" width="10" height="10" rx="2" fill={color} />
              ) : (
                <line
                  x1="1"
                  y1="5"
                  x2="21"
                  y2="5"
                  stroke={color}
                  strokeWidth={2.5}
                  strokeLinecap={dashed ? 'butt' : 'round'}
                  strokeDasharray={dashed ? String(style.strokeDasharray) : undefined}
                />
              )}
            </svg>
            <span>
              {entry.value}
              {dashed && <span className="sr-only"> (dashed line)</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
};

/** For Recharts' `<Legend content={…} />`. */
export const renderChartLegend = (props: { payload?: readonly LegendPayload[] }) => <ChartLegend {...props} />;
