/**
 * A payday moved on the Income page (e.g. off Christmas) moves its cutoff too, so the Dashboard,
 * projections and Calendar agree with the Income page on when the next pay comes.
 */
import { describe, expect, it } from 'vitest';
import { buildCalendar } from '@shared/calendar';
import { createEmptyState } from '@shared/defaults';
import { getCutoffPeriods, getNextPaydayInfo, paydayMovesFrom } from '@shared/domain';
import { buildDashboard } from '@shared/queries';
import type { AppState, IncomeSchedule, IncomeScheduleOverride, IncomeSource } from '@shared/types';

const TODAY = '2026-12-20';
const CHRISTMAS = new Map([['2026-12-25', '2026-12-28']]);

const job: IncomeSource = { id: 'job', name: 'Job', kind: 'job', icon: 'briefcase', color: '#10b981', archived: false };
const salary: IncomeSchedule = {
  id: 'sal',
  sourceId: 'job',
  name: 'Salary',
  type: 'income',
  amount: 100_000,
  recurrence: { freq: 'semi_monthly', interval: 1, startDate: '2026-10-01', byMonthDays: [10, 25], weekendRule: 'none' },
};
const moved: IncomeScheduleOverride = { scheduleId: 'sal', originalDate: '2026-12-25', movedToDate: '2026-12-28' };

const income = (over: { sources?: IncomeSource[]; schedules?: IncomeSchedule[]; overrides?: IncomeScheduleOverride[] } = {}) => ({
  sources: [job],
  schedules: [salary],
  overrides: [moved],
  ...over,
});

describe('cutoff periods follow a moved payday', () => {
  it('ends the cutoff the day before the moved payday and starts the next one on it', () => {
    const periods = getCutoffPeriods('2026-12-01', '2027-01-15', [10, 25], 'none', CHRISTMAS);
    expect(periods.map((p) => [p.startDate, p.endDate])).toEqual([
      ['2026-11-25', '2026-12-09'],
      ['2026-12-10', '2026-12-27'],
      ['2026-12-28', '2027-01-09'],
      ['2027-01-10', '2027-01-24'],
    ]);
    expect(periods[2].movedFrom).toBe('2026-12-25');
    expect(periods[1].movedFrom).toBeUndefined();
  });

  it('counts down to the moved payday', () => {
    const info = getNextPaydayInfo(TODAY, [10, 25], 'none', CHRISTMAS);
    expect(info.nextPayday).toBe('2026-12-28');
    expect(info.daysUntil).toBe(8);
    expect(info.currentPeriod).toMatchObject({ startDate: '2026-12-10', endDate: '2026-12-27' });
  });

  it('matches a cutoff day whichever weekend rule the cutoff or the pay uses', () => {
    // 2027-04-10 is a Saturday: cutoffs move it to Monday the 12th, the pay schedule doesn't
    const moves = paydayMovesFrom(
      income({ overrides: [{ scheduleId: 'sal', originalDate: '2027-04-10', movedToDate: '2027-04-09' }] })
    );
    const periods = getCutoffPeriods('2027-04-01', '2027-04-30', [10, 25], 'next_business_day', moves);
    expect(periods.map((p) => p.startDate)).toContain('2027-04-09');
    expect(periods.map((p) => p.startDate)).not.toContain('2027-04-12');
  });
});

describe('which moved dates count as paydays', () => {
  it('takes pay moved on an active Job source', () => {
    expect([...paydayMovesFrom(income())]).toEqual([['2026-12-25', '2026-12-28']]);
  });

  it('ignores other kinds, archived sources, costs, missed dates and leftover changes', () => {
    expect(paydayMovesFrom(income({ sources: [{ ...job, kind: 'business' }] })).size).toBe(0);
    expect(paydayMovesFrom(income({ sources: [{ ...job, archived: true }] })).size).toBe(0);
    expect(paydayMovesFrom(income({ schedules: [{ ...salary, type: 'cost' }] })).size).toBe(0);
    expect(paydayMovesFrom(income({ overrides: [{ ...moved, skipped: true }] })).size).toBe(0);
    // Not moved: only the amount changed, or it was "moved" to the day it already was
    expect(paydayMovesFrom(income({ overrides: [{ scheduleId: 'sal', originalDate: '2026-12-25', amount: 5 }] })).size).toBe(0);
    expect(paydayMovesFrom(income({ overrides: [{ ...moved, movedToDate: '2026-12-25' }] })).size).toBe(0);
    // The schedule now pays on the 15th and 30th: the old change for the 25th no longer applies
    const changed = { ...salary, recurrence: { ...salary.recurrence, byMonthDays: [15, 30] } };
    expect(paydayMovesFrom(income({ schedules: [changed] })).size).toBe(0);
    expect(paydayMovesFrom(null).size).toBe(0);
  });
});

describe('Dashboard and Calendar with a payday moved off Christmas', () => {
  const state = (): AppState => {
    const s = createEmptyState();
    s.settings.cutoffDays = [10, 25];
    s.settings.defaultWeekendRule = 'none';
    s.incomeSources = [job];
    s.incomeSchedules = [salary];
    s.incomeOverrides = [moved];
    s.projections = [
      {
        id: 'p1',
        name: 'Main',
        startDate: '2026-12-01',
        endDate: '2027-02-28',
        parentProjectionId: null,
        includeExpenseDues: false,
        includeIncome: true,
        includeSavings: false,
        startSources: [{ label: 'Bank', amount: 100_000 }],
      },
    ];
    // Spent on the 26th: inside the cutoff now that pay comes on the 28th
    s.projectionItems = [
      {
        id: 'gift',
        projectionId: 'p1',
        type: 'minus',
        name: 'Gifts',
        amount: 50_000,
        recurrence: { freq: 'once', interval: 1, startDate: '2026-12-26', weekendRule: 'none' },
      },
    ];
    return s;
  };

  it('agrees with the Income card on the next payday and cutoff', () => {
    const dash = buildDashboard(state(), TODAY);
    expect(dash.income?.nextIncomeDate).toBe('2026-12-28');
    expect(dash.nextPaydayDate).toBe('2026-12-28');
    expect(dash.daysUntilNextPayday).toBe(8);
    expect(dash.currentCutoffLabel).toBe('Dec 10 – Dec 27, 2026');
    // Start 1,000 + pay on the 10th 1,000 − gifts 500
    expect(dash.moneyLeftThisCutoff).toBe(150_000);
    expect(dash.paydayDatesInRange).toContain('2026-12-28');
    expect(dash.paydayDatesInRange).not.toContain('2026-12-25');
  });

  it('shows the payday on the Calendar on the day it moved to', () => {
    const paydays = buildCalendar(state(), '2026-12-01', '2026-12-31', TODAY).events.filter((e) => e.kind === 'payday');
    expect(paydays.map((e) => [e.date, e.subtitle])).toEqual([
      ['2026-12-10', 'Cutoff day from Settings'],
      ['2026-12-28', 'Moved from Dec 25 on the Income page'],
    ]);
  });
});
