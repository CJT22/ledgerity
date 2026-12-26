import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api';
import { Card, IconTile, LoadError, paidTimingText, PaymentDraftTarget, QuickPaymentModal } from '../../components';
import { useApp, usePageData } from '../../context/AppContext';
import { getPaidDaysLate, parseISODate, toISODate, todayISODate } from '@shared/domain';
import { CalendarData, CalendarEvent, CalendarEventKind, ISODate } from '@shared/types';

const KINDS: { kind: CalendarEventKind; label: string; dot: string; pill: string }[] = [
  {
    kind: 'due',
    label: 'Dues',
    dot: 'bg-amber-500',
    pill: 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200',
  },
  {
    kind: 'payday',
    label: 'Paydays',
    dot: 'bg-emerald-500',
    pill: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200',
  },
  {
    kind: 'income',
    label: 'Income',
    dot: 'bg-sky-500',
    pill: 'bg-sky-50 text-sky-800 dark:bg-sky-500/10 dark:text-sky-200',
  },
  {
    kind: 'cost',
    label: 'Costs & top-ups',
    dot: 'bg-orange-500',
    pill: 'bg-orange-50 text-orange-800 dark:bg-orange-500/10 dark:text-orange-200',
  },
  {
    kind: 'savings',
    label: 'Savings',
    dot: 'bg-violet-500',
    pill: 'bg-violet-50 text-violet-800 dark:bg-violet-500/10 dark:text-violet-200',
  },
  {
    kind: 'projection',
    label: 'Projection items',
    dot: 'bg-slate-400',
    pill: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  },
];
const KIND_STYLE = Object.fromEntries(KINDS.map((k) => [k.kind, k])) as Record<CalendarEventKind, (typeof KINDS)[number]>;

const FILTER_KEY = 'ledgerity_calendar_hidden';
const MAX_PILLS = 3;

function readHidden(): Set<CalendarEventKind> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(FILTER_KEY) ?? '[]');
    return new Set(Array.isArray(raw) ? (raw as CalendarEventKind[]) : []);
  } catch {
    return new Set();
  }
}

/** Overdue dues show red; paid ones and skipped dates fade. */
const dotFor = (e: CalendarEvent) => (e.status === 'overdue' ? 'bg-rose-500' : KIND_STYLE[e.kind].dot);
const faded = (e: CalendarEvent) => e.status === 'paid' || e.status === 'skipped';

export const CalendarPage: React.FC = () => {
  const { formatAmount, formatDate } = useApp();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const today = todayISODate();

  // The month shown, from ?m=2026-12 (so links and the back button keep it)
  const monthParam = params.get('m');
  const month = useMemo(
    () => startOfMonth(monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) ? parseISODate(`${monthParam}-01`) : parseISODate(today)),
    [monthParam, today]
  );
  const setMonth = (d: Date) => setParams(format(d, 'yyyy-MM') === today.slice(0, 7) ? {} : { m: format(d, 'yyyy-MM') }, { replace: true });

  const gridStart = startOfWeek(month);
  const gridEnd = endOfWeek(endOfMonth(month));
  const from = toISODate(gridStart);
  const to = toISODate(gridEnd);

  const [data, setData] = useState<CalendarData | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [hidden, setHidden] = useState<Set<CalendarEventKind>>(readHidden);
  const [selected, setSelected] = useState<ISODate>(today);
  const [payTarget, setPayTarget] = useState<PaymentDraftTarget | null>(null);

  // Only the reply for the latest request counts (moving through months quickly can reorder them)
  const latest = useRef(0);
  const load = useCallback(async () => {
    const req = ++latest.current;
    try {
      const res = await api.getCalendar(from, to);
      if (req !== latest.current) return;
      setData(res);
      setLoadError(null);
    } catch (err) {
      if (req === latest.current) setLoadError(err);
    }
  }, [from, to]);
  usePageData(load);

  // Picking another month selects its first day (or today, in this month)
  useEffect(() => {
    const first = toISODate(month);
    setSelected(today.slice(0, 7) === first.slice(0, 7) ? today : first);
  }, [month, today]);

  const toggleKind = (kind: CalendarEventKind) => {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      try {
        window.localStorage.setItem(FILTER_KEY, JSON.stringify([...next]));
      } catch {
        // not remembered
      }
      return next;
    });
  };

  // Until the month asked for arrives, show none of the previous one's items
  const current = data && data.from === from && data.to === to ? data : null;
  const events = useMemo(() => (current?.events ?? []).filter((e) => !hidden.has(e.kind)), [current, hidden]);
  const byDate = useMemo(() => {
    const map = new Map<ISODate, CalendarEvent[]>();
    for (const e of events) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    return map;
  }, [events]);

  // Totals of what's shown for the month itself (not the spill-over days of the grid), paid or not
  const monthKey = toISODate(month).slice(0, 7);
  const monthTotals = useMemo(() => {
    let moneyIn = 0;
    let moneyOut = 0;
    let unpaid = 0;
    for (const e of events) {
      if (!e.date.startsWith(monthKey) || e.status === 'skipped') continue;
      if (e.direction === 'in') moneyIn += e.amount;
      if (e.direction === 'out') moneyOut += e.amount;
      if (e.due) unpaid += 1;
    }
    return { moneyIn, moneyOut, unpaid };
  }, [events, monthKey]);

  const days = useMemo(() => eachDayOfInterval({ start: startOfWeek(month), end: endOfWeek(endOfMonth(month)) }), [month]);
  const monthDays = useMemo(() => days.filter((d) => isSameMonth(d, month)), [days, month]);

  const payDue = (e: CalendarEvent) => {
    if (!e.due) return;
    setPayTarget({
      title: e.due.title,
      subtitle: e.due.expenseName,
      targetType: e.due.targetType,
      targetId: e.due.targetId,
      occurrenceDate: e.due.occurrenceDate,
      suggestedAmount: e.due.remaining,
    });
  };

  // Phone list: bring today into view once
  const todayRef = useRef<HTMLDivElement>(null);
  const scrolled = useRef(false);
  useEffect(() => {
    if (!current || scrolled.current || !todayRef.current) return;
    scrolled.current = true;
    if (window.matchMedia('(max-width: 767px)').matches) todayRef.current.scrollIntoView({ block: 'center' });
  }, [current]);

  if (loadError && !current) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Calendar</h1>
        <LoadError what="the calendar" error={loadError} onRetry={load} />
      </div>
    );
  }

  const selectedEvents = byDate.get(selected) ?? [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">Calendar</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Everything with a date, from every page
            {current?.projectionName && !hidden.has('projection') ? ` · plus ${current.projectionName}'s own items` : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMonth(addMonths(month, -1))}
            aria-label="Previous month"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="min-w-[9.5rem] text-center text-sm font-semibold text-slate-900 dark:text-slate-100">
            {format(month, 'MMMM yyyy')}
          </div>
          <button
            type="button"
            onClick={() => setMonth(addMonths(month, 1))}
            aria-label="Next month"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setMonth(parseISODate(today));
              setSelected(today);
            }}
            className="ml-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Today
          </button>
        </div>
      </div>

      {/* Filters + month totals */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show on the calendar">
          {KINDS.filter((k) => k.kind !== 'projection' || current?.projectionName).map((k) => {
            const on = !hidden.has(k.kind);
            return (
              <button
                key={k.kind}
                type="button"
                onClick={() => toggleKind(k.kind)}
                aria-pressed={on}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full border transition-colors ${
                  on
                    ? 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100'
                    : 'border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${on ? k.dot : 'bg-slate-300 dark:bg-slate-600'}`} />
                {k.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-600 dark:text-slate-300">Shown for {format(month, 'MMMM')}</span>
          <span>
            In:{' '}
            <span className="font-semibold font-mono-num tabular-nums text-emerald-600 dark:text-emerald-400">
              +{formatAmount(monthTotals.moneyIn)}
            </span>
          </span>
          <span>
            Out:{' '}
            <span className="font-semibold font-mono-num tabular-nums text-slate-800 dark:text-slate-100">
              −{formatAmount(monthTotals.moneyOut)}
            </span>
          </span>
          {monthTotals.unpaid > 0 && (
            <span>
              <span className="font-semibold text-amber-700 dark:text-amber-300">{monthTotals.unpaid}</span> due
              {monthTotals.unpaid === 1 ? '' : 's'} to pay
            </span>
          )}
        </div>
      </div>

      {/* Desktop: month grid + selected day */}
      <div className="hidden md:grid grid-cols-1 xl:grid-cols-[1fr_20rem] gap-5 items-start">
        <Card padding="none" className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {d}
              </div>
            ))}
          </div>
          <div className={`grid grid-cols-7 ${current ? '' : 'animate-pulse'}`}>
            {days.map((d, i) => {
              const iso = toISODate(d);
              const inMonth = isSameMonth(d, month);
              const isToday = iso === today;
              const isSelected = iso === selected;
              const list = byDate.get(iso) ?? [];
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelected(iso)}
                  aria-label={`${formatDate(iso)}, ${list.length} item${list.length === 1 ? '' : 's'}`}
                  aria-pressed={isSelected}
                  className={`relative min-h-[6.5rem] p-1.5 text-left align-top border-slate-100 dark:border-slate-800 transition-colors ${
                    i % 7 !== 6 ? 'border-r' : ''
                  } ${i < days.length - 7 ? 'border-b' : ''} ${
                    isSelected
                      ? 'bg-emerald-50/70 dark:bg-emerald-500/10 ring-2 ring-inset ring-emerald-500'
                      : inMonth
                        ? 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        : 'bg-slate-50/60 dark:bg-slate-950/40'
                  }`}
                >
                  <span
                    className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-mono-num tabular-nums ${
                      isToday
                        ? 'bg-emerald-600 text-white font-semibold'
                        : inMonth
                          ? 'text-slate-700 dark:text-slate-200'
                          : 'text-slate-300 dark:text-slate-600'
                    }`}
                  >
                    {d.getDate()}
                  </span>
                  <span className="mt-1 flex flex-col gap-0.5">
                    {list.slice(0, MAX_PILLS).map((e) => (
                      <span
                        key={e.key}
                        className={`flex items-center gap-1 rounded px-1 py-px text-[11px] leading-tight truncate ${KIND_STYLE[e.kind].pill} ${
                          faded(e) ? 'opacity-50 line-through' : ''
                        }`}
                        title={`${e.title}${e.amount ? ` · ${formatAmount(e.amount)}` : ''}${
                          e.status === 'paid' && paidTimingText(e.date, e.paidOn)
                            ? ` · Paid ${paidTimingText(e.date, e.paidOn)}`
                            : ''
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${dotFor(e)}`} />
                        <span className="truncate">{e.title}</span>
                      </span>
                    ))}
                    {list.length > MAX_PILLS && (
                      <span className="px-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        +{list.length - MAX_PILLS} more
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="xl:sticky xl:top-6">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{formatDate(selected)}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            {selected === today ? 'Today' : selectedEvents.length === 0 ? 'Nothing on this day' : `${selectedEvents.length} item${selectedEvents.length === 1 ? '' : 's'}`}
          </p>
          {selectedEvents.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">Nothing scheduled.</p>
          ) : (
            <div className="space-y-1">
              {selectedEvents.map((e) => (
                <EventRow key={e.key} event={e} formatAmount={formatAmount} onPay={payDue} onOpen={(to) => navigate(to)} />
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Phone: one row per day that has something */}
      <div className="md:hidden space-y-3">
        {!current ? (
          <div className="space-y-2" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : (
          (() => {
            const withEvents = monthDays.filter((d) => (byDate.get(toISODate(d)) ?? []).length > 0 || toISODate(d) === today);
            if (withEvents.length === 0) {
              return (
                <Card className="text-center py-10">
                  <CalendarDays className="w-6 h-6 mx-auto text-slate-400" />
                  <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Nothing scheduled in {format(month, 'MMMM')}.</p>
                </Card>
              );
            }
            return withEvents.map((d) => {
              const iso = toISODate(d);
              const list = byDate.get(iso) ?? [];
              const isToday = iso === today;
              return (
                <div key={iso} ref={isToday ? todayRef : undefined}>
                  <div className="flex items-baseline gap-2 px-1 mb-1.5">
                    <span
                      className={`text-sm font-semibold ${isToday ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-900 dark:text-slate-100'}`}
                    >
                      {format(d, 'EEE d')}
                    </span>
                    {isToday && <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Today</span>}
                  </div>
                  <Card padding="sm" className={isToday ? 'border-emerald-300 dark:border-emerald-800' : ''}>
                    {list.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">Nothing scheduled today.</p>
                    ) : (
                      <div className="space-y-1 -mx-1">
                        {list.map((e) => (
                          <EventRow key={e.key} event={e} formatAmount={formatAmount} onPay={payDue} onOpen={(to) => navigate(to)} />
                        ))}
                      </div>
                    )}
                  </Card>
                </div>
              );
            });
          })()
        )}
      </div>

      <QuickPaymentModal target={payTarget} onClose={() => setPayTarget(null)} onSaved={() => void load()} />
    </div>
  );
};

const STATUS_TEXT: Partial<Record<NonNullable<CalendarEvent['status']>, string>> = {
  overdue: 'Overdue',
  due_today: 'Due today',
  partial: 'Partly paid',
  paid: 'Paid',
  skipped: 'Skipped',
};

/** One item on a day: what it is, its amount, and what you can do with it. */
const EventRow: React.FC<{
  event: CalendarEvent;
  formatAmount: (cents: number) => string;
  onPay: (e: CalendarEvent) => void;
  onOpen: (to: string) => void;
}> = ({ event: e, formatAmount, onPay, onOpen }) => {
  const style = KIND_STYLE[e.kind];
  const sign = e.direction === 'in' ? '+' : e.direction === 'out' ? '−' : '';
  // Paid dues say whether the payment came late or early, e.g. "Paid 1 day late"
  const timing = e.status === 'paid' ? paidTimingText(e.date, e.paidOn) : null;
  const paidLate = e.status === 'paid' && (getPaidDaysLate(e.date, e.paidOn) ?? 0) > 0;
  const statusText = timing ? `Paid ${timing}` : e.status ? STATUS_TEXT[e.status] : undefined;
  return (
    <div className={`flex items-center gap-2.5 rounded-lg px-1.5 py-2 ${faded(e) ? 'opacity-60' : ''}`}>
      {e.icon ? (
        <IconTile icon={e.icon} color={e.color ?? null} size="sm" />
      ) : (
        <span className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center ${style.pill}`}>
          <span className={`w-2 h-2 rounded-full ${dotFor(e)}`} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        {e.link ? (
          <Link to={e.link} className="block text-sm font-medium text-slate-900 dark:text-slate-100 truncate hover:underline">
            {e.title}
          </Link>
        ) : (
          <span className="block text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{e.title}</span>
        )}
        <span className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0">
          <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${dotFor(e)}`} />
          <span className="truncate">
            {statusText && (
              <span className={paidLate ? 'font-medium text-amber-600 dark:text-amber-400' : ''}>{statusText} · </span>
            )}
            {e.subtitle}
          </span>
        </span>
      </div>
      <div className="shrink-0 flex flex-col items-end gap-1">
        {e.amount > 0 && (
          <span
            className={`text-sm font-semibold font-mono-num tabular-nums ${
              e.status === 'overdue'
                ? 'text-rose-600 dark:text-rose-400'
                : e.direction === 'in'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-slate-100'
            } ${faded(e) ? 'line-through' : ''}`}
          >
            {sign}
            {formatAmount(e.amount)}
          </span>
        )}
        {e.due ? (
          <button
            type="button"
            onClick={() => onPay(e)}
            className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
              e.status === 'overdue'
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Log payment
          </button>
        ) : e.link && e.kind !== 'payday' ? (
          <button
            type="button"
            onClick={() => onOpen(e.link!)}
            aria-label={`Open ${e.title}`}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
};
