import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ISODate } from '@shared/types';
import { parseISODate, toISODate, todayISODate } from '@shared/domain';
import { useApp } from '../context/AppContext';

interface CustomDatesCalendarProps {
  /** Selected dates, sorted ascending. Selections in every month are kept, not just the visible one. */
  value: ISODate[];
  onChange: (dates: ISODate[]) => void;
  /** Dates outside [min, max] are dimmed and can't be picked; navigation stops at those months. */
  min?: ISODate;
  max?: ISODate;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** A month with more dates than this is shown as a count in the summary. */
const MAX_DAYS_LISTED = 6;
/** Month groups shown before "Show all" (about two lines in the drawer). */
const MAX_GROUPS_COLLAPSED = 3;

type MonthKey = string; // 'YYYY-MM'

/** A press-and-drag over days: every pickable day from anchor to current is added (or removed). */
interface DragState {
  anchor: ISODate;
  current: ISODate;
  mode: 'add' | 'remove';
}

const monthKeyOf = (iso: ISODate): MonthKey => iso.slice(0, 7);
const monthIndex = (key: MonthKey) => {
  const [y, m] = key.split('-').map(Number);
  return y * 12 + (m - 1);
};
const keyFromIndex = (idx: number): MonthKey =>
  `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;

const pickInitialMonth = (value: ISODate[], min?: ISODate, max?: ISODate): MonthKey => {
  if (value.length > 0) return monthKeyOf(value[0]);
  let key = monthKeyOf(todayISODate());
  if (min && key < monthKeyOf(min)) key = monthKeyOf(min);
  if (max && key > monthKeyOf(max)) key = monthKeyOf(max);
  return key;
};

export const CustomDatesCalendar: React.FC<CustomDatesCalendarProps> = ({
  value,
  onChange,
  min,
  max,
}) => {
  const { formatDate } = useApp();
  const [month, setMonth] = useState<MonthKey>(() => pickInitialMonth(value, min, max));
  const [expanded, setExpanded] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const selected = useMemo(() => new Set(value), [value]);
  const today = todayISODate();

  // If the allowed range changes, keep the visible month inside it.
  useEffect(() => {
    if (min && month < monthKeyOf(min)) setMonth(monthKeyOf(min));
    else if (max && month > monthKeyOf(max)) setMonth(monthKeyOf(max));
  }, [min, max, month]);

  const [year, monthNum] = month.split('-').map(Number);
  const first = parseISODate(`${month}-01`);
  const daysInMonth = new Date(year, monthNum, 0).getDate();
  const leading = first.getDay();

  const canPrev = !min || month > monthKeyOf(min);
  const canNext = !max || month < monthKeyOf(max);
  const shift = (delta: number) => setMonth(keyFromIndex(monthIndex(month) + delta));

  const toggle = (iso: ISODate) => {
    const next = selected.has(iso) ? value.filter((d) => d !== iso) : [...value, iso].sort();
    onChange(next);
  };

  const isPickable = (iso: ISODate) => (!min || iso >= min) && (!max || iso <= max);

  const inMonthCount = value.filter((d) => monthKeyOf(d) === month).length;

  // ---- summary, grouped by month ----
  const groups = useMemo(() => {
    const map = new Map<MonthKey, number[]>();
    for (const d of value) {
      const k = monthKeyOf(d);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(Number(d.slice(8, 10)));
    }
    return Array.from(map.entries());
  }, [value]);
  const multiYear = groups.length > 0 && groups[0][0].slice(0, 4) !== groups[groups.length - 1][0].slice(0, 4);
  const groupLabel = (k: MonthKey) => {
    const [y, m] = k.split('-').map(Number);
    return multiYear ? `${MONTHS_SHORT[m - 1]} '${String(y).slice(2)}` : MONTHS_SHORT[m - 1];
  };
  const visibleGroups = expanded ? groups : groups.slice(0, MAX_GROUPS_COLLAPSED);
  const hiddenCount = groups.length - visibleGroups.length;

  const cells: (ISODate | null)[] = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => toISODate(new Date(year, monthNum - 1, i + 1))),
  ];

  // ---- drag to pick several days ----
  const dragRange = (d: DragState): ISODate[] => {
    const lo = d.anchor < d.current ? d.anchor : d.current;
    const hi = d.anchor < d.current ? d.current : d.anchor;
    // A picked day outside [min, max] can still be cleared
    return cells.filter((c): c is ISODate => c !== null && c >= lo && c <= hi && (isPickable(c) || selected.has(c)));
  };
  const applyDrag = (d: DragState): ISODate[] => {
    const range = new Set(dragRange(d));
    return d.mode === 'add'
      ? Array.from(new Set([...value, ...range])).sort()
      : value.filter((x) => !range.has(x));
  };
  // ---- click a weekday to pick every one of them this month ----
  // cells start on Sunday, so a cell's column is its weekday
  const weekdayDays = (wd: number): ISODate[] =>
    cells.filter((c, i): c is ISODate => c !== null && i % 7 === wd && isPickable(c));
  const toggleWeekday = (wd: number) => {
    const days = weekdayDays(wd);
    if (days.length === 0) return;
    const allPicked = days.every((d) => selected.has(d));
    const set = new Set(days);
    onChange(allPicked ? value.filter((d) => !set.has(d)) : Array.from(new Set([...value, ...days])).sort());
  };

  // While dragging, show what letting go would pick
  const shown = drag ? new Set(applyDrag(drag)) : selected;

  const isoAtPoint = (x: number, y: number): ISODate | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-iso]');
    return (el?.dataset.iso as ISODate | undefined) ?? null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const iso = isoAtPoint(e.clientX, e.clientY);
    if (!iso || !(isPickable(iso) || selected.has(iso))) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ anchor: iso, current: iso, mode: selected.has(iso) ? 'remove' : 'add' });
  };
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const iso = isoAtPoint(e.clientX, e.clientY);
    if (iso && iso !== drag.current) setDrag({ ...drag, current: iso });
  };
  const handlePointerUp = () => {
    if (!drag) return;
    onChange(applyDrag(drag));
    setDrag(null);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          Pick dates <span className="text-rose-500">*</span>
        </span>
      </div>

      <div className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 select-none">
        <div className="flex items-center justify-between mb-2">
          <button
            type="button"
            onClick={() => shift(-1)}
            disabled={!canPrev}
            aria-label="Previous month"
            className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-sm font-medium text-slate-900 dark:text-slate-100" aria-live="polite">
            {MONTHS_LONG[monthNum - 1]} {year}
            {inMonthCount > 0 && (
              <span className="ml-1.5 text-[11px] font-normal text-emerald-600 dark:text-emerald-400">
                · {inMonthCount} picked
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => shift(1)}
            disabled={!canNext}
            aria-label="Next month"
            className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* touch-none: on touch screens a drag here picks days instead of scrolling */}
        <div
          className="grid grid-cols-7 gap-1 text-center touch-none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => setDrag(null)}
        >
          {WEEKDAYS.map((w, wd) => {
            const days = weekdayDays(wd);
            const allPicked = days.length > 0 && days.every((d) => selected.has(d));
            const label = `${allPicked ? 'Clear' : 'Pick'} every ${WEEKDAYS_LONG[wd]} in ${MONTHS_LONG[monthNum - 1]}`;
            return (
              <button
                key={w}
                type="button"
                onClick={() => toggleWeekday(wd)}
                disabled={days.length === 0}
                title={label}
                aria-label={label}
                aria-pressed={allPicked}
                className={`text-[10px] font-medium uppercase py-0.5 rounded-md transition-colors disabled:cursor-default disabled:hover:bg-transparent ${
                  allPicked
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-400 dark:text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400'
                } hover:bg-slate-100 dark:hover:bg-slate-800`}
              >
                {w}
              </button>
            );
          })}
          {cells.map((iso, i) => {
            if (!iso) return <div key={`blank-${i}`} />;
            const isSelected = shown.has(iso);
            const outOfRange = (min && iso < min) || (max && iso > max);
            const isToday = iso === today;
            return (
              <button
                key={iso}
                type="button"
                disabled={Boolean(outOfRange) && !isSelected}
                data-iso={iso}
                // Mouse and touch picks happen on the grid's pointer events; this is for the keyboard
                onClick={(e) => {
                  if (e.detail === 0) toggle(iso);
                }}
                aria-pressed={isSelected}
                aria-label={formatDate(iso)}
                className={`h-8 rounded-md text-xs font-mono-num tabular-nums transition-colors ${
                  isSelected
                    ? 'bg-emerald-600 text-white font-semibold hover:bg-emerald-700'
                    : outOfRange
                      ? 'text-slate-300 dark:text-slate-700 cursor-not-allowed'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                } ${isToday && !isSelected ? 'ring-1 ring-inset ring-emerald-500/70' : ''}`}
              >
                {Number(iso.slice(8, 10))}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400" aria-live="polite">
        {value.length === 0 ? (
          <span>Tap days to select them, drag across days, or tap a weekday (like Sa) to pick all of them that month. You can pick days across several months.</span>
        ) : (
          <>
            <div>
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {value.length} {value.length === 1 ? 'date' : 'dates'}
              </span>
              {value.length > 1 && (
                <>
                  {' · '}
                  {formatDate(value[0])} – {formatDate(value[value.length - 1])}
                </>
              )}
              {value.length === 1 && <> · {formatDate(value[0])}</>}
              {' · '}
              <button
                type="button"
                onClick={() => {
                  onChange([]);
                  setExpanded(false);
                }}
                className="text-rose-600 dark:text-rose-400 hover:underline"
              >
                Clear
              </button>
            </div>
            <div>
              {visibleGroups.map(([k, days], i) => (
                <React.Fragment key={k}>
                  {i > 0 && <span className="text-slate-300 dark:text-slate-600"> · </span>}
                  <button
                    type="button"
                    onClick={() => setMonth(k)}
                    title="Show this month"
                    className={`hover:text-emerald-600 dark:hover:text-emerald-400 ${
                      k === month ? 'text-slate-700 dark:text-slate-200' : ''
                    }`}
                  >
                    {days.length > MAX_DAYS_LISTED
                      ? `${groupLabel(k)} (${days.length} dates)`
                      : `${groupLabel(k)} ${days.join(', ')}`}
                  </button>
                </React.Fragment>
              ))}
              {(hiddenCount > 0 || expanded) && groups.length > MAX_GROUPS_COLLAPSED && (
                <>
                  {' · '}
                  <button
                    type="button"
                    onClick={() => setExpanded((e) => !e)}
                    className="text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    {expanded
                      ? 'Show less'
                      : `+${hiddenCount} more ${hiddenCount === 1 ? 'month' : 'months'} · Show all`}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
