import { describe, expect, it } from 'vitest';
import {
  adjustWeekend,
  allocateAdvances,
  allocateFinancingCost,
  buildSchedule,
  checkpointRowName,
  expand,
  getCutoffPeriods,
  getPaidDaysLate,
  getPaidOnDate,
  normalizeRecurrence,
  partAlreadyPaidPayments,
  partKindChangeProblem,
  planAlreadyPaidPayments,
  planTermShrinkProblem,
  releaseSeriesValues,
  runProjection,
  startTotalOf,
  summarizeExpense,
} from '@shared/domain';
import { createSeedState } from '@shared/seed';
import type {
  Expense,
  InstallmentAdvance,
  InstallmentPlan,
  Part,
  Payment,
  Projection,
  RecurrenceRule,
} from '@shared/types';

const rule = (r: Partial<RecurrenceRule>): RecurrenceRule => ({
  freq: 'once',
  interval: 1,
  startDate: '2026-01-01',
  weekendRule: 'none',
  ...r,
});

describe('weekend adjustment', () => {
  it('moves Saturday and Sunday to the Monday after (default rule)', () => {
    expect(adjustWeekend('2026-10-10', 'next_business_day')).toBe('2026-10-12'); // Sat → Mon
    expect(adjustWeekend('2026-10-25', 'next_business_day')).toBe('2026-10-26'); // Sun → Mon
    expect(adjustWeekend('2026-11-24', 'next_business_day')).toBe('2026-11-24'); // Tue unchanged
  });

  it('supports Friday before and no adjustment', () => {
    expect(adjustWeekend('2026-10-25', 'previous_business_day')).toBe('2026-10-23');
    expect(adjustWeekend('2026-10-25', 'none')).toBe('2026-10-25');
  });
});

describe('recurrence expansion', () => {
  it('semi-monthly 10th & 25th, keeping the original date as the key', () => {
    const occ = expand(
      rule({ freq: 'semi_monthly', byMonthDays: [10, 25], startDate: '2026-10-01', weekendRule: 'next_business_day' }),
      '2026-10-01',
      '2026-11-30'
    );
    expect(occ).toEqual([
      { originalDate: '2026-10-10', effectiveDate: '2026-10-12' },
      { originalDate: '2026-10-25', effectiveDate: '2026-10-26' },
      { originalDate: '2026-11-10', effectiveDate: '2026-11-10' },
      { originalDate: '2026-11-25', effectiveDate: '2026-11-25' },
    ]);
  });

  it('clamps day 31 / last day to short months', () => {
    const occ = expand(
      rule({ freq: 'monthly', byMonthDays: [31], startDate: '2027-01-01' }),
      '2027-01-01',
      '2027-03-31'
    );
    expect(occ.map((o) => o.originalDate)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('respects count and end date', () => {
    expect(expand(rule({ freq: 'weekly', count: 3 }), '2026-01-01', '2026-12-31')).toHaveLength(3);
    expect(
      expand(rule({ freq: 'monthly', endDate: '2026-03-15' }), '2026-01-01', '2026-12-31').map(
        (o) => o.originalDate
      )
    ).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
  });

  it('custom: produces exactly the picked dates, sorted and de-duplicated, within the window', () => {
    const r = rule({
      freq: 'custom',
      startDate: '2026-11-03',
      dates: ['2026-12-19', '2026-11-03', '2026-11-28', '2026-11-28', '2027-02-01'],
    });
    expect(expand(r, '2026-11-01', '2026-12-31').map((o) => o.originalDate)).toEqual([
      '2026-11-03',
      '2026-11-28',
      '2026-12-19',
    ]);
  });

  it('legacy biweekly normalizes to weekly × 2 with identical dates', () => {
    const legacy = rule({ freq: 'biweekly', startDate: '2026-11-06' });
    const norm = normalizeRecurrence(legacy);
    expect(norm.freq).toBe('weekly');
    expect(norm.interval).toBe(2);
    expect(expand(norm, '2026-11-01', '2027-03-01')).toEqual(expand(legacy, '2026-11-01', '2027-03-01'));
  });
});

describe('cutoff periods', () => {
  it('starts each period on the actual (weekend-adjusted) payday', () => {
    // 2026-10-10 is a Saturday → paid Monday the 12th; 2026-10-25 is a Sunday → Monday the 26th
    const periods = getCutoffPeriods('2026-10-12', '2026-11-09', [10, 25], 'next_business_day');
    expect(periods.map((p) => [p.startDate, p.endDate])).toEqual([
      ['2026-10-12', '2026-10-25'],
      ['2026-10-26', '2026-11-09'],
    ]);
  });

  it('includes the last cutoff of a projection that ends in December', () => {
    const periods = getCutoffPeriods('2026-12-01', '2026-12-31', [10, 25], 'none');
    expect(periods.map((p) => [p.startDate, p.endDate])).toEqual([
      ['2026-11-25', '2026-12-09'],
      ['2026-12-10', '2026-12-24'],
      ['2026-12-25', '2027-01-09'],
    ]);
  });
});

const basePlan = (p: Partial<InstallmentPlan>): InstallmentPlan => ({
  id: 'plan',
  expenseId: 'exp',
  name: 'Plan',
  partAllocations: [],
  principal: 0,
  downPayment: 0,
  interestMode: 'none',
  interestValue: 0,
  fees: 0,
  feesSpread: 'first_due',
  termCount: 12,
  frequency: 'monthly',
  firstDueDate: '2026-01-15',
  weekendRule: 'none',
  charges: [],
  ...p,
});

describe('installment schedule', () => {
  it('add-on rate: interest and fees are included in the total and dues sum exactly', () => {
    const plan = basePlan({
      principal: 6_300_000, // ₱63,000 (GPU + CPU)
      interestMode: 'add_on_rate',
      interestValue: 0.5,
      fees: 100_000,
      feesSpread: 'all_dues',
      partAllocations: [
        { partId: 'gpu', amount: 4_500_000 },
        { partId: 'cpu', amount: 1_800_000 },
      ],
    });
    const s = buildSchedule(plan, [], '2026-01-01');
    expect(s.totalInterest).toBe(378_000); // 63,000 × 0.5% × 12 = ₱3,780
    expect(s.totalFees).toBe(100_000);
    expect(s.totalPayable).toBe(6_300_000 + 378_000 + 100_000);
    expect(s.dues.reduce((sum, d) => sum + d.amount, 0)).toBe(s.totalPayable);
    // Rounding remainder lands on the last due only
    const amounts = new Set(s.dues.slice(0, -1).map((d) => d.amount));
    expect(amounts.size).toBe(1);
  });

  it('add-on rate is monthly: twice-a-month and weekly plans pay for the months they run', () => {
    const p = { principal: 1_200_000, interestMode: 'add_on_rate' as const, interestValue: 1 };
    // 12 months at 1% a month = 12% whatever the due frequency
    expect(buildSchedule(basePlan({ ...p, termCount: 12, frequency: 'monthly' })).totalInterest).toBe(144_000);
    expect(buildSchedule(basePlan({ ...p, termCount: 24, frequency: 'semi_monthly' })).totalInterest).toBe(144_000);
    expect(buildSchedule(basePlan({ ...p, termCount: 26, frequency: 'biweekly' })).totalInterest).toBe(144_000);
    expect(buildSchedule(basePlan({ ...p, termCount: 52, frequency: 'weekly' })).totalInterest).toBe(144_000);
  });

  it('from installment amount: derives interest from the monthly payment, after down payment', () => {
    const plan = basePlan({
      principal: 85_000_000,
      downPayment: 17_000_000,
      downPaymentDate: '2026-01-01',
      interestMode: 'from_installment_amount',
      installmentAmount: 2_350_000,
      termCount: 36,
    });
    const s = buildSchedule(plan, [], '2026-01-01');
    expect(s.totalInterest).toBe(2_350_000 * 36 - (85_000_000 - 17_000_000)); // ₱166,000
    expect(s.dues[0]).toMatchObject({ kind: 'down_payment', amount: 17_000_000, seq: 0 });
    expect(s.dues.filter((d) => d.kind === 'installment')).toHaveLength(36);
  });

  it('tracks paid / overdue status from payments', () => {
    const plan = basePlan({ principal: 1_200_000, termCount: 3 });
    const pays: Payment[] = [
      { id: 'p1', date: '2026-01-15', amount: 400_000, targetType: 'plan_due', targetId: 'plan:1' },
    ];
    const s = buildSchedule(plan, pays, '2026-03-01');
    expect(s.dues.map((d) => d.status)).toEqual(['paid', 'overdue', 'upcoming']);
    expect(s.totalPaid).toBe(400_000);
    expect(s.totalRemaining).toBe(800_000);
  });

  it('records when each due was paid in full, so late and early payments show', () => {
    const plan = basePlan({ principal: 1_200_000, termCount: 3 });
    const pays: Payment[] = [
      // #1: a day late
      { id: 'p1', date: '2026-01-16', amount: 400_000, targetType: 'plan_due', targetId: 'plan:1' },
      // #2: half early, the rest three days late: paid in full on the later date
      { id: 'p3', date: '2026-02-18', amount: 200_000, targetType: 'plan_due', targetId: 'plan:2' },
      { id: 'p2', date: '2026-02-10', amount: 200_000, targetType: 'plan_due', targetId: 'plan:2' },
      // #3: only partly paid
      { id: 'p4', date: '2026-03-01', amount: 100_000, targetType: 'plan_due', targetId: 'plan:3' },
    ];
    const s = buildSchedule(plan, pays, '2026-03-05');
    expect(s.dues.map((d) => d.paidOn)).toEqual(['2026-01-16', '2026-02-18', undefined]);
    expect(s.dues.map((d) => getPaidDaysLate(d.dueDate, d.paidOn))).toEqual([1, 3, null]);
    expect(getPaidDaysLate('2026-04-15', '2026-04-12')).toBe(-3);
    expect(getPaidDaysLate('2026-04-15', '2026-04-15')).toBe(0);
  });

  it('paid-on date is the payment that completes the due, counting oldest first', () => {
    const pays: Payment[] = [
      { id: 'b', date: '2026-01-20', amount: 300, targetType: 'plan_due', targetId: 'x' },
      { id: 'a', date: '2026-01-10', amount: 700, targetType: 'plan_due', targetId: 'x' },
      { id: 'c', date: '2026-01-25', amount: 50, targetType: 'plan_due', targetId: 'x' },
    ];
    expect(getPaidOnDate(pays, 1000)).toBe('2026-01-20');
    expect(getPaidOnDate(pays, 2000)).toBeUndefined();
    expect(getPaidOnDate(pays, 0)).toBeUndefined();
  });

  it('allocates financing cost across grouped parts proportionally, summing exactly', () => {
    const shares = allocateFinancingCost(
      basePlan({
        partAllocations: [
          { partId: 'a', amount: 1 },
          { partId: 'b', amount: 1 },
          { partId: 'c', amount: 1 },
        ],
      }),
      100
    );
    expect(shares.a + shares.b + shares.c).toBe(100);
  });
});

describe('expense summary', () => {
  it('paid so far equals the sum of the expense payments, and planned is kept separate', () => {
    const state = createSeedState('2026-11-24');
    for (const exp of state.expenses) {
      const s = summarizeExpense(exp, state.parts, state.plans, state.payments, state.settings, '2026-11-24');
      const ids = new Set(s.partSummaries.map((p) => p.part.id));
      expect(s.trueTotal).toBe(s.paidSoFar + s.remainingCommitted);
      expect(s.plannedEstimated).toBe(
        state.parts.filter((p) => ids.has(p.id) && p.isPlanned).reduce((sum, p) => sum + p.price, 0)
      );
    }
    const pc = summarizeExpense(
      state.expenses.find((e) => e.id === 'exp_pc')!,
      state.parts,
      state.plans,
      state.payments,
      state.settings,
      '2026-11-24'
    );
    expect(pc.costOfFinancing).toBe(378_000 + 100_000 + 50_000); // interest + fee + late fee
  });

  it('counts the share of a part a plan does not cover, and cash paid toward it', () => {
    const exp: Expense = { id: 'e', name: 'Phone', icon: '📱', color: '#000', archived: false };
    const part: Part = {
      id: 'ph',
      expenseId: 'e',
      name: 'Phone',
      kind: 'one_time',
      isPlanned: false,
      price: 100_000,
      paymentMode: 'installment',
    };
    // 60,000 financed, 40,000 to pay in cash
    const plan = basePlan({
      id: 'pl',
      expenseId: 'e',
      principal: 60_000,
      termCount: 3,
      firstDueDate: '2027-01-15',
      partAllocations: [{ partId: 'ph', amount: 60_000 }],
    });
    const settings = { upcomingHorizonMonths: 12 };
    const before = summarizeExpense(exp, [part], [plan], [], settings, '2026-12-01');
    expect(before.partSummaries[0].remaining).toBe(100_000);
    expect(before.remainingCommitted).toBe(100_000);

    const cash: Payment = { id: 'c', date: '2026-12-01', amount: 40_000, targetType: 'part', targetId: 'ph' };
    const after = summarizeExpense(exp, [part], [plan], [cash], settings, '2026-12-01');
    expect(after.partSummaries[0].paid).toBe(40_000);
    expect(after.partSummaries[0].remaining).toBe(60_000); // the plan still owes all of its dues
    expect(after.remainingCommitted).toBe(60_000);
    expect(after.trueTotal).toBe(100_000);
  });

  it("gives a recurring part's next due by its scheduled date, before the weekend shift", () => {
    const exp: Expense = { id: 'e', name: 'Gym', icon: '🏋️', color: '#000', archived: false };
    const fee: Part = {
      id: 'gym',
      expenseId: 'e',
      name: 'Membership',
      kind: 'recurring',
      isPlanned: false,
      price: 1_500,
      paymentMode: null,
      // Nov 15, 2026 is a Sunday → due Monday Nov 16
      recurrence: { freq: 'monthly', interval: 1, startDate: '2026-11-15', weekendRule: 'next_business_day' },
    };
    const s = summarizeExpense(exp, [fee], [], [], { upcomingHorizonMonths: 12 }, '2026-11-10');
    expect(s.partSummaries[0].nextDueDate).toBe('2026-11-16');
    expect(s.partSummaries[0].nextDueOccurrenceDate).toBe('2026-11-15');
  });

  it('cumulative chart: overdue dues, a due today and plan charges are all still owed', () => {
    const exp: Expense = { id: 'e', name: 'Laptop', icon: 'i:laptop', color: '#000', archived: false };
    const part: Part = { id: 'lp', expenseId: 'e', name: 'Laptop', kind: 'one_time', isPlanned: false, price: 30_000, paymentMode: 'installment' };
    // Dues on Nov 1 (paid), Dec 1 (overdue), Jan 1 (today), Feb 1 (later); a charge on Dec 5
    const plan = basePlan({
      id: 'pl',
      expenseId: 'e',
      principal: 40_000,
      termCount: 4,
      firstDueDate: '2026-11-01',
      partAllocations: [{ partId: 'lp', amount: 30_000 }],
      charges: [{ id: 'ch', date: '2026-12-05', amount: 2_500, reason: 'Late fee' }],
    });
    const paid: Payment = { id: 'p1', date: '2026-11-01', amount: 10_000, targetType: 'plan_due', targetId: 'pl:1' };
    const s = summarizeExpense(exp, [part], [plan], [paid], { upcomingHorizonMonths: 12 }, '2027-01-01');

    const today = s.cumulativeSeries.find((pt) => pt.date === '2027-01-01')!;
    expect(today.paidCumulative).toBe(10_000);
    // Paid 10,000 + overdue Dec 1 (10,000) + late fee (2,500) + due today (10,000)
    expect(today.projectedCumulative).toBe(32_500);
    const last = s.cumulativeSeries[s.cumulativeSeries.length - 1];
    expect(last.projectedCumulative).toBe(s.paidSoFar + s.remainingCommitted);
    expect(last.projectedCumulative).toBe(42_500);
  });
});

describe('expense edit guards', () => {
  const part: Part = { id: 'p', expenseId: 'e', name: 'Insurance', kind: 'recurring', isPlanned: false, price: 1_000, paymentMode: null };
  const paid: Payment = { id: 'x', date: '2026-01-01', amount: 1_000, targetType: 'recurring_occurrence', targetId: 'p' };

  it('refuses to switch a part kind when payments were logged for the old kind', () => {
    expect(partKindChangeProblem(part, 'one_time', [], [paid])).toMatch(/payments logged/);
    expect(partKindChangeProblem(part, 'one_time', [], [])).toBeNull();
    expect(partKindChangeProblem(part, 'recurring', [], [paid])).toBeNull();
  });

  it('refuses to make a part on an installment plan recurring', () => {
    const oneTime: Part = { ...part, kind: 'one_time', paymentMode: 'installment' };
    const plan = basePlan({ partAllocations: [{ partId: 'p', amount: 1_000 }] });
    expect(partKindChangeProblem(oneTime, 'recurring', [plan], [])).toMatch(/installment plan/);
  });

  it('refuses to drop installments that already have payments', () => {
    const plan = basePlan({ id: 'pl', termCount: 12 });
    const pay = (seq: number): Payment => ({ id: `p${seq}`, date: '2026-01-01', amount: 1, targetType: 'plan_due', targetId: `pl:${seq}` });
    expect(planTermShrinkProblem(plan, 6, [pay(1), pay(8)])).toMatch(/#8/);
    expect(planTermShrinkProblem(plan, 8, [pay(1), pay(8)])).toBeNull();
    expect(planTermShrinkProblem(plan, 24, [pay(12)])).toBeNull();
  });
});

describe('projection engine', () => {
  const exp: Expense = { id: 'e', name: 'Car', icon: '🚗', color: '#000', archived: false };
  const part: Part = {
    id: 'unit',
    expenseId: 'e',
    name: 'Unit',
    kind: 'one_time',
    isPlanned: false,
    price: 300_000,
    paymentMode: 'installment',
  };
  const plan = basePlan({
    id: 'pl',
    expenseId: 'e',
    principal: 300_000,
    termCount: 3,
    firstDueDate: '2026-11-15',
    partAllocations: [{ partId: 'unit', amount: 300_000 }],
  });
  const proj: Projection = {
    id: 'pr',
    name: 'P',
    startDate: '2026-12-01',
    endDate: '2027-01-31',
    includeExpenseDues: true,
    includeIncome: false,
    includeSavings: false,
    startSources: [{ label: 'Starting balance', amount: 1_000_000 }],
  };
  const settings = { cutoffDays: [10, 25], defaultWeekendRule: 'next_business_day' as const };

  const run = (payments: Payment[], today = '2026-12-01') =>
    runProjection(proj, [], [], [], [], { expenses: [exp], parts: [part], plans: [plan], payments }, settings, today);

  it('carries an unpaid overdue due into the projection start instead of dropping it', () => {
    // Due #1 (Nov 15) is before the projection and unpaid → must still be deducted
    const r = run([]);
    const carried = r.rows.find((x) => x.linkedSourceId === 'pl:1')!;
    expect(carried.effectiveDate).toBe('2026-12-01');
    expect(carried.name).toContain('overdue');
    expect(r.summary.endBalance).toBe(1_000_000 - 300_000);
  });

  it('does not deduct a due again when it was paid before the projection started', () => {
    // Due #2 (Dec 15) paid early on Nov 30: already reflected in the start balance
    const r = run([
      { id: 'a', date: '2026-11-15', amount: 100_000, targetType: 'plan_due', targetId: 'pl:1' },
      { id: 'b', date: '2026-11-30', amount: 100_000, targetType: 'plan_due', targetId: 'pl:2' },
    ]);
    const early = r.rows.find((x) => x.linkedSourceId === 'pl:2')!;
    expect(early.effectiveAmount).toBe(0);
    expect(early.skipped).toBe(true);
    expect(r.summary.endBalance).toBe(1_000_000 - 100_000); // only due #3
  });

  it('deducts only what was paid inside the range for a due paid partly before the start', () => {
    // Due #1 paid; due #2 (Dec 15) paid 40,000 on Nov 30 (in the start balance) and 60,000 on Dec 10
    const r = run([
      { id: 'a', date: '2026-11-15', amount: 100_000, targetType: 'plan_due', targetId: 'pl:1' },
      { id: 'b', date: '2026-11-30', amount: 40_000, targetType: 'plan_due', targetId: 'pl:2' },
      { id: 'c', date: '2026-12-10', amount: 60_000, targetType: 'plan_due', targetId: 'pl:2' },
    ]);
    const due2 = r.rows.find((x) => x.linkedSourceId === 'pl:2')!;
    expect(due2.effectiveDate).toBe('2026-12-10');
    expect(due2.effectiveAmount).toBe(60_000);
    expect(r.summary.endBalance).toBe(1_000_000 - 60_000 - 100_000);
  });

  it('keeps a partial payment made during the projection in the balance', () => {
    // Due #2 (Dec 15): 30,000 paid on Dec 5, 70,000 still owed. Both leave the balance.
    const r = run([
      { id: 'a', date: '2026-11-15', amount: 100_000, targetType: 'plan_due', targetId: 'pl:1' },
      { id: 'b', date: '2026-12-05', amount: 30_000, targetType: 'plan_due', targetId: 'pl:2' },
    ]);
    const due2 = r.rows.find((x) => x.linkedSourceId === 'pl:2')!;
    expect(due2.effectiveAmount).toBe(100_000);
    expect(r.summary.endBalance).toBe(1_000_000 - 100_000 - 100_000);
  });

  it('writes amounts in row notes in the chosen currency', () => {
    const payments: Payment[] = [
      { id: 'a', date: '2026-11-15', amount: 100_000, targetType: 'plan_due', targetId: 'pl:1' },
      { id: 'b', date: '2026-12-05', amount: 30_000, targetType: 'plan_due', targetId: 'pl:2' },
    ];
    const usd = { ...settings, currencyCode: 'USD', locale: 'en-US', dateFormat: 'yyyy-MM-dd' };
    const r = runProjection(proj, [], [], [], [], { expenses: [exp], parts: [part], plans: [plan], payments }, usd, '2026-12-01');
    expect(r.rows.find((x) => x.linkedSourceId === 'pl:2')!.note).toBe('Partially paid: $300.00');
  });

  it('honours exclusions keyed by the original due date', () => {
    const r = runProjection(
      proj,
      [],
      [],
      [{ projectionId: 'pr', sourceType: 'plan_due', sourceId: 'pl:3', occurrenceDate: '2027-01-15' }],
      [],
      { expenses: [exp], parts: [part], plans: [plan], payments: [] },
      settings,
      '2026-12-01'
    );
    expect(r.rows.find((x) => x.linkedSourceId === 'pl:3')!.excluded).toBe(true);
    expect(r.summary.endBalance).toBe(1_000_000 - 200_000);
  });

  it('applies balance checkpoints as adjustments', () => {
    const r = runProjection(
      { ...proj, includeExpenseDues: false },
      [],
      [],
      [],
      [{ id: 'cp', projectionId: 'pr', date: '2026-12-10', actualBalance: 900_000 }],
      { expenses: [], parts: [], plans: [], payments: [] },
      settings,
      '2026-12-01'
    );
    const adj = r.rows.find((x) => x.type === 'adjustment')!;
    expect(adj.effectiveAmount).toBe(-100_000);
    expect(r.summary.endBalance).toBe(900_000);
  });

  it('titles a checkpoint row by its sources and keeps the note as the subtitle', () => {
    const r = runProjection(
      { ...proj, includeExpenseDues: false },
      [],
      [],
      [],
      [{
        id: 'cp',
        projectionId: 'pr',
        date: '2026-12-10',
        actualBalance: 900_000,
        note: 'After payday',
        sources: [{ name: 'Cash', amount: 100_000 }, { name: 'BPI', amount: 800_000 }],
      }],
      { expenses: [], parts: [], plans: [], payments: [] },
      settings,
      '2026-12-01'
    );
    const adj = r.rows.find((x) => x.type === 'adjustment')!;
    expect(adj.name).toBe('Balance checkpoint (Cash + BPI)');
    expect(adj.note).toBe('After payday');
  });

  it('lets the last-entered checkpoint on a day set the balance, whatever its sources are called', () => {
    const r = runProjection(
      { ...proj, includeExpenseDues: false },
      [],
      [],
      [],
      [
        { id: 'cp1', projectionId: 'pr', date: '2026-12-10', actualBalance: 100_000, sources: [{ name: 'Zeta', amount: 50_000 }, { name: 'Bank', amount: 50_000 }] },
        { id: 'cp2', projectionId: 'pr', date: '2026-12-10', actualBalance: 700_000, sources: [{ name: 'Alpha', amount: 600_000 }, { amount: 100_000 }] },
      ],
      { expenses: [], parts: [], plans: [], payments: [] },
      settings,
      '2026-12-01'
    );
    expect(r.rows.filter((x) => x.type === 'adjustment').map((x) => x.checkpointId)).toEqual(['cp1', 'cp2']);
    expect(r.summary.endBalance).toBe(700_000);
  });

  it('names checkpoint rows from their sources', () => {
    expect(checkpointRowName({})).toBe('Balance checkpoint');
    expect(checkpointRowName({ sources: [{ name: 'Cash', amount: 1 }] })).toBe('Balance checkpoint');
    expect(checkpointRowName({ sources: [{ amount: 1 }, { amount: 2 }, { name: '  ', amount: 3 }] })).toBe(
      'Balance checkpoint (3 sources)'
    );
    expect(
      checkpointRowName({ sources: [{ name: 'Cash', amount: 1 }, { amount: 2 }, { name: 'GCash', amount: 3 }] })
    ).toBe('Balance checkpoint (Cash + GCash + 1 more)');
    // At most three names; the rest, named or not, are counted
    const named = (...n: string[]) => n.map((name) => ({ name, amount: 1 }));
    expect(checkpointRowName({ sources: named('Cash', 'BPI', 'GCash') })).toBe('Balance checkpoint (Cash + BPI + GCash)');
    expect(checkpointRowName({ sources: [...named('Cash', 'BPI', 'GCash', 'Maya', 'Coins'), { amount: 1 }] })).toBe(
      'Balance checkpoint (Cash + BPI + GCash + 3 more)'
    );
  });

  it('takes the lowest point from end-of-day balances, not a dip within a day', () => {
    const once = (date: string) => ({ freq: 'once' as const, interval: 1, startDate: date, weekendRule: 'none' as const });
    const r = runProjection(
      { ...proj, includeExpenseDues: false },
      [
        { id: 'bill', projectionId: 'pr', type: 'minus', name: 'Bill', amount: 950_000, recurrence: once('2026-12-09') },
        { id: 'pay', projectionId: 'pr', type: 'minus', name: 'Later', amount: 20_000, recurrence: once('2026-12-12') },
      ],
      [],
      [],
      // The checkpoint says the day actually ended at 100,000 (above the 50,000 mid-day dip)
      [{ id: 'cp', projectionId: 'pr', date: '2026-12-09', actualBalance: 100_000 }],
      { expenses: [], parts: [], plans: [], payments: [] },
      settings,
      '2026-12-01'
    );
    expect(r.summary.lowestBalance).toBe(80_000);
    expect(r.summary.lowestBalanceDate).toBe('2026-12-12');
  });

  it('starts from the sum of all start sources', () => {
    const multi: Projection = {
      ...proj,
      includeExpenseDues: false,
      startSources: [
        { label: 'Bank', amount: 700_000 },
        { label: 'Cash', amount: 250_000 },
        { label: 'E-wallet', amount: 50_000 },
      ],
    };
    expect(startTotalOf(multi)).toBe(1_000_000);
    const r = runProjection(
      multi,
      [
        {
          id: 'rent',
          projectionId: 'pr',
          type: 'minus',
          name: 'Rent',
          amount: 300_000,
          recurrence: { freq: 'once', interval: 1, startDate: '2026-12-05', weekendRule: 'none' },
        },
      ],
      [],
      [],
      [],
      { expenses: [], parts: [], plans: [], payments: [] },
      settings,
      '2026-12-01'
    );
    expect(r.summary.startTotal).toBe(1_000_000);
    expect(r.timeline[0].total).toBe(1_000_000);
    expect(r.summary.endBalance).toBe(700_000);
  });
});

describe('installment advance payments', () => {
  const exp: Expense = { id: 'e', name: 'Switch', icon: '🎮', color: '#000', archived: false };
  // 6 × ₱1,000 monthly on the 25th: Nov 25 … Apr 25
  const plan = basePlan({ id: 'pl', expenseId: 'e', principal: 600_000, termCount: 6, firstDueDate: '2026-11-25' });
  const proj: Projection = {
    id: 'pr',
    name: 'P',
    startDate: '2026-12-01',
    endDate: '2027-04-30',
    includeExpenseDues: true,
    includeIncome: false,
    includeSavings: false,
    startSources: [{ label: 'Bank', amount: 1_000_000 }],
  };
  const settings = { cutoffDays: [10, 25], defaultWeekendRule: 'none' as const };
  const paidFirst: Payment = { id: 'p1', date: '2026-11-25', amount: 100_000, targetType: 'plan_due', targetId: 'pl:1' };
  const adv = (dates: { date: string; count: number }[], id = 'a1'): InstallmentAdvance => ({
    id,
    projectionId: 'pr',
    planId: 'pl',
    dates,
  });
  const run = (advances: InstallmentAdvance[], payments: Payment[] = [paidFirst], p = proj) =>
    runProjection(
      p,
      [],
      [],
      [],
      [],
      { expenses: [exp], parts: [], plans: [plan], payments },
      settings,
      '2026-12-01',
      advances
    );
  const dueRow = (r: ReturnType<typeof run>, seq: number) => r.rows.find((x) => x.linkedSourceId === `pl:${seq}`);
  const advRows = (r: ReturnType<typeof run>) => r.rows.filter((x) => x.source === 'linked_plan_advance');

  it('pays the LAST installment early and keeps the regular monthly dues, ending a month sooner', () => {
    const base = run([]);
    const r = run([adv([{ date: '2027-01-10', count: 1 }])]);
    const [row] = advRows(r);
    expect(row.effectiveDate).toBe('2027-01-10');
    expect(row.effectiveAmount).toBe(100_000);
    expect(row.advanceDues!.map((d) => d.seq)).toEqual([6]);
    expect(dueRow(r, 6)).toBeUndefined(); // no longer on Apr 25
    expect(dueRow(r, 4)!.effectiveDate).toBe('2027-02-25'); // regular dues untouched
    expect(dueRow(r, 5)!.effectiveDate).toBe('2027-03-25');
    expect(r.summary.endBalance).toBe(base.summary.endBalance); // same money, earlier
    expect(r.timeline.find((t) => t.date === '2027-01-10')!.total).toBe(
      base.timeline.find((t) => t.date === '2027-01-10')!.total - 100_000
    );
  });

  it('supports several installments and several dates, taking from the end in date order', () => {
    const r = run([adv([{ date: '2027-02-10', count: 1 }, { date: '2027-01-10', count: 2 }])]);
    const rows = advRows(r);
    expect(rows.map((x) => [x.effectiveDate, x.advanceDues!.map((d) => d.seq)])).toEqual([
      ['2027-01-10', [5, 6]],
      ['2027-02-10', [4]],
    ]);
    expect(dueRow(r, 2)!.effectiveDate).toBe('2026-12-25');
    expect(dueRow(r, 3)!.effectiveDate).toBe('2027-01-25');
  });

  it('only covers installments due after the advance date and notes any shortfall', () => {
    // On Mar 1 only #5 (Mar 25) and #6 (Apr 25) are still ahead
    const r = run([adv([{ date: '2027-03-01', count: 4 }])]);
    const [row] = advRows(r);
    expect(row.advanceDues!.map((d) => d.seq)).toEqual([5, 6]);
    expect(row.note).toContain('Only 2 of 4');
  });

  it('does not double count once the advance is recorded as paid on the planned date', () => {
    const planned = run([adv([{ date: '2027-01-10', count: 1 }])]);
    const recorded = run(
      [adv([{ date: '2027-01-10', count: 1 }])],
      [paidFirst, { id: 'p6', date: '2027-01-10', amount: 100_000, targetType: 'plan_due', targetId: 'pl:6' }]
    );
    expect(advRows(recorded)).toHaveLength(0);
    expect(dueRow(recorded, 6)!.paid).toBe(true);
    expect(dueRow(recorded, 6)!.effectiveDate).toBe('2027-01-10');
    expect(dueRow(recorded, 5)!.effectiveDate).toBe('2027-03-25'); // #5 is not pulled forward
    expect(recorded.summary.endBalance).toBe(planned.summary.endBalance);
  });

  it('counts an early payment recorded a few days off the planned date, but not a regular one', () => {
    const early = run(
      [adv([{ date: '2027-01-10', count: 1 }])],
      [paidFirst, { id: 'p6', date: '2027-01-14', amount: 100_000, targetType: 'plan_due', targetId: 'pl:6' }]
    );
    expect(advRows(early)).toHaveLength(0);

    // Paying the NEXT due (#2, due Dec 25) a few days early is a regular payment
    const regular = run(
      [adv([{ date: '2026-12-20', count: 1 }])],
      [paidFirst, { id: 'p2', date: '2026-12-22', amount: 100_000, targetType: 'plan_due', targetId: 'pl:2' }]
    );
    expect(advRows(regular)[0].advanceDues!.map((d) => d.seq)).toEqual([6]);
  });

  it('matches each recorded payment to its own planned date when dates are close together', () => {
    const r = run(
      [adv([{ date: '2027-01-10', count: 1 }, { date: '2027-01-20', count: 1 }])],
      [paidFirst, { id: 'p6', date: '2027-01-10', amount: 100_000, targetType: 'plan_due', targetId: 'pl:6' }]
    );
    const rows = advRows(r);
    expect(rows).toHaveLength(1);
    expect(rows[0].effectiveDate).toBe('2027-01-20');
    expect(rows[0].advanceDues!.map((d) => d.seq)).toEqual([5]);
  });

  it('ignores advances when Expenses dues are not included, or for other projections', () => {
    expect(advRows(run([adv([{ date: '2027-01-10', count: 1 }])], [paidFirst], { ...proj, includeExpenseDues: false }))).toHaveLength(0);
    expect(advRows(run([{ ...adv([{ date: '2027-01-10', count: 1 }]), projectionId: 'other' }]))).toHaveLength(0);
  });

  it('with pays: next, moves the NEXT installment earlier and leaves the later dues alone', () => {
    const base = run([]);
    const r = run([{ ...adv([{ date: '2026-12-11', count: 1 }]), pays: 'next' }]);
    const [row] = advRows(r);
    expect(row.effectiveDate).toBe('2026-12-11');
    expect(row.advanceDues!.map((d) => d.seq)).toEqual([2]);
    expect(dueRow(r, 2)).toBeUndefined(); // no longer on Dec 25
    expect(dueRow(r, 3)!.effectiveDate).toBe('2027-01-25');
    expect(dueRow(r, 6)!.effectiveDate).toBe('2027-04-25'); // plan still ends on time
    expect(r.summary.endBalance).toBe(base.summary.endBalance);
  });

  it('mixes next and last advances without paying an installment twice', () => {
    const r = run([
      { ...adv([{ date: '2026-12-11', count: 2 }], 'n'), pays: 'next' },
      adv([{ date: '2026-12-12', count: 1 }], 'l'),
    ]);
    const bySeq = advRows(r).map((x) => x.advanceDues!.map((d) => d.seq));
    expect(bySeq).toEqual([[2, 3], [6]]);
  });

  it('counts a next-installment advance once after it is recorded as paid on that date', () => {
    const paidEarly: Payment = { id: 'p2', date: '2026-12-11', amount: 100_000, targetType: 'plan_due', targetId: 'pl:2' };
    const base = run([], [paidFirst, paidEarly]);
    const r = run([{ ...adv([{ date: '2026-12-11', count: 1 }]), pays: 'next' }], [paidFirst, paidEarly]);
    expect(advRows(r)).toHaveLength(0); // fulfilled by the real payment
    expect(dueRow(r, 3)!.effectiveDate).toBe('2027-01-25'); // 3/6 not pulled forward
    expect(r.summary.endBalance).toBe(base.summary.endBalance);
  });

  it('allocateAdvances leaves the down payment alone', () => {
    const withDp = basePlan({ id: 'pl', principal: 700_000, downPayment: 100_000, termCount: 6, firstDueDate: '2026-11-25' });
    const alloc = allocateAdvances(buildSchedule(withDp, [], '2026-11-01'), [adv([{ date: '2026-11-01', count: 10 }])], []);
    expect([...alloc.claimedSeqs].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('releaseSeriesValues', () => {
  const ov = { itemId: 'i1', originalDate: '2026-12-23', movedToDate: '2026-12-16', plannedAmount: 300000, note: 'gifts' };

  it('lets a date that only repeated the old series amount follow the new one', () => {
    const next = releaseSeriesValues(ov, { amount: 300000, note: 'x' }, { amount: 250000, note: 'x' });
    expect(next.plannedAmount).toBeUndefined();
    expect(next.movedToDate).toBe('2026-12-16');
    expect(next.note).toBe('gifts');
  });

  it('keeps an amount that was changed for that date on purpose', () => {
    const next = releaseSeriesValues(ov, { amount: 200000 }, { amount: 250000 });
    expect(next).toBe(ov);
  });

  it('releases a note that repeated the old series note', () => {
    const next = releaseSeriesValues(ov, { amount: 1, note: 'gifts' }, { amount: 1, note: 'presents' });
    expect(next.note).toBeUndefined();
    expect(next.plannedAmount).toBe(300000);
  });
});

describe('Already paid', () => {
  const base: Part = {
    id: 'p1',
    expenseId: 'e1',
    name: 'Fee',
    kind: 'one_time',
    isPlanned: false,
    price: 50_000,
    paymentMode: 'full',
  };
  const paidPart = (amount: number): Payment => ({
    id: 'x', date: '2026-11-01', amount, targetType: 'part', targetId: 'p1',
  });

  it('pays what is left of a one-time part, on the chosen date', () => {
    const r = partAlreadyPaidPayments(base, [paidPart(20_000)], { date: '2026-11-20' });
    expect(r.problem).toBeNull();
    expect(r.payments).toEqual([{ date: '2026-11-20', amount: 30_000, targetType: 'part', targetId: 'p1' }]);
    // Pay in full ignores an amount
    expect(partAlreadyPaidPayments(base, [], { date: '2026-11-20', amount: 1 }).payments[0].amount).toBe(50_000);
  });

  it('takes the amount for a flexible balance, up to what is left', () => {
    const flex = { ...base, paymentMode: 'flexible' as const };
    expect(partAlreadyPaidPayments(flex, [], { date: '2026-11-20', amount: 12_345 }).payments[0].amount).toBe(12_345);
    expect(partAlreadyPaidPayments(flex, [paidPart(40_000)], { date: '2026-11-20', amount: 20_000 }).problem).toMatch(/more than/);
  });

  it('refuses planned, installment and fully paid parts', () => {
    expect(partAlreadyPaidPayments({ ...base, isPlanned: true }, [], { date: '2026-11-20' }).problem).toBeTruthy();
    expect(partAlreadyPaidPayments({ ...base, paymentMode: 'installment' }, [], { date: '2026-11-20' }).problem).toMatch(/installment plan/);
    expect(partAlreadyPaidPayments(base, [paidPart(50_000)], { date: '2026-11-20' }).problem).toMatch(/fully paid/);
  });

  it('pays each unpaid recurring date up to the chosen one, on the date it was due', () => {
    const fee: Part = {
      ...base,
      kind: 'recurring',
      paymentMode: null,
      recurrence: { freq: 'monthly', interval: 1, startDate: '2026-08-15', weekendRule: 'next_business_day' },
    };
    const sept: Payment = {
      id: 'y', date: '2026-09-15', amount: 50_000, targetType: 'recurring_occurrence', targetId: 'p1', occurrenceDate: '2026-09-15',
    };
    const r = partAlreadyPaidPayments(fee, [sept], { date: '2026-11-20' });
    // Aug 15 is a Saturday → Monday Aug 17; September is already paid; Nov 15 (Sunday) → Nov 16.
    // Each is paid on the moved date but keeps its scheduled date, as Pay logs it.
    expect(r.payments.map((p) => [p.date, p.occurrenceDate, p.amount])).toEqual([
      ['2026-08-17', '2026-08-15', 50_000],
      ['2026-10-15', '2026-10-15', 50_000],
      ['2026-11-16', '2026-11-15', 50_000],
    ]);
    // A first date moved before the start isn't shown as due anywhere, so it isn't paid either
    const early: Part = {
      ...fee,
      recurrence: { freq: 'monthly', interval: 1, startDate: '2026-08-01', weekendRule: 'previous_business_day' },
    };
    expect(partAlreadyPaidPayments(early, [], { date: '2026-08-31' }).problem).toMatch(/Nothing is due/);
    expect(partAlreadyPaidPayments(fee, [], { date: '2026-08-01' }).problem).toMatch(/Nothing is due/);
    // A daily fee from years ago is refused rather than logging thousands of payments
    const daily = { ...fee, recurrence: { ...fee.recurrence!, freq: 'daily' as const, startDate: '2024-01-01' } };
    expect(partAlreadyPaidPayments(daily, [], { date: '2026-11-20' }).problem).toMatch(/would mark/);
  });

  it('pays every plan due up to the chosen date, down payment included', () => {
    const plan: InstallmentPlan = {
      id: 'pl',
      expenseId: 'e1',
      name: 'Card',
      partAllocations: [{ partId: 'p1', amount: 120_000 }],
      principal: 120_000,
      downPayment: 20_000,
      downPaymentDate: '2026-08-01',
      interestMode: 'none',
      interestValue: 0,
      fees: 0,
      feesSpread: 'all_dues',
      termCount: 4,
      frequency: 'monthly',
      firstDueDate: '2026-09-10',
      weekendRule: 'none',
      charges: [],
    };
    const r = planAlreadyPaidPayments(plan, [], '2026-10-10');
    expect(r.payments.map((p) => [p.targetId, p.date, p.amount])).toEqual([
      ['pl:0', '2026-08-01', 20_000],
      ['pl:1', '2026-09-10', 25_000],
      ['pl:2', '2026-10-10', 25_000],
    ]);
    // A partly paid due gets only what's left
    const partly: Payment = { id: 'z', date: '2026-09-10', amount: 10_000, targetType: 'plan_due', targetId: 'pl:1' };
    expect(planAlreadyPaidPayments(plan, [partly], '2026-09-30').payments.map((p) => p.amount)).toEqual([20_000, 15_000]);
    expect(planAlreadyPaidPayments(plan, [], '2026-07-01').problem).toMatch(/Nothing is due/);
  });
});
