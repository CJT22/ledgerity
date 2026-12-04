import { describe, expect, it } from 'vitest';
import {
  buildSavingsFlows,
  checkAffordability,
  planSavingsPurchase,
  runProjection,
  savingsGoalData,
} from '@shared/domain';
import type { ExpensesContext, SavingsContext } from '@shared/domain';
import type {
  Expense,
  InstallmentPlan,
  LinkedExclusion,
  Part,
  Payment,
  Projection,
  RecurrenceRule,
  SavingsEntry,
  SavingsGoal,
  SavingsSchedule,
} from '@shared/types';

const TODAY = '2026-12-03';
const settings = { cutoffDays: [10, 25], defaultWeekendRule: 'none' as const };

const monthly = (startDate: string, day = 10): RecurrenceRule => ({
  freq: 'monthly',
  interval: 1,
  startDate,
  byMonthDays: [day],
  weekendRule: 'none',
});

const goal = (g: Partial<SavingsGoal> & Pick<SavingsGoal, 'id'>): SavingsGoal => ({
  name: g.id,
  kind: 'target',
  icon: '🐷',
  color: '#10b981',
  targetSource: 'custom',
  targetAmount: 0,
  partIds: [],
  ...g,
});
const schedule = (s: Partial<SavingsSchedule> & Pick<SavingsSchedule, 'id' | 'goalId' | 'amount' | 'recurrence'>): SavingsSchedule => ({
  name: s.id,
  ...s,
});
const entry = (e: Partial<SavingsEntry> & Pick<SavingsEntry, 'id' | 'goalId' | 'type' | 'date' | 'amount'>): SavingsEntry => ({
  name: e.id,
  ...e,
});

const expense: Expense = { id: 'e', name: 'PC', icon: '🖥️', color: '#000', archived: false };
const monitor: Part = {
  id: 'mon',
  expenseId: 'e',
  name: 'Monitor',
  kind: 'one_time',
  isPlanned: true,
  price: 1_500_000,
  paymentMode: 'full',
};
const keyboard: Part = { ...monitor, id: 'kb', name: 'Keyboard', price: 500_000 };

const ctxOf = (
  savings: Partial<SavingsContext>,
  extra: Partial<ExpensesContext> = {}
): ExpensesContext & { savings: SavingsContext } => ({
  expenses: [expense],
  parts: [monitor, keyboard],
  plans: [],
  payments: [],
  ...extra,
  savings: { goals: [], schedules: [], overrides: [], entries: [], ...savings },
});

describe('savings goals', () => {
  it('counts automatic deposits as dates pass, stops at the target, and forecasts the rest', () => {
    const g = goal({ id: 'g', targetAmount: 1_000_000, targetDate: '2027-06-30' });
    const ctx = ctxOf({ goals: [g], schedules: [schedule({ id: 's', goalId: 'g', amount: 300_000, recurrence: monthly('2026-09-01') })] });
    const { flows, summary } = savingsGoalData(g, ctx.savings, ctx, TODAY, 12);

    // Sep 10, Oct 10, Nov 10 have passed: 9,000 saved
    expect(summary.saved).toBe(900_000);
    expect(summary.balance).toBe(900_000);
    expect(summary.status).toBe('active');
    expect(summary.progress).toBeCloseTo(0.9);
    // Dec 10 only needs 1,000 more: cut short, then nothing after it
    const upcoming = flows.filter((f) => f.upcoming);
    expect(upcoming).toHaveLength(1);
    expect(upcoming[0]).toMatchObject({ date: '2026-12-10', amount: 100_000, capped: true });
    expect(summary.projectedReachDate).toBe('2026-12-10');
    expect(summary.targetDateStatus).toBe('on_track');
    expect(summary.milestones.map((m) => [m.percent, m.date, m.projected])).toEqual([
      [25, '2026-09-10', false],
      [50, '2026-10-10', false],
      [75, '2026-11-10', false],
      [100, '2026-12-10', true],
    ]);
  });

  it('is reached once the balance gets to the target, and resumes deposits after money comes out', () => {
    const g = goal({ id: 'g', targetAmount: 600_000 });
    const ctx = ctxOf({
      goals: [g],
      schedules: [schedule({ id: 's', goalId: 'g', amount: 300_000, recurrence: monthly('2026-09-01') })],
      entries: [entry({ id: 'w', goalId: 'g', type: 'withdrawal', date: '2026-11-20', amount: 200_000 })],
    });
    const { flows, summary } = savingsGoalData(g, ctx.savings, ctx, TODAY, 12);
    // Sep + Oct reach 6,000; Nov is not needed; after taking 2,000 out, Dec refills it
    expect(flows.filter((f) => f.origin === 'schedule').map((f) => [f.date, f.amount])).toEqual([
      ['2026-09-10', 300_000],
      ['2026-10-10', 300_000],
      ['2026-12-10', 200_000],
    ]);
    expect(summary.balance).toBe(400_000);
    expect(summary.status).toBe('active');
    expect(summary.projectedReachDate).toBe('2026-12-10');

    const reachedCtx = ctxOf({ goals: [g], schedules: ctx.savings.schedules });
    const reached = savingsGoalData(g, reachedCtx.savings, reachedCtx, TODAY, 12).summary;
    expect(reached.status).toBe('reached');
    expect(reached.reachedDate).toBe('2026-10-10');
  });

  it('takes its target from linked parts and follows their prices', () => {
    const g = goal({ id: 'g', targetSource: 'parts', expenseId: 'e', partIds: ['mon', 'kb'] });
    const ctx = ctxOf({ goals: [g] });
    expect(savingsGoalData(g, ctx.savings, ctx, TODAY, 12).summary.target).toBe(2_000_000);
    const pricier = ctxOf({ goals: [g] }, { parts: [{ ...monitor, price: 1_800_000 }, keyboard] });
    expect(savingsGoalData(g, pricier.savings, pricier, TODAY, 12).summary.target).toBe(2_300_000);
  });

  it('tracks an ongoing fund: no target, deposits never stop, money out lowers the balance', () => {
    const g = goal({ id: 'g', kind: 'open' });
    const ctx = ctxOf({
      goals: [g],
      schedules: [schedule({ id: 's', goalId: 'g', amount: 100_000, recurrence: monthly('2026-06-01') })],
      entries: [
        entry({ id: 'd', goalId: 'g', type: 'deposit', date: '2026-06-01', amount: 2_000_000 }),
        entry({ id: 'sp', goalId: 'g', type: 'spend', date: '2026-10-15', amount: 500_000 }),
        entry({ id: 'w', goalId: 'g', type: 'withdrawal', date: '2026-12-01', amount: 100_000 }),
      ],
    });
    const { summary } = savingsGoalData(g, ctx.savings, ctx, TODAY, 3);
    // 20,000 + 6 × 1,000 (Jun–Nov) − 5,000 − 1,000
    expect(summary.balance).toBe(2_000_000);
    expect(summary.target).toBeNull();
    expect(summary.progress).toBeNull();
    expect(summary.milestones).toEqual([]);
    expect(summary.thisMonth).toBe(-100_000);
    expect(summary.spentSoFar).toBe(500_000);
    expect(summary.withdrawnSoFar).toBe(100_000);
    expect(summary.scheduledPerMonth).toBe(100_000);
    expect(summary.nextDepositDate).toBe('2026-12-10');
  });

  it('stops automatic deposits once a goal is finished, and counts payments made from it', () => {
    const g = goal({ id: 'g', targetAmount: 900_000, completedAt: '2026-11-15', outcome: 'bought_early' });
    const pay: Payment = { id: 'p', date: '2026-11-15', amount: 600_000, targetType: 'part', targetId: 'mon', savingsGoalId: 'g' };
    const ctx = ctxOf(
      { goals: [g], schedules: [schedule({ id: 's', goalId: 'g', amount: 300_000, recurrence: monthly('2026-09-01') })] },
      { payments: [pay] }
    );
    const { flows, summary } = savingsGoalData(g, ctx.savings, ctx, TODAY, 12);
    expect(flows.map((f) => [f.origin, f.date, f.amount])).toEqual([
      ['schedule', '2026-09-10', 300_000],
      ['schedule', '2026-10-10', 300_000],
      ['schedule', '2026-11-10', 300_000],
      ['payment', '2026-11-15', 600_000],
    ]);
    expect(summary.status).toBe('completed');
    expect(summary.saved).toBe(900_000); // what it held when it finished
    expect(summary.balance).toBe(300_000); // left over
    // The chart ends where it finished, at what it held then: the purchase isn't drawn as a drop
    expect(summary.series.map((p) => [p.date, p.saved])).toEqual([
      ['2026-09-10', 300_000],
      ['2026-10-10', 600_000],
      ['2026-11-10', 900_000],
      ['2026-11-15', 900_000],
    ]);
  });
});

describe('savings in projections', () => {
  const proj: Projection = {
    id: 'pr',
    name: 'P',
    startDate: '2026-12-01',
    endDate: '2027-01-31',
    includeExpenseDues: true,
    includeIncome: false,
    includeSavings: true,
    startSources: [{ label: 'Bank', amount: 5_000_000 }],
  };
  const g = goal({ id: 'g', kind: 'open' });
  const ctx = ctxOf({
    goals: [g],
    schedules: [schedule({ id: 's', goalId: 'g', amount: 100_000, recurrence: monthly('2026-06-01') })],
    entries: [
      entry({ id: 'w', goalId: 'g', type: 'withdrawal', date: '2026-12-20', amount: 50_000 }),
      entry({ id: 'sp', goalId: 'g', type: 'spend', date: '2026-12-21', amount: 70_000 }),
    ],
  });
  const run = (p: Projection, exclusions: LinkedExclusion[] = [], c: ExpensesContext = ctx) =>
    runProjection(p, [], [], exclusions, [], c, settings, TODAY);

  it('takes deposits out, brings withdrawals back, and ignores spending straight from savings', () => {
    const rows = run(proj).rows.filter((r) => r.source === 'linked_savings');
    expect(rows.map((r) => [r.effectiveDate, r.type, r.effectiveAmount])).toEqual([
      ['2026-12-10', 'minus', 100_000],
      ['2026-12-20', 'add', 50_000],
      ['2027-01-10', 'minus', 100_000],
    ]);
    expect(run(proj).summary.endBalance).toBe(5_000_000 - 150_000);
  });

  it('is off unless the projection includes savings, and respects exclusions', () => {
    expect(run({ ...proj, includeSavings: false }).rows).toHaveLength(0);
    const excluded = run(proj, [{ projectionId: 'pr', sourceType: 'savings_schedule', sourceId: 's', occurrenceDate: '2026-12-10' }]);
    const row = excluded.rows.find((r) => r.effectiveDate === '2026-12-10')!;
    expect(row.excluded).toBe(true);
    expect(excluded.summary.endBalance).toBe(5_000_000 - 50_000);
  });

  it('does not deduct a down payment paid from savings a second time', () => {
    const plan: InstallmentPlan = {
      id: 'pl',
      expenseId: 'e',
      name: 'Plan',
      partAllocations: [{ partId: 'mon', amount: 1_500_000 }],
      principal: 1_500_000,
      downPayment: 300_000,
      downPaymentDate: '2026-12-05',
      interestMode: 'none',
      interestValue: 0,
      fees: 0,
      feesSpread: 'all_dues',
      termCount: 6,
      frequency: 'monthly',
      firstDueDate: '2027-02-05',
      weekendRule: 'none',
      charges: [],
    };
    const pay: Payment = { id: 'dp', date: '2026-12-05', amount: 300_000, targetType: 'plan_due', targetId: 'pl:0', savingsGoalId: 'g' };
    const c = ctxOf({ goals: [g] }, { plans: [plan], parts: [{ ...monitor, isPlanned: false, paymentMode: 'installment' }], payments: [pay] });
    const dueRow = run(proj, [], c).rows.find((r) => r.source === 'linked_plan_due')!;
    expect(dueRow.paid).toBe(true);
    expect(dueRow.effectiveAmount).toBe(0);
    expect(dueRow.note).toMatch(/paid from savings/);
    // Without savings in the projection, the payment is a normal outflow
    expect(run({ ...proj, includeSavings: false }, [], c).rows.find((r) => r.source === 'linked_plan_due')!.effectiveAmount).toBe(300_000);
  });
});

describe('can I afford it', () => {
  const proj: Projection = {
    id: 'pr',
    name: 'P',
    startDate: '2026-12-01',
    endDate: '2027-03-31',
    includeExpenseDues: true,
    includeIncome: false,
    includeSavings: true,
    startSources: [{ label: 'Bank', amount: 3_000_000 }],
  };
  const g = goal({ id: 'g', targetSource: 'parts', expenseId: 'e', partIds: ['mon'] });
  const savingsCtx = ctxOf({
    goals: [g],
    schedules: [schedule({ id: 's', goalId: 'g', amount: 300_000, recurrence: monthly('2026-09-01') })],
  });
  const check = (purchases: Parameters<typeof checkAffordability>[7], useSavings = true, p = proj) =>
    checkAffordability(p, [], [], [], [], savingsCtx, settings, purchases, useSavings, TODAY);

  it('tests several purchases on their own dates and returns both timelines', () => {
    const res = check(
      [
        { label: 'Keyboard', date: '2026-12-15', amount: 500_000, partId: 'kb' },
        { label: 'Other', date: '2027-01-15', amount: 1_000_000 },
      ],
      false
    );
    expect(res.date).toBe('2026-12-15');
    expect(res.amount).toBe(1_500_000);
    expect(res.totalFromSavings).toBe(0);
    const at = (d: string) => res.timeline.find((t) => t.date === d)!;
    expect(at('2026-12-14').withPurchases).toBe(at('2026-12-14').baseline);
    expect(at('2026-12-15').baseline - at('2026-12-15').withPurchases).toBe(500_000);
    expect(at('2027-01-15').baseline - at('2027-01-15').withPurchases).toBe(1_500_000);
  });

  it('pays linked parts from what the goal will hold on the date, and stops saving after the purchase', () => {
    // By Jan 20: Sep–Jan = 5 × 3,000 = 15,000 saved: the monitor is fully covered
    const res = check([{ label: 'Monitor', date: '2027-01-20', amount: 1_500_000, partId: 'mon' }]);
    expect(res.savingsCounted).toBe(true);
    expect(res.purchases[0]).toMatchObject({ fromSavings: 1_500_000, fromCash: 0, goalId: 'g' });
    // Once the monitor is bought the goal stops saving, so no later deposits leave the balance
    expect(res.endBalance).toBeGreaterThanOrEqual(res.baselineEndBalance);

    // Earlier, only part of it is saved: the rest comes from the balance
    const early = check([{ label: 'Monitor', date: '2026-12-15', amount: 1_500_000, partId: 'mon' }]);
    expect(early.purchases[0]).toMatchObject({ fromSavings: 1_200_000, fromCash: 300_000 });
  });

  it('pays the full price from the balance when savings are off or not in the projection', () => {
    expect(check([{ label: 'Monitor', date: '2027-01-20', amount: 1_500_000, partId: 'mon' }], false).totalFromCash).toBe(1_500_000);
    const res = check([{ label: 'Monitor', date: '2027-01-20', amount: 1_500_000, partId: 'mon' }], true, { ...proj, includeSavings: false });
    expect(res.savingsCounted).toBe(false);
    expect(res.totalFromCash).toBe(1_500_000);
  });
});

describe('mark as bought', () => {
  const g = goal({ id: 'g', targetSource: 'parts', expenseId: 'e', partIds: ['mon', 'kb'] });
  const ctx = ctxOf({
    goals: [g],
    schedules: [schedule({ id: 's', goalId: 'g', amount: 500_000, recurrence: monthly('2026-09-01') })],
  });

  it('pays in full: savings first, cash for the rest, and finishes the goal as bought early', () => {
    // 3 × 5,000 = 15,000 saved of 20,000
    const res = planSavingsPurchase(g, { date: TODAY, mode: 'full' }, ctx.savings, ctx, TODAY);
    expect(res.fromSavings).toBe(1_500_000);
    expect(res.fromCash).toBe(500_000);
    expect(res.partUpdates.every((p) => !p.isPlanned && p.paymentMode === 'full')).toBe(true);
    expect(res.payments.map((p) => [p.targetId, p.amount, p.savingsGoalId ?? null])).toEqual([
      ['mon', 1_500_000, 'g'],
      ['kb', 500_000, null],
    ]);
    expect(res.goalUpdate).toMatchObject({ completedAt: TODAY, outcome: 'bought_early', targetAmount: 2_000_000 });
  });

  it('counts as reached when the full target was saved', () => {
    const res = planSavingsPurchase(g, { date: '2027-01-15', mode: 'full' }, ctx.savings, ctx, TODAY);
    expect(res.fromCash).toBe(0);
    expect(res.goalUpdate.outcome).toBe('reached');
  });

  it('finances with savings as the down payment', () => {
    const plan = {
      name: 'Plan',
      partAllocations: [
        { partId: 'mon', amount: 1_500_000 },
        { partId: 'kb', amount: 500_000 },
      ],
      principal: 2_000_000,
      downPayment: 1_800_000,
      interestMode: 'none' as const,
      interestValue: 0,
      fees: 0,
      feesSpread: 'all_dues' as const,
      termCount: 3,
      frequency: 'monthly' as const,
      firstDueDate: '2027-01-05',
      weekendRule: 'none' as const,
    };
    const res = planSavingsPurchase(g, { date: TODAY, mode: 'plan', plan }, ctx.savings, ctx, TODAY);
    expect(res.downPaymentFromSavings).toBe(1_500_000);
    expect(res.goalUpdate.outcome).toBe('financed');
    expect(() =>
      planSavingsPurchase(g, { date: TODAY, mode: 'plan', plan: { ...plan, partAllocations: [plan.partAllocations[0]] } }, ctx.savings, ctx, TODAY)
    ).toThrow(/exactly/);
  });

  it('refuses a finished goal', () => {
    expect(() =>
      planSavingsPurchase({ ...g, completedAt: TODAY, outcome: 'closed' }, { date: TODAY, mode: 'full' }, ctx.savings, ctx, TODAY)
    ).toThrow(/already finished/);
  });

  it('builds flows only up to the requested date', () => {
    expect(buildSavingsFlows(g, ctx.savings, ctx, TODAY, '2026-10-31')).toHaveLength(2);
  });
});
