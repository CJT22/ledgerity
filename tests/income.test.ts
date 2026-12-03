import { describe, expect, it } from 'vitest';
import { buildIncomeFlows, runProjection, summarizeIncomeSource } from '@shared/domain';
import type { IncomeContext } from '@shared/domain';
import type {
  Expense,
  IncomeEntry,
  IncomeSchedule,
  IncomeScheduleOverride,
  IncomeSource,
  IncomeValuation,
  InstallmentPlan,
  LinkedExclusion,
  Part,
  Payment,
  Projection,
  RecurrenceRule,
} from '@shared/types';

const TODAY = '2026-11-30';
const settings = { upcomingHorizonMonths: 3 };

const rule = (r: Partial<RecurrenceRule>): RecurrenceRule => ({
  freq: 'once',
  interval: 1,
  startDate: '2026-01-01',
  weekendRule: 'none',
  ...r,
});
const src = (id: string, kind: IncomeSource['kind'], extra: Partial<IncomeSource> = {}): IncomeSource => ({
  id,
  name: id,
  kind,
  icon: '💼',
  color: '#000',
  archived: false,
  ...extra,
});
const sched = (s: Partial<IncomeSchedule> & Pick<IncomeSchedule, 'id' | 'sourceId'>): IncomeSchedule => ({
  name: s.id,
  type: 'income',
  amount: 100_000,
  recurrence: rule({ freq: 'semi_monthly', byMonthDays: [10, 25], startDate: '2026-10-01' }),
  ...s,
});
const ctx = (c: Partial<IncomeContext>): IncomeContext => ({
  sources: [],
  schedules: [],
  overrides: [],
  entries: [],
  valuations: [],
  ...c,
});
const noExpenses = {
  expenses: [] as Expense[],
  parts: [] as Part[],
  plans: [] as InstallmentPlan[],
  payments: [] as Payment[],
};
const summarize = (s: IncomeSource, c: IncomeContext, expenses = noExpenses) => {
  const flows = buildIncomeFlows(s, c, expenses, settings, TODAY);
  return {
    flows,
    sum: summarizeIncomeSource(s, flows, c.valuations, TODAY, { remaining: 0, count: 0, scheduleCount: 0 }),
  };
};

describe('income sources', () => {
  it('counts scheduled pay automatically once the date has passed, with per-date changes', () => {
    const job = src('job', 'job');
    const salary = sched({ id: 'sal', sourceId: 'job' });
    const base = summarize(job, ctx({ sources: [job], schedules: [salary] }));
    expect(base.sum.earnedSoFar).toBe(400_000); // Oct 10, Oct 25, Nov 10, Nov 25
    expect(base.sum.nextIncomeDate).toBe('2026-12-10');
    expect(base.sum.expectedNext30Days).toBe(200_000); // Dec 10, Dec 25
    expect(base.sum.standing).toBe('profit');

    const overrides: IncomeScheduleOverride[] = [
      { scheduleId: 'sal', originalDate: '2026-11-10', skipped: true },
      { scheduleId: 'sal', originalDate: '2026-11-25', amount: 120_000, movedToDate: '2026-11-26' },
      // Pay expected on Dec 10 came early, so it already counts
      { scheduleId: 'sal', originalDate: '2026-12-10', movedToDate: '2026-11-29' },
    ];
    const edited = summarize(job, ctx({ sources: [job], schedules: [salary], overrides }));
    expect(edited.sum.earnedSoFar).toBe(100_000 + 100_000 + 120_000 + 100_000);
    const missed = edited.flows.find((f) => f.originalDate === '2026-11-10')!;
    expect(missed.skipped).toBe(true);
    expect(missed.edited).toBe(true);
    expect(edited.flows.find((f) => f.originalDate === '2026-11-25')!.date).toBe('2026-11-26');
    expect(edited.sum.nextIncomeDate).toBe('2026-12-25');
  });

  it('shows when a venture breaks even, or when it is expected to', () => {
    const biz = src('biz', 'business');
    const ads = sched({
      id: 'ads',
      sourceId: 'biz',
      recurrence: rule({ freq: 'monthly', byMonthDays: [1], startDate: '2026-09-01' }),
    });
    const camera: IncomeEntry = {
      id: 'cam',
      sourceId: 'biz',
      type: 'cost',
      category: 'setup',
      date: '2026-09-01',
      amount: 500_000,
      name: 'Camera',
    };
    const recovering = summarize(biz, ctx({ sources: [biz], schedules: [ads], entries: [camera] })).sum;
    expect(recovering.earnedSoFar).toBe(300_000); // Sep, Oct, Nov
    expect(recovering.costsSoFar).toBe(500_000);
    expect(recovering.costBreakdown.setup).toBe(500_000);
    expect(recovering.netSoFar).toBe(-200_000);
    expect(recovering.standing).toBe('recovering');
    expect(recovering.breakEvenDate).toBeNull();
    expect(recovering.projectedBreakEvenDate).toBe('2027-01-01'); // Dec 1: −1,000; Jan 1: 0

    const sponsor: IncomeEntry = {
      id: 'sp',
      sourceId: 'biz',
      type: 'income',
      date: '2026-11-15',
      amount: 300_000,
      name: 'Sponsor',
    };
    const inProfit = summarize(biz, ctx({ sources: [biz], schedules: [ads], entries: [camera, sponsor] })).sum;
    expect(inProfit.netSoFar).toBe(100_000);
    expect(inProfit.standing).toBe('profit');
    expect(inProfit.breakEvenDate).toBe('2026-11-15');
    expect(inProfit.projectedBreakEvenDate).toBeNull();
  });

  it('tracks an investment: money put in, value updates, withdrawals and gain', () => {
    const fund = src('fund', 'investment');
    const initial: IncomeEntry = {
      id: 'i0',
      sourceId: 'fund',
      type: 'contribution',
      date: '2026-01-01',
      amount: 1_000_000,
      name: 'Initial',
    };
    const topUp = sched({
      id: 'top',
      sourceId: 'fund',
      type: 'contribution',
      recurrence: rule({ freq: 'monthly', byMonthDays: [15], startDate: '2026-02-15' }),
    });
    const value: IncomeValuation = { id: 'v', sourceId: 'fund', date: '2026-06-30', value: 1_600_000 };
    const c = ctx({ sources: [fund], schedules: [topUp], entries: [initial], valuations: [value] });
    const s1 = summarize(fund, c).sum;
    expect(s1.contributedSoFar).toBe(2_000_000); // 10,000 + 10 top-ups (Feb–Nov)
    expect(s1.currentValue).toBe(2_100_000); // 16,000 + 5 top-ups after Jun 30
    expect(s1.gain).toBe(100_000);
    expect(s1.returnRate).toBeCloseTo(0.05);
    expect(s1.standing).toBe('profit');
    expect(s1.costsSoFar).toBe(0); // money put in is not a cost

    const out: IncomeEntry = {
      id: 'w',
      sourceId: 'fund',
      type: 'withdrawal',
      date: '2026-11-20',
      amount: 200_000,
      name: 'Out',
    };
    const s2 = summarize(fund, { ...c, entries: [initial, out] }).sum;
    expect(s2.currentValue).toBe(1_900_000);
    expect(s2.withdrawnSoFar).toBe(200_000);
    expect(s2.gain).toBe(100_000); // taking money out is not a loss

    const drop: IncomeValuation = { id: 'v2', sourceId: 'fund', date: '2026-11-25', value: 1_800_000 };
    const s3 = summarize(fund, { ...c, entries: [initial, out], valuations: [value, drop] }).sum;
    expect(s3.currentValue).toBe(1_800_000);
    expect(s3.gain).toBe(0);
    expect(s3.lastValuation?.id).toBe('v2');
    // Chart: the value line stops at today; money put in carries on with scheduled top-ups
    const future = s3.series.filter((p) => p.projected);
    expect(future.length).toBeGreaterThan(0);
    expect(future.every((p) => p.value === null)).toBe(true);
    expect(future[future.length - 1].invested).toBeGreaterThan(s3.contributedSoFar - s3.withdrawnSoFar);
  });

  it('counts payments on a linked expense as costs of the source', () => {
    const biz = src('biz', 'business');
    const exp: Expense = { id: 'e', name: 'Laptop', icon: '💻', color: '#000', archived: false, incomeSourceId: 'biz' };
    const part: Part = {
      id: 'p',
      expenseId: 'e',
      name: 'Laptop',
      kind: 'one_time',
      isPlanned: false,
      price: 300_000,
      paymentMode: 'full',
    };
    const pay: Payment = { id: 'pay', date: '2026-10-05', amount: 300_000, targetType: 'part', targetId: 'p' };
    const { sum, flows } = summarize(biz, ctx({ sources: [biz] }), {
      expenses: [exp],
      parts: [part],
      plans: [],
      payments: [pay],
    });
    expect(sum.costsSoFar).toBe(300_000);
    expect(sum.costBreakdown.expenses).toBe(300_000);
    expect(sum.standing).toBe('recovering');
    expect(flows[0]).toMatchObject({ origin: 'expense', expenseId: 'e', type: 'cost' });
  });
});

describe('income in projections', () => {
  const proj: Projection = {
    id: 'pr',
    name: 'P',
    startDate: '2026-12-01',
    endDate: '2027-01-31',
    includeExpenseDues: true,
    includeIncome: true,
    includeSavings: false,
    startSources: [{ label: 'Start', amount: 0 }],
  };
  const projSettings = { cutoffDays: [10, 25], defaultWeekendRule: 'none' as const };
  const job = src('job', 'job');
  const biz = src('biz', 'business');
  const salary = sched({ id: 'sal', sourceId: 'job' });
  const software = sched({
    id: 'sw',
    sourceId: 'biz',
    type: 'cost',
    category: 'operating',
    amount: 10_000,
    recurrence: rule({ freq: 'monthly', byMonthDays: [5], startDate: '2026-01-05' }),
  });
  const income = ctx({ sources: [job, biz], schedules: [salary, software] });
  const run = (p: Projection, inc: IncomeContext = income, exclusions: LinkedExclusion[] = []) =>
    runProjection(p, [], [], exclusions, [], { ...noExpenses, income: inc }, projSettings, TODAY);

  it('adds scheduled income and costs of active sources', () => {
    const r = run(proj);
    const rows = r.rows.filter((x) => x.source === 'linked_income');
    expect(rows.map((x) => [x.effectiveDate, x.type, x.effectiveAmount])).toEqual([
      ['2026-12-05', 'minus', 10_000],
      ['2026-12-10', 'add', 100_000],
      ['2026-12-25', 'add', 100_000],
      ['2027-01-05', 'minus', 10_000],
      ['2027-01-10', 'add', 100_000],
      ['2027-01-25', 'add', 100_000],
    ]);
    expect(rows.find((x) => x.type === 'add')!.isPayday).toBe(true);
    expect(rows.find((x) => x.type === 'minus')!.isPayday).toBe(false);
    expect(r.summary.endBalance).toBe(380_000);
  });

  it('is off unless the projection includes income, and skips archived sources', () => {
    expect(run({ ...proj, includeIncome: false }).rows).toHaveLength(0);
    const archived = run(proj, { ...income, sources: [{ ...job, archived: true }, biz] });
    expect(archived.rows.length).toBeGreaterThan(0);
    expect(archived.rows.every((x) => x.linkedIncomeSourceId === 'biz')).toBe(true);
  });

  it('includes logged entries dated inside the range', () => {
    const entries: IncomeEntry[] = [
      { id: 'bonus', sourceId: 'job', type: 'income', date: '2026-12-20', amount: 50_000, name: 'Bonus' },
      { id: 'old', sourceId: 'job', type: 'income', date: '2026-11-20', amount: 999_999, name: 'Before' },
    ];
    const r = run(proj, { ...income, entries });
    const rows = r.rows.filter((x) => x.linkedSourceType === 'income_entry');
    expect(rows.map((x) => [x.effectiveDate, x.effectiveAmount])).toEqual([['2026-12-20', 50_000]]);
  });

  it('respects missed dates and per-projection exclusions', () => {
    const r = run(proj, { ...income, overrides: [{ scheduleId: 'sal', originalDate: '2026-12-10', skipped: true }] }, [
      { projectionId: 'pr', sourceType: 'income_schedule', sourceId: 'sal', occurrenceDate: '2026-12-25' },
    ]);
    const dec10 = r.rows.find((x) => x.originalDate === '2026-12-10')!;
    const dec25 = r.rows.find((x) => x.originalDate === '2026-12-25')!;
    expect(dec10.skipped).toBe(true);
    expect(dec10.effectiveAmount).toBe(0);
    expect(dec25.excluded).toBe(true);
    expect(dec25.effectiveAmount).toBe(0);
    expect(r.summary.endBalance).toBe(180_000);
  });

  it('does not add linked expense costs (those come from Expenses dues)', () => {
    const exp: Expense = { id: 'e', name: 'Laptop', icon: '💻', color: '#000', archived: false, incomeSourceId: 'biz' };
    const part: Part = {
      id: 'p',
      expenseId: 'e',
      name: 'Laptop',
      kind: 'one_time',
      isPlanned: false,
      price: 300_000,
      paymentMode: 'full',
    };
    const pay: Payment = { id: 'pay', date: '2026-12-15', amount: 300_000, targetType: 'part', targetId: 'p' };
    const r = runProjection(
      proj,
      [],
      [],
      [],
      [],
      { expenses: [exp], parts: [part], plans: [], payments: [pay], income },
      projSettings,
      TODAY
    );
    expect(r.rows.some((x) => x.source === 'linked_income' && x.name.includes('Laptop'))).toBe(false);
  });
});
