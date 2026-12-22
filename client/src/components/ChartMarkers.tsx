import React, { RefObject, useEffect, useId } from 'react';
import {
  AreaRevealShape,
  type AreaRevealShapeProps,
  DefaultZIndexes,
  LineDrawShape,
  type LineDrawShapeProps,
  usePlotArea,
  ZIndexLayer,
} from 'recharts';

/** A dashed vertical line with a label above the chart, e.g. Today. */
export interface MarkerLine {
  date: string;
  label: string;
  color: string;
  dash?: string;
  opacity?: number;
  fontSize?: number;
}

/** A dot on the line the markers are attached to, e.g. a payday. */
export interface MarkerDot {
  date: string;
  r: number;
  fill: string;
  ring: string;
  ringWidth?: number;
  /** Text under the dot. */
  label?: { text: string; color: string };
}

export interface ChartMarkerSettings {
  lines?: MarkerLine[];
  /** Drawn in order, so the last ones end up on top. */
  dots?: MarkerDot[];
  /**
   * The dates ("from|to") the markers last settled on. Kept by the page (`useRef(null)`) because
   * Recharts remounts the shape for every animation. Null while markers are fading in.
   */
  settledDates: RefObject<string | null>;
}

interface MarkerPoint {
  x: number | null;
  y: number | null;
  payload?: unknown;
}

interface ChartMarkersProps extends ChartMarkerSettings {
  points: ReadonlyArray<MarkerPoint>;
  /** 0 when the line starts moving, 1 once it is in place. */
  progress: number;
  /** While the line is drawn for the first time: how far it has come. Null otherwise. */
  drawnToX: number | null;
}

/** How far through a change of dates the markers start to fade in. */
const FADE_FROM = 0.6;
/** Markers at the very end of the line start this many pixels early, while it slows to a stop. */
const END_LEAD_PX = 24;
/**
 * Fades are timed, not tied to the line's progress: it passes a marker within a few frames, which
 * would look like popping in. Today is a full-height line, so it gets a slower fade than a dot.
 */
const LINE_FADE_MS = 600;
const DOT_FADE_MS = 300;

const fade = (shown: boolean, ms: number): React.CSSProperties => ({
  opacity: shown ? 1 : 0,
  transition: `opacity ${ms}ms ease-in-out`,
});
const dateOf = (p: MarkerPoint | undefined) => (p?.payload as { date?: string } | undefined)?.date ?? '';

/**
 * Markers that belong to an animated line. Recharts' own ReferenceLine and ReferenceDot show up in
 * their final place at once, ahead of a line that is still moving. These are placed on the points
 * the line is being drawn through right now, and appear as it reaches them.
 *
 * Every point's data needs a `date`; markers are matched to points by it.
 */
const ChartMarkers: React.FC<ChartMarkersProps> = ({ points, progress, drawnToX, lines = [], dots = [], settledDates }) => {
  const plot = usePlotArea();
  const dates = `${dateOf(points[0])}|${dateOf(points[points.length - 1])}`;

  useEffect(() => {
    if (progress >= 1) settledDates.current = dates;
    else if (settledDates.current !== dates) settledDates.current = null;
  }, [progress, dates, settledDates]);

  if (!plot) return null;

  const byDate = new Map(points.map((p) => [dateOf(p), p]));
  const lineEndX = points.reduce((end, p) => (p.x !== null && p.y !== null ? Math.max(end, p.x) : end), -Infinity);

  const isShown = (x: number) => {
    if (progress >= 1) return true;
    if (drawnToX !== null) return drawnToX >= Math.min(x, lineEndX - END_LEAD_PX);
    // Same dates with new amounts or a new size: the markers simply move along with the line
    return settledDates.current === dates || progress >= FADE_FROM;
  };

  return (
    <ZIndexLayer zIndex={DefaultZIndexes.scatter}>
      <g className="chart-markers" pointerEvents="none">
        {lines.map((m) => {
          const x = byDate.get(m.date)?.x ?? null;
          if (x === null) return null;
          return (
            <g key={`${m.label}_${m.date}`} style={fade(isShown(x), LINE_FADE_MS)}>
              <line
                x1={x}
                x2={x}
                y1={plot.y}
                y2={plot.y + plot.height}
                stroke={m.color}
                strokeOpacity={m.opacity}
                strokeDasharray={m.dash ?? '4 4'}
              />
              <text x={x} y={plot.y - 5} textAnchor="middle" fontSize={m.fontSize ?? 11} fill={m.color}>
                {m.label}
              </text>
            </g>
          );
        })}
        {dots.map((m, i) => {
          const { x = null, y = null } = byDate.get(m.date) ?? {};
          if (x === null || y === null) return null;
          return (
            <g key={`${i}_${m.date}`} style={fade(isShown(x), DOT_FADE_MS)}>
              <circle cx={x} cy={y} r={m.r} fill={m.fill} stroke={m.ring} strokeWidth={m.ringWidth ?? 1.5} />
              {m.label && (
                <text
                  x={x}
                  y={y + m.r + 5}
                  dy="0.71em"
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={600}
                  fill={m.label.color}
                >
                  {m.label.text}
                </text>
              )}
            </g>
          );
        })}
      </g>
    </ZIndexLayer>
  );
};

/**
 * How far a left-to-right sweep across the whole chart has come. Recharts uncovers an Area this way:
 * from its first date to its last, even where it has no values.
 */
const sweepTo = (points: ReadonlyArray<MarkerPoint>, progress: number) => {
  const from = points[0]?.x ?? 0;
  const to = points[points.length - 1]?.x ?? 0;
  return { from, tip: from + progress * (to - from) };
};

/** For `<Area shape={…} />`: the usual line and fill, with markers on top. */
export const areaWithMarkers = (settings: ChartMarkerSettings) => (props: AreaRevealShapeProps) => {
  const points = props.points ?? [];
  const progress = props.animationElapsedTime ?? 1;
  return (
    <>
      <AreaRevealShape {...props} />
      <ChartMarkers
        {...settings}
        points={points}
        progress={progress}
        drawnToX={props.isEntrance ? sweepTo(points, progress).tip : null}
      />
    </>
  );
};

/** For `<Line shape={…} />`: the usual line, with markers on top. Use it on one line per chart. */
export const lineWithMarkers = (settings: ChartMarkerSettings) => (props: LineDrawShapeProps) => {
  // A line is drawn along its own length, so steep parts take longer: ask the path where its tip is
  const path = props.pathRef?.current;
  const tip =
    props.isEntrance && path && typeof props.visibleLength === 'number'
      ? path.getPointAtLength(props.visibleLength).x
      : null;
  return (
    <>
      <LineDrawShape {...props} />
      <ChartMarkers {...settings} points={props.points ?? []} progress={props.animationElapsedTime ?? 1} drawnToX={tip} />
    </>
  );
};

/** Room left of the first point, so the start of the stroke isn't cut off. */
const SWEEP_PAD_PX = 8;

const LineSweep: React.FC<LineDrawShapeProps & { markers?: ChartMarkerSettings }> = ({ markers, ...props }) => {
  const clipId = `line-sweep-${useId().replace(/[^\w-]/g, '')}`;
  const points = props.points ?? [];
  const progress = props.animationElapsedTime ?? 1;
  const sweeping = Boolean(props.isEntrance) && (Boolean(props.isAnimating) || progress < 1);
  const { from, tip } = sweepTo(points, progress);
  return (
    <>
      {sweeping ? (
        <g>
          <defs>
            <clipPath id={clipId}>
              <rect x={from - SWEEP_PAD_PX} y={-1e5} width={Math.max(0, tip - from) + SWEEP_PAD_PX} height={2e5} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            {/* Drawn whole and uncovered by the sweep, not along its own length */}
            <LineDrawShape {...props} visibleLength={null} />
          </g>
        </g>
      ) : (
        <LineDrawShape {...props} />
      )}
      {markers && (
        <ChartMarkers {...markers} points={points} progress={progress} drawnToX={sweeping ? tip : null} />
      )}
    </>
  );
};

/**
 * For `<Line shape={…} />` on a chart where a solid "so far" line carries on as a dashed "expected"
 * one from Today. By default each line is drawn along its own length at the same time, so the
 * dashed part starts at Today while the solid part is still at the start. This uncovers the line
 * left to right across the whole chart instead, the same way an Area is, so every line and area on
 * the chart moves as one and the solid part hands over to the dashed part at Today. Use it on every
 * line of such a chart (keeping the default animation timing on all of them), and pass markers to
 * one line only.
 */
export const lineSweep = (markers?: ChartMarkerSettings) => (props: LineDrawShapeProps) => (
  <LineSweep {...props} markers={markers} />
);

/**
 * For `<Area dot={…} />`: with a single day there is no line to draw, so Recharts skips the shape.
 * This shows the markers on that one point instead.
 */
export const singlePointMarkers = (pointCount: number, settings: ChartMarkerSettings) =>
  pointCount === 1 &&
  (({ cx, cy, payload }: { cx?: number; cy?: number; payload?: unknown }) => (
    <ChartMarkers
      key="markers"
      {...settings}
      points={[{ x: cx ?? null, y: cy ?? null, payload }]}
      progress={1}
      drawnToX={null}
    />
  ));
