import { IncomeSchedule, IncomeScheduleOverride, IncomeSource, ISODate, WeekendRule } from '../types';
import {
  addDaysISO,
  adjustWeekend,
  clampDayInMonth,
  diffDaysISO,
  parseISODate,
} from './date';
import { expand } from './recurrence';

export interface CutoffPeriodDef {
  id: string;
  startDate: ISODate;
  endDate: ISODate;
  paydayDate: ISODate;
  /** The day the cutoff days put this payday on, when it was moved on the Income page. */
  movedFrom?: ISODate;
  label: string;
}

/**
 * Paydays moved to another day on the Income page (e.g. off a holiday): the day the pay was
 * scheduled for → the day it is paid. Keyed by both the schedule's own date and its
 * weekend-adjusted date, so it matches a cutoff day whichever weekend rule each one uses.
 */
export type PaydayMoves = ReadonlyMap<ISODate, ISODate>;

/**
 * Pay dates of active Job sources that were moved, as cutoffs should follow them. Only Job pay
 * counts (the same rule as the payday markers on projections). Missed dates and changes left
 * behind by an edited schedule (a date it no longer has) are ignored.
 */
export function paydayMovesFrom(
  income?: {
    sources: Pick<IncomeSource, 'id' | 'kind' | 'archived'>[];
    schedules: Pick<IncomeSchedule, 'id' | 'sourceId' | 'type' | 'recurrence'>[];
    overrides: Pick<IncomeScheduleOverride, 'scheduleId' | 'originalDate' | 'movedToDate' | 'skipped'>[];
  } | null
): PaydayMoves {
  const moves = new Map<ISODate, ISODate>();
  if (!income) return moves;
  const jobs = new Set(income.sources.filter((s) => !s.archived && s.kind === 'job').map((s) => s.id));
  const paySchedules = new Map(
    income.schedules.filter((s) => s.type === 'income' && jobs.has(s.sourceId)).map((s) => [s.id, s])
  );
  for (const ov of income.overrides) {
    const sched = paySchedules.get(ov.scheduleId);
    if (!sched || !ov.movedToDate || ov.skipped) continue;
    const scheduled = adjustWeekend(ov.originalDate, sched.recurrence.weekendRule);
    if (ov.movedToDate === scheduled) continue;
    if (!expand(sched.recurrence, scheduled, scheduled).some((o) => o.originalDate === ov.originalDate)) continue;
    if (!moves.has(scheduled)) moves.set(scheduled, ov.movedToDate);
    if (!moves.has(ov.originalDate)) moves.set(ov.originalDate, ov.movedToDate);
  }
  return moves;
}

/**
 * Generates cutoff periods covering [from, to] based on cutoffDays (e.g., [15, 30]).
 * Each payday is adjusted by weekendRule, then moved if its pay was moved on the Income page
 * (`moves`); the period starts on that payday and ends the day before the next one.
 */
export function getCutoffPeriods(
  from: ISODate,
  to: ISODate,
  cutoffDays: number[],
  weekendRule: WeekendRule,
  moves: PaydayMoves = new Map()
): CutoffPeriodDef[] {
  const days = (cutoffDays.length > 0 ? [...cutoffDays] : [15, 30]).sort((a, b) => a - b);
  const startD = parseISODate(from);
  // Look back 2 months so the period containing `from` is always included
  let year = startD.getFullYear();
  let month = startD.getMonth() - 2;
  while (month < 0) {
    month += 12;
    year -= 1;
  }

  // Look ahead 2 months so the period containing `to` has its closing payday. Compared as an
  // absolute month index: `month + 2` overflows past December (Nov/Dec end dates lost their
  // last period when this was compared within the same year).
  const endD = parseISODate(to);
  const limitIndex = endD.getFullYear() * 12 + endD.getMonth() + 2;

  const movedFrom = new Map<ISODate, ISODate>();
  const paydays: ISODate[] = [];
  let guard = 0;
  while (year * 12 + month <= limitIndex && guard < 200) {
    guard++;
    for (const d of days) {
      const raw = clampDayInMonth(year, month, d);
      const adjusted = adjustWeekend(raw, weekendRule);
      const paid = moves.get(adjusted) ?? moves.get(raw) ?? adjusted;
      if (paid !== adjusted && !movedFrom.has(paid)) movedFrom.set(paid, adjusted);
      paydays.push(paid);
    }
    month += 1;
    if (month >= 12) {
      month = 0;
      year += 1;
    }
  }

  // Weekend moves (or a moved payday) can land two cutoff days on the same date or out of
  // order: sort, then drop repeats, or a zero-length period would appear
  const uniquePaydays = [...new Set(paydays)].sort();
  const periods: CutoffPeriodDef[] = [];
  for (let i = 0; i < uniquePaydays.length - 1; i++) {
    const pStart = uniquePaydays[i];
    const nextPayday = uniquePaydays[i + 1];
    const pEnd = addDaysISO(nextPayday, -1);
    if (pEnd < from) continue;
    if (pStart > to) break;
    periods.push({
      id: `${pStart}_${pEnd}`,
      startDate: pStart,
      endDate: pEnd,
      paydayDate: pStart,
      ...(movedFrom.has(pStart) ? { movedFrom: movedFrom.get(pStart) } : {}),
      label: `${pStart} — ${pEnd}`,
    });
  }

  return periods;
}

export function getNextPaydayInfo(
  today: ISODate,
  cutoffDays: number[],
  weekendRule: WeekendRule,
  moves: PaydayMoves = new Map()
): { nextPayday: ISODate | null; daysUntil: number | null; currentPeriod: CutoffPeriodDef | null } {
  const lookAhead = addDaysISO(today, 65);
  const periods = getCutoffPeriods(addDaysISO(today, -35), lookAhead, cutoffDays, weekendRule, moves);
  const currentPeriod = periods.find((p) => today >= p.startDate && today <= p.endDate) ?? null;
  const futurePaydayPeriod = periods.find((p) => p.paydayDate > today) ?? null;
  const nextPayday = futurePaydayPeriod ? futurePaydayPeriod.paydayDate : null;
  const daysUntil = nextPayday ? diffDaysISO(nextPayday, today) : null;
  return { nextPayday, daysUntil, currentPeriod };
}
