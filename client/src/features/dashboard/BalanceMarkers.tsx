import React, { RefObject, useEffect } from 'react';
import { AreaRevealShape, type AreaRevealShapeProps, DefaultZIndexes, usePlotArea, ZIndexLayer } from 'recharts';

/** One day on the Dashboard's balance chart. */
export interface BalancePoint {
  date: string;
  balance: number;
  hasPayday?: boolean;
  hasBigMinus?: boolean;
}

interface MarkerSettings {
  today: string;
  /** Day with the lowest balance, and the label to show under it. */
  lowDate: string | null;
  lowLabel: string;
  isDark: boolean;
  /**
   * The dates ("from|to") the markers last settled on, kept by the page because Recharts
   * remounts the shape for every animation. Null while markers are fading in.
   */
  settledDates: RefObject<string | null>;
}

interface MarkersProps extends MarkerSettings {
  points: ReadonlyArray<{ x: number | null; y: number | null; payload?: unknown }>;
  /** 0 when the line starts moving, 1 once it is in place. */
  progress: number;
  /** The line is being drawn for the first time, from left to right. */
  isEntrance: boolean;
}

/** How far through a change of dates the markers start to fade in. */
const FADE_FROM = 0.6;
/** Distance behind the line's drawn end over which a marker fades in, in pixels. */
const REVEAL_FADE_PX = 24;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * The Today line and the payday, big outflow and lowest dots. They are placed on the points the
 * line is being drawn through right now, not where it will end up, so they stay on it while it moves.
 */
export const BalanceMarkers: React.FC<MarkersProps> = ({
  points,
  progress,
  isEntrance,
  today,
  lowDate,
  lowLabel,
  isDark,
  settledDates,
}) => {
  const plot = usePlotArea();

  const placed = points.flatMap((p) =>
    p.x === null || p.y === null || !p.payload ? [] : [{ x: p.x, y: p.y, day: p.payload as BalancePoint }]
  );
  const first = placed[0];
  const last = placed[placed.length - 1];
  const dates = first ? `${first.day.date}|${last.day.date}` : '';

  useEffect(() => {
    if (progress >= 1) settledDates.current = dates;
    else if (settledDates.current !== dates) settledDates.current = null;
  }, [progress, dates, settledDates]);

  if (!plot || !first) return null;

  const opacityAt = (x: number) => {
    if (progress >= 1) return 1;
    if (isEntrance) return clamp01((first.x + progress * (last.x - first.x) - x) / REVEAL_FADE_PX);
    // Same dates with new amounts or a new size: the markers simply move along with the line
    if (settledDates.current === dates) return 1;
    return clamp01((progress - FADE_FROM) / (1 - FADE_FROM));
  };

  const ring = isDark ? '#0f172a' : '#ffffff';
  const todayColor = isDark ? '#38bdf8' : '#0284c7';
  const todayPoint = placed.find((p) => p.day.date === today);
  const low = placed.find((p) => p.day.date === lowDate);

  return (
    <ZIndexLayer zIndex={DefaultZIndexes.scatter}>
      <g className="balance-markers" pointerEvents="none">
        {todayPoint && (
          <g opacity={opacityAt(todayPoint.x)}>
            <line
              x1={todayPoint.x}
              x2={todayPoint.x}
              y1={plot.y}
              y2={plot.y + plot.height}
              stroke={todayColor}
              strokeDasharray="4 4"
            />
            <text x={todayPoint.x} y={plot.y - 5} textAnchor="middle" fontSize={11} fill={todayColor}>
              Today
            </text>
          </g>
        )}
        {placed
          .filter((p) => p.day.hasPayday)
          .map((p) => (
            <circle
              key={`pd_${p.day.date}`}
              cx={p.x}
              cy={p.y}
              r={3.5}
              fill="#10b981"
              stroke={ring}
              strokeWidth={1.5}
              opacity={opacityAt(p.x)}
            />
          ))}
        {placed
          .filter((p) => p.day.hasBigMinus)
          .map((p) => (
            <circle
              key={`bm_${p.day.date}`}
              cx={p.x}
              cy={p.y}
              r={4}
              fill="#ef4444"
              stroke={ring}
              strokeWidth={1.5}
              opacity={opacityAt(p.x)}
            />
          ))}
        {low && (
          <g opacity={opacityAt(low.x)}>
            <circle cx={low.x} cy={low.y} r={5} fill="#f59e0b" stroke={ring} strokeWidth={2} />
            <text
              x={low.x}
              y={low.y + 10}
              dy="0.71em"
              textAnchor="middle"
              fontSize={11}
              fontWeight={600}
              fill={isDark ? '#fbbf24' : '#b45309'}
            >
              {lowLabel}
            </text>
          </g>
        )}
      </g>
    </ZIndexLayer>
  );
};

/** For `<Area shape={…} />`: Recharts' own line and fill, with the markers on top. */
export const balanceShape = (settings: MarkerSettings) => (props: AreaRevealShapeProps) => (
  <>
    <AreaRevealShape {...props} />
    <BalanceMarkers
      {...settings}
      points={props.points ?? []}
      progress={props.animationElapsedTime ?? 1}
      isEntrance={props.isEntrance ?? false}
    />
  </>
);
