import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { InlineIcon } from '../../components';
import { useApp } from '../../context/AppContext';
import { parseISODate, toISODate } from '@shared/domain';
import { ISODate, UpcomingDueItem } from '@shared/types';

interface MiniCalendarProps {
  today: ISODate;
  paydayDates: ISODate[];
  dues: UpcomingDueItem[];
  /** Income and savings dates (from the Income and Savings pages). */
  marks?: { date: ISODate; kind: 'income' | 'savings' }[];
}

export const MiniCalendar: React.FC<MiniCalendarProps> = ({
  today,
  paydayDates,
  dues,
  marks = [],
}) => {
  const { formatAmount, formatDate } = useApp();
  const [cursorMonth, setCursorMonth] = useState<Date>(() => startOfMonth(parseISODate(today)));
  const [selectedDate, setSelectedDate] = useState<ISODate | null>(today);

  const paydaySet = useMemo(() => new Set(paydayDates), [paydayDates]);
  const incomeSet = useMemo(() => new Set(marks.filter((m) => m.kind === 'income').map((m) => m.date)), [marks]);
  const savingsSet = useMemo(() => new Set(marks.filter((m) => m.kind === 'savings').map((m) => m.date)), [marks]);
  const duesByDate = useMemo(() => {
    const map = new Map<ISODate, UpcomingDueItem[]>();
    for (const d of dues) {
      const list = map.get(d.dueDate) ?? [];
      list.push(d);
      map.set(d.dueDate, list);
    }
    return map;
  }, [dues]);

  const days = useMemo(() => {
    const mStart = startOfMonth(cursorMonth);
    const mEnd = endOfMonth(cursorMonth);
    return eachDayOfInterval({
      start: startOfWeek(mStart),
      end: endOfWeek(mEnd),
    });
  }, [cursorMonth]);

  const selectedDues = selectedDate ? (duesByDate.get(selectedDate) ?? []) : [];
  const selectedIsPayday = selectedDate ? paydaySet.has(selectedDate) : false;
  const selectedIncome = selectedDate ? incomeSet.has(selectedDate) : false;
  const selectedSavings = selectedDate ? savingsSet.has(selectedDate) : false;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {format(cursorMonth, 'MMMM yyyy')}
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCursorMonth((m) => addMonths(m, -1))}
            aria-label="Previous month"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCursorMonth(startOfMonth(parseISODate(today)));
              setSelectedDate(today);
            }}
            className="px-2 py-1 text-xs font-medium rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setCursorMonth((m) => addMonths(m, 1))}
            aria-label="Next month"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, i) => (
          <div
            key={`${wd}-${i}`}
            className="text-[11px] font-medium text-slate-500 dark:text-slate-400 py-1"
          >
            {wd}
          </div>
        ))}
        {days.map((d) => {
          const iso = toISODate(d);
          const inMonth = isSameMonth(d, cursorMonth);
          const isToday = iso === today;
          const isSelected = iso === selectedDate;
          const isPayday = paydaySet.has(iso);
          const dayDues = duesByDate.get(iso) ?? [];
          const hasOverdue = dayDues.some((it) => it.status === 'overdue');
          const hasDue = dayDues.length > 0;
          // A payday dot already says money comes in, so income only adds its own dot on other days
          const hasIncome = incomeSet.has(iso) && !isPayday;
          const hasSavings = savingsSet.has(iso);

          return (
            <button
              key={iso}
              type="button"
              onClick={() => setSelectedDate(iso)}
              className={`relative h-9 rounded-lg flex flex-col items-center justify-center text-xs font-mono-num tabular-nums transition-colors ${
                isSelected
                  ? 'bg-slate-900 dark:bg-emerald-600 text-white font-semibold'
                  : isToday
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold border border-emerald-200 dark:border-emerald-800'
                    : inMonth
                      ? 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      : 'text-slate-300 dark:text-slate-600'
              }`}
            >
              <span>{d.getDate()}</span>
              {(isPayday || hasDue || hasIncome || hasSavings) && (
                // Absolutely positioned so dates with markers stay aligned with the rest
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 flex items-center gap-0.5">
                  {isPayday && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-emerald-500"
                      title="Payday"
                    />
                  )}
                  {hasIncome && <span className="w-1.5 h-1.5 rounded-full bg-sky-500" title="Income" />}
                  {hasDue && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        hasOverdue ? 'bg-rose-500' : 'bg-amber-500'
                      }`}
                      title={hasOverdue ? 'Overdue due' : 'Expense due'}
                    />
                  )}
                  {hasSavings && <span className="w-1.5 h-1.5 rounded-full bg-violet-500" title="Savings deposit" />}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          Payday
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-amber-500" />
          Due
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-rose-500" />
          Overdue
        </span>
        {marks.length > 0 && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-sky-500" />
              Income
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-violet-500" />
              Savings
            </span>
          </>
        )}
      </div>

      {selectedDate && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {formatDate(selectedDate)}
          </div>
          {!selectedIsPayday && !selectedIncome && !selectedSavings && selectedDues.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nothing scheduled on this date.
            </p>
          ) : (
            <div className="space-y-1">
              {selectedIsPayday && (
                <div className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  Payday inflow scheduled
                </div>
              )}
              {selectedIncome && !selectedIsPayday && (
                <div className="text-xs text-sky-700 dark:text-sky-400 font-medium">Income expected</div>
              )}
              {selectedSavings && (
                <div className="text-xs text-violet-700 dark:text-violet-400 font-medium">Savings deposit</div>
              )}
              {selectedDues.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                >
                  <span className="truncate">
                    <InlineIcon icon={d.expenseIcon} color={d.expenseColor} /> {d.title}
                  </span>
                  <span
                    className={`font-mono-num tabular-nums shrink-0 ${
                      d.status === 'overdue'
                        ? 'text-rose-600 dark:text-rose-400 font-medium'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {formatAmount(d.remaining)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <Link
            to="/calendar"
            className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
          >
            Open full calendar
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}
    </div>
  );
};
