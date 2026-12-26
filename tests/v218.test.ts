/**
 * 2.18.0: main projection, rolling projections, undo after delete, Calendar, Review and search.
 */
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildCalendar } from '@shared/calendar';
import { createEmptyState } from '@shared/defaults';
import { addMonthsISO, effectiveProjection, projectionEndState } from '@shared/domain';
import { buildDashboard, mainProjectionOf } from '@shared/queries';
import { buildReview, nextPeriod, previousPeriod } from '@shared/review';
import { buildSearchIndex } from '@shared/search';
import { createSeedState } from '@shared/seed';
import type { AppState, Projection } from '@shared/types';
import { applyUndo, diffStates, UndoConflictError } from '@shared/undo';
import { createApp } from '../server/src/app';
import { loadConfig } from '../server/src/config';
import { Db } from '../server/src/db/connection';
import { Models } from '../server/src/models';

const TODAY = '2026-11-24';
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

const fixed = (over: Partial<Projection> = {}): Projection => ({
  id: 'p1',
  name: 'Fixed',
  startDate: '2026-11-01',
  endDate: '2027-01-31',
  parentProjectionId: null,
  includeExpenseDues: false,
  includeIncome: false,
  includeSavings: false,
  startSources: [{ label: 'Bank', amount: 100000 }],
  ...over,
});

describe('rolling projections and their end state', () => {
  it('runs a rolling projection to N months past today, whatever its stored end date', () => {
    const p = fixed({ rolling: true, rollingMonths: 3, endDate: '2026-11-05' });
    expect(effectiveProjection(p, TODAY).endDate).toBe(addMonthsISO(TODAY, 3));
    expect(effectiveProjection(fixed(), TODAY).endDate).toBe('2027-01-31');
    // Default when no months are set
    expect(effectiveProjection(fixed({ rolling: true, rollingMonths: null }), TODAY).endDate).toBe(addMonthsISO(TODAY, 4));
  });

  it('tells ended, ending soon, ok and rolling apart', () => {
    expect(projectionEndState(fixed({ endDate: '2026-11-20' }), TODAY)).toBe('ended');
    expect(projectionEndState(fixed({ endDate: '2026-12-05' }), TODAY)).toBe('ending_soon');
    expect(projectionEndState(fixed({ endDate: '2027-03-01' }), TODAY)).toBe('ok');
    expect(projectionEndState(fixed({ rolling: true, endDate: '2026-01-01' }), TODAY)).toBe('rolling');
  });
});

describe('main projection', () => {
  it('follows the chosen projection, and falls back when it no longer exists', () => {
    const state = createSeedState(TODAY);
    expect(mainProjectionOf(state)).toMatchObject({ projection: { id: 'proj_main' }, pinned: true });
    state.settings.mainProjectionId = 'proj_scenario_console';
    expect(buildDashboard(state, TODAY).activeProjection?.projection.id).toBe('proj_scenario_console');
    state.settings.mainProjectionId = 'gone';
    expect(mainProjectionOf(state)).toMatchObject({ projection: { id: 'proj_main' }, pinned: false });
  });

  it('puts income, savings and the end state on the Dashboard', () => {
    const dash = buildDashboard(createSeedState(TODAY), TODAY);
    expect(dash.mainProjectionEndState).toBe('rolling');
    expect(dash.income?.sourceCount).toBe(3);
    expect(dash.income?.expectedNext30Days).toBeGreaterThan(0);
    expect(dash.savings?.closest?.id).toBe('sav_monitor');
    expect(dash.calendarMarks.some((m) => m.kind === 'income')).toBe(true);
    expect(dash.calendarMarks.some((m) => m.kind === 'savings')).toBe(true);
  });
});

describe('undo patches', () => {
  it('puts back exactly what a delete removed or changed', () => {
    const before = createSeedState(TODAY);
    // Delete the Gaming PC the way the mock does: its parts, plans and payments go; the goal is unlinked
    const after: AppState = {
      ...before,
      expenses: before.expenses.filter((e) => e.id !== 'exp_pc'),
      parts: before.parts.filter((p) => p.expenseId !== 'exp_pc'),
      plans: before.plans.filter((p) => p.expenseId !== 'exp_pc'),
      payments: before.payments.filter((p) => !['part_case', 'part_mobo', 'part_gamepass'].includes(p.targetId) && !p.targetId.startsWith('plan_pc')),
      savingsGoals: before.savingsGoals.map((g) => (g.expenseId === 'exp_pc' ? { ...g, expenseId: null, partIds: [] } : g)),
    };
    const patch = diffStates(before, after)!;
    expect(patch.removed.expenses).toHaveLength(1);
    expect(patch.changed.savingsGoals).toHaveLength(1);
    expect(applyUndo(after, patch)).toEqual(before);
  });

  it('refuses when something a restored record belongs to is gone', () => {
    const before = createSeedState(TODAY);
    const pay = before.payments.find((p) => p.targetId === 'part_sam_loan')!;
    const after = { ...before, payments: before.payments.filter((p) => p.id !== pay.id) };
    const patch = diffStates(before, after)!;
    const later = { ...after, parts: after.parts.filter((p) => p.id !== 'part_sam_loan') };
    expect(() => applyUndo(later, patch)).toThrow(UndoConflictError);
  });

  it('refuses when a record it changed was changed again', () => {
    const before = createSeedState(TODAY);
    const after = { ...before, expenses: before.expenses.map((e) => (e.id === 'exp_pc' ? { ...e, name: 'PC' } : e)) };
    const patch = diffStates(before, after)!;
    const later = { ...after, expenses: after.expenses.map((e) => (e.id === 'exp_pc' ? { ...e, name: 'Desktop' } : e)) };
    expect(() => applyUndo(later, patch)).toThrow(UndoConflictError);
    expect(diffStates(before, clone(before))).toBeNull();
  });
});

describe('Review', () => {
  // A small, hand-checkable month: 2026-11
  const state = (): AppState => {
    const s = createEmptyState({ setupComplete: true });
    s.expenses = [{ id: 'e1', name: 'Phone', icon: 'i:smartphone', color: '#0ea5e9', archived: false }];
    s.parts = [{ id: 'pt1', expenseId: 'e1', name: 'Phone', kind: 'one_time', isPlanned: false, price: 5000000, paymentMode: 'flexible' }];
    s.incomeSources = [{ id: 'src', name: 'Job', kind: 'job', icon: 'i:briefcase', color: '#10b981', archived: false }];
    s.savingsGoals = [{ id: 'g1', name: 'Fund', kind: 'open', icon: 'i:piggy-bank', color: '#8b5cf6', targetSource: 'custom', targetAmount: 0, partIds: [] }];
    s.incomeEntries = [
      { id: 'i1', sourceId: 'src', type: 'income', date: '2026-11-10', amount: 3000000, name: 'Pay' },
      { id: 'i2', sourceId: 'src', type: 'cost', category: 'tax', date: '2026-11-12', amount: 200000, name: 'Tax' },
      { id: 'i3', sourceId: 'src', type: 'income', date: '2026-10-10', amount: 2500000, name: 'Pay' },
      // Still to come: not counted
      { id: 'i4', sourceId: 'src', type: 'income', date: '2026-11-28', amount: 999900, name: 'Later' },
    ];
    s.payments = [
      { id: 'pay1', date: '2026-11-11', amount: 1000000, targetType: 'part', targetId: 'pt1' },
      { id: 'pay2', date: '2026-11-15', amount: 400000, targetType: 'part', targetId: 'pt1', savingsGoalId: 'g1' },
    ];
    s.savingsEntries = [
      { id: 's1', goalId: 'g1', type: 'deposit', date: '2026-11-10', amount: 800000, name: 'In' },
      { id: 's2', goalId: 'g1', type: 'withdrawal', date: '2026-11-20', amount: 100000, name: 'Out' },
    ];
    // Linking the expense to the source must not count its payments twice
    s.expenses[0].incomeSourceId = 'src';
    return s;
  };

  it('counts what happened in the month, once, up to today', () => {
    const r = buildReview(state(), '2026-11', TODAY);
    expect(r.kind).toBe('month');
    expect(r.partial).toBe(true);
    expect(r.totals).toEqual({
      earned: 3000000,
      spent: 1000000 + 200000,
      setAside: 800000 - 100000,
      paidFromSavings: 400000,
      leftOver: 3000000 - 1200000 - 700000,
    });
    expect(r.previous).toMatchObject({ period: '2026-10', earned: 2500000 });
    expect(r.expenses[0]).toMatchObject({ id: 'e1', cash: 1000000, fromSavings: 400000, count: 2 });
    expect(r.savings[0]).toMatchObject({ deposited: 800000, withdrawn: 100000, spent: 400000 });
    expect(r.firstActivityDate).toBe('2026-10-10');
  });

  it('compares a month still going with the same dates of the month before', () => {
    // Mar 31 is set against Feb 1–28 (Feb has no 31st); Dec 15 against Nov 1–15
    expect(buildReview(state(), '2027-03', '2027-03-31').previous.label).toBe('Feb 1–28');
    const dec = buildReview(state(), '2026-12', '2026-12-15');
    expect(dec.previous.label).toBe('Nov 1–15');
    // The Nov 28 entry and the Nov 20 withdrawal fall after Nov 15, so they don't count
    expect(dec.previous.earned).toBe(3000000);
    expect(dec.previous.setAside).toBe(800000);
    // A finished period is compared with all of the one before
    expect(buildReview(state(), '2026-11', '2027-01-05').previous.label).toBe('October 2026');
    // A year still going: the same date a year earlier (2024 was a leap year)
    expect(buildReview(state(), '2025', '2025-12-15').previous.label).toBe('2024 (to Dec 15)');
  });

  it('gives a month day-by-day running totals, last month alongside, and each day’s items', () => {
    const r = buildReview(state(), '2026-11', TODAY);
    expect(r.days).toHaveLength(30);
    const day = (d: number) => r.days[d - 1];
    expect(day(9)).toMatchObject({ earned: 0, spent: 0, setAside: 0, items: [] });
    // Nov 10: pay and a deposit; the running totals carry on from there
    expect(day(10)).toMatchObject({ date: '2026-11-10', earned: 3000000, setAside: 800000 });
    expect(day(10).items.map((i) => i.bucket).sort()).toEqual(['earned', 'setAside']);
    expect(day(11).spent).toBe(1000000);
    expect(day(12).spent).toBe(1200000);
    expect(day(12).items[0]).toMatchObject({ bucket: 'spent', amount: 200000 });
    expect(day(12).items[0].name).toMatch(/\(costs\)$/);
    // Paid from savings shows that day but isn't counted as spent
    expect(day(15).spent).toBe(1200000);
    expect(day(15).items.some((i) => i.bucket === 'paidFromSavings' && i.amount === 400000)).toBe(true);
    // After today: nothing yet
    expect(r.days.find((d) => d.date > TODAY)?.earned ?? null).toBeNull();
    // The last day matches the month's totals (when the month is over)
    const done = buildReview(state(), '2026-11', '2027-01-05');
    const last = done.days[done.days.length - 1];
    expect([last.earned, last.spent, last.setAside]).toEqual([done.totals.earned, done.totals.spent, done.totals.setAside]);
    // October (31 days) as last month: its pay on the 10th
    expect(day(9).prevEarned).toBe(0);
    expect(day(10).prevEarned).toBe(2500000);
    // A year has no days
    expect(buildReview(state(), '2026', TODAY).days).toEqual([]);
  });

  it('leaves amounts of zero out of a day’s items', () => {
    const s = state();
    s.incomeEntries.push({ id: 'i0', sourceId: 'src', type: 'income', date: '2026-11-09', amount: 0, name: 'Nothing' });
    s.savingsEntries.push({ id: 's0', goalId: 'g1', type: 'deposit', date: '2026-11-10', amount: 0, name: 'Nothing' });
    const r = buildReview(s, '2026-11', TODAY);
    expect(r.days[8].items).toEqual([]);
    expect(r.days[9].items.map((i) => i.bucket).sort()).toEqual(['earned', 'setAside']);
    expect(r.days[9].items.every((i) => i.amount !== 0)).toBe(true);
  });

  it('breaks each total down into parts that add up to it, and each day into its items', () => {
    const seedToday = '2026-12-16';
    const seed = createSeedState(seedToday);
    const periods = ['2026', '2025', ...Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)];
    for (const [s, today, period] of [
      ...periods.map((p) => [seed, seedToday, p] as const),
      [state(), TODAY, '2026-11'] as const,
    ]) {
      const r = buildReview(s, period, today);
      const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((n, x) => n + f(x), 0);
      // Earned: income sources. Spent: expense payments in cash plus income-source costs.
      // Set aside: savings goals (in minus taken back) plus contributions to income sources.
      expect(sum(r.income, (i) => i.earned), `${period} earned`).toBe(r.totals.earned);
      expect(sum(r.expenses, (e) => e.cash) + sum(r.income, (i) => i.costs), `${period} spent`).toBe(r.totals.spent);
      expect(sum(r.savings, (g) => g.deposited - g.withdrawn) + sum(r.income, (i) => i.setAside), `${period} set aside`).toBe(
        r.totals.setAside
      );
      // Each day's items are exactly the change in the running totals that day
      let before = { earned: 0, spent: 0, setAside: 0 };
      for (const d of r.days) {
        if (d.earned === null) break;
        for (const k of ['earned', 'spent', 'setAside'] as const) {
          expect(sum(d.items.filter((i) => i.bucket === k), (i) => i.amount), `${d.date} ${k}`).toBe(d[k]! - before[k]);
        }
        before = { earned: d.earned, spent: d.spent!, setAside: d.setAside! };
      }
      if (r.kind === 'month' && !r.future) expect(before).toEqual({ earned: r.totals.earned, spent: r.totals.spent, setAside: r.totals.setAside });
    }
  });

  it('builds a year with twelve months', () => {
    const r = buildReview(state(), '2026', TODAY);
    expect(r.months).toHaveLength(12);
    expect(r.months[10]).toMatchObject({ period: '2026-11', earned: 3000000, partial: true });
    expect(r.months[11].future).toBe(true);
    expect(r.totals.earned).toBe(5500000);
    expect(previousPeriod('2026-01')).toBe('2025-12');
    expect(nextPeriod('2026')).toBe('2027');
  });
});

describe('Calendar and search', () => {
  it('lists dues (paid or not), paydays, income, savings and projection items', () => {
    const cal = buildCalendar(createSeedState(TODAY), '2026-08-01', '2026-11-30', TODAY);
    const kinds = new Set(cal.events.map((e) => e.kind));
    for (const k of ['due', 'payday', 'income', 'cost', 'savings', 'projection'] as const) expect(kinds.has(k)).toBe(true);
    expect(cal.events.some((e) => e.kind === 'due' && e.status === 'paid' && !e.due)).toBe(true);
    expect(cal.events.some((e) => e.kind === 'due' && e.status === 'overdue' && e.due)).toBe(true);
    expect(cal.events.every((e) => e.date >= '2026-08-01' && e.date <= '2026-11-30')).toBe(true);
    expect(cal.projectionName).toBe('Next 4 months');
  });

  it('tells when a paid due was paid, for recurring parts and installments alike', () => {
    const s = createEmptyState({ setupComplete: true });
    s.expenses = [{ id: 'e1', name: 'Phone', icon: 'i:smartphone', color: '#0ea5e9', archived: false }];
    s.parts = [
      {
        id: 'sub',
        expenseId: 'e1',
        name: 'Plan',
        kind: 'recurring',
        isPlanned: false,
        price: 100000,
        paymentMode: null,
        recurrence: { freq: 'monthly', interval: 1, startDate: '2026-09-10', weekendRule: 'none' },
      },
    ];
    s.payments = [
      // September: 2 days late; October: 3 days early; November: half paid
      { id: 'a', date: '2026-09-12', amount: 100000, targetType: 'recurring_occurrence', targetId: 'sub', occurrenceDate: '2026-09-10' },
      { id: 'b', date: '2026-10-07', amount: 100000, targetType: 'recurring_occurrence', targetId: 'sub', occurrenceDate: '2026-10-10' },
      { id: 'c', date: '2026-11-10', amount: 50000, targetType: 'recurring_occurrence', targetId: 'sub', occurrenceDate: '2026-11-10' },
    ];
    const dues = buildCalendar(s, '2026-09-01', '2026-11-30', TODAY).events.filter((e) => e.kind === 'due');
    expect(dues.map((e) => [e.date, e.status, e.paidOn])).toEqual([
      ['2026-09-10', 'paid', '2026-09-12'],
      ['2026-10-10', 'paid', '2026-10-07'],
      ['2026-11-10', expect.any(String), undefined],
    ]);
    expect(dues[2].status).not.toBe('paid');
  });

  it('indexes every kind of thing by name', () => {
    const index = buildSearchIndex(createSeedState(TODAY));
    expect(index.find((e) => e.title === 'Gaming PC')).toMatchObject({ kind: 'expense', to: '/expenses/exp_pc' });
    expect(index.find((e) => e.kind === 'part' && e.title.startsWith('GPU'))?.to).toBe('/expenses/exp_pc');
    expect(index.find((e) => e.kind === 'income_schedule')?.to).toMatch(/^\/income\//);
    expect(index.find((e) => e.kind === 'projection_item')?.to).toMatch(/^\/projections\//);
  });
});

describe('API (2.18.0)', () => {
  let db: Db;
  let models: Models;
  let close: () => Promise<void>;
  let base = '';

  async function call(method: string, p: string, body?: unknown) {
    const res = await fetch(base + p, {
      method,
      headers: {
        ...(method !== 'GET' ? { 'X-Ledgerity-Client': '1' } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, undo: res.headers.get('X-Ledgerity-Undo'), data: text ? JSON.parse(text) : undefined };
  }
  const snapshot = () => clone(models.loadState());

  beforeAll(async () => {
    db = new Db(':memory:');
    models = new Models(db);
    models.replaceState(createSeedState(TODAY));
    const { app } = createApp({ db, models, config: loadConfig({ dbFile: ':memory:', serveClient: false }), today: () => TODAY });
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((r) => server.once('listening', () => r()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
    close = () => new Promise<void>((r) => server.close(() => (db.close(), r())));
  });
  afterAll(() => close());

  it('undoes an expense delete with everything that went with it', async () => {
    const before = snapshot();
    const del = await call('DELETE', '/expenses/exp_pc');
    expect(del.status).toBe(204);
    expect(del.undo).toBeTruthy();
    expect(models.expenses.get('exp_pc')).toBeUndefined();
    expect(models.savingsGoals.get('sav_monitor')?.expenseId).toBeUndefined();

    expect((await call('POST', '/undo', { token: del.undo })).status).toBe(204);
    expect(snapshot()).toEqual(before);
    // A token works once
    expect((await call('POST', '/undo', { token: del.undo })).status).toBe(400);
  });

  it('undoes a savings goal delete, relinking the payments made from it', async () => {
    const before = snapshot();
    const del = await call('DELETE', '/savings/goals/sav_emergency');
    expect((await call('POST', '/undo', { token: del.undo })).status).toBe(204);
    expect(snapshot()).toEqual(before);
  });

  it('undoes a charge delete and still returns the plan', async () => {
    const before = snapshot();
    const del = await call('DELETE', '/plans/plan_pc/charges/chg_pc_late1');
    expect(del.status).toBe(200);
    expect(del.data.charges.some((c: { id: string }) => c.id === 'chg_pc_late1')).toBe(false);
    expect((await call('POST', '/undo', { token: del.undo })).status).toBe(204);
    expect(snapshot()).toEqual(before);
  });

  it('refuses an undo that would leave a payment with nothing to pay', async () => {
    const pay = models.payments.list().find((p) => p.targetId === 'part_sam_loan')!;
    const delPay = await call('DELETE', `/payments/${pay.id}`);
    const delExp = await call('DELETE', '/expenses/exp_loan');
    expect(delExp.status).toBe(204);
    const res = await call('POST', '/undo', { token: delPay.undo });
    expect(res.status).toBe(400);
    expect(res.data.error).toMatch(/can't be undone/);
    // Undo in reverse order works
    expect((await call('POST', '/undo', { token: delExp.undo })).status).toBe(204);
    expect((await call('POST', '/undo', { token: delPay.undo })).status).toBe(204);
    expect(models.payments.get(pay.id)).toBeTruthy();
  });

  it('forgets pending undos after a demo reset', async () => {
    const del = await call('DELETE', '/projections/proj_scenario_console');
    await call('POST', '/system/reset-demo');
    expect((await call('POST', '/undo', { token: del.undo })).status).toBe(400);
    expect((await call('POST', '/undo', { token: 'nope' })).status).toBe(400);
  });

  it('follows the main projection, falls back when it is deleted, and comes back with undo', async () => {
    await call('PATCH', '/settings', { mainProjectionId: 'proj_last_quarter' });
    let dash = (await call('GET', '/dashboard')).data;
    expect(dash.activeProjection.projection.id).toBe('proj_last_quarter');
    expect(dash.mainProjectionEndState).toBe('ended');
    const del = await call('DELETE', '/projections/proj_last_quarter');
    dash = (await call('GET', '/dashboard')).data;
    expect(dash.activeProjection.projection.id).toBe('proj_main');
    expect(dash.mainProjectionPinned).toBe(false);
    await call('POST', '/undo', { token: del.undo });
    dash = (await call('GET', '/dashboard')).data;
    expect(dash.activeProjection.projection.id).toBe('proj_last_quarter');
    await call('PATCH', '/settings', { mainProjectionId: 'proj_main' });
  });

  it('refuses a main projection that does not exist', async () => {
    const res = await call('PATCH', '/settings', { mainProjectionId: 'nope' });
    expect(res.status).toBe(400);
    expect(models.settings.get().mainProjectionId).toBe('proj_main');
  });

  it('forgets deletes once they can no longer be undone', async () => {
    const del = await call('DELETE', '/projection-items/item_main_rent');
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM undo_log')!.n).toBeGreaterThan(0);
    // Age every entry past the undo window, then prune as the server does on its timer
    db.run(`UPDATE undo_log SET created_at = '2000-01-01T00:00:00.000Z'`);
    expect((await call('POST', '/undo', { token: del.undo })).status).toBe(400);
    const { createServices } = await import('../server/src/services');
    createServices({ db, models, config: loadConfig({ dbFile: ':memory:', serveClient: false }), today: () => TODAY }).undo.prune();
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM undo_log')!.n).toBe(0);
  });

  it('makes a projection rolling, and extends a fixed one', async () => {
    await call('PATCH', '/projections/proj_last_quarter', { rolling: true, rollingMonths: 2 });
    let run = (await call('GET', '/projections/proj_last_quarter/run')).data;
    expect(run.projection.endDate).toBe(addMonthsISO(TODAY, 2));
    await call('PATCH', '/projections/proj_last_quarter', { rolling: false, endDate: '2027-03-31' });
    run = (await call('GET', '/projections/proj_last_quarter/run')).data;
    expect(run.projection.endDate).toBe('2027-03-31');
    expect((await call('PATCH', '/projections/proj_main', { rollingMonths: 0 })).status).toBe(400);
  });

  it('serves the calendar, review and search index, and checks their input', async () => {
    const cal = await call('GET', '/calendar?from=2026-11-01&to=2026-11-30');
    expect(cal.status).toBe(200);
    expect(cal.data.events.length).toBeGreaterThan(0);
    expect((await call('GET', '/calendar?from=2026-11-30&to=2026-11-01')).status).toBe(400);
    expect((await call('GET', '/calendar?from=2026-01-01&to=2028-01-01')).status).toBe(400);
    expect((await call('GET', '/review/2026-11')).data.kind).toBe('month');
    expect((await call('GET', '/review/2026')).data.months).toHaveLength(12);
    expect((await call('GET', '/review/2026-13')).status).toBe(400);
    expect((await call('GET', '/search-index')).data.length).toBeGreaterThan(10);
  });

  it('sends the day each paid due was paid, with the schedule and the calendar', async () => {
    const detail = await call('GET', '/expenses/exp_pc');
    const dues = detail.data.summary.planSchedules.flatMap((s: { dues: { status: string; paidOn?: string }[] }) => s.dues);
    const paid = dues.filter((d: { status: string }) => d.status === 'paid');
    expect(paid.length).toBeGreaterThan(0);
    expect(paid.every((d: { paidOn?: string }) => /^\d{4}-\d{2}-\d{2}$/.test(d.paidOn ?? ''))).toBe(true);
    expect(dues.filter((d: { status: string; paidOn?: string }) => d.status !== 'paid' && d.paidOn)).toEqual([]);
    const cal = await call('GET', '/calendar?from=2026-08-01&to=2026-11-30');
    // Installments and recurring parts (charges have no due date to be late against)
    const paidEvents = cal.data.events.filter(
      (e: { key: string; kind: string; status?: string }) =>
        e.kind === 'due' && e.status === 'paid' && !e.key.startsWith('due:chg_')
    );
    expect(paidEvents.length).toBeGreaterThan(0);
    expect(paidEvents.every((e: { paidOn?: string }) => !!e.paidOn)).toBe(true);
  });

  it('exports version 9+ with rolling projections, and still imports version 8 backups', async () => {
    const backup = (await call('GET', '/export/backup.json')).data;
    expect(backup.version).toBe(10);
    expect(backup.settings.mainProjectionId).toBe('proj_main');
    expect(backup.projections.find((p: Projection) => p.id === 'proj_main').rolling).toBe(true);

    const old = clone(backup);
    old.version = 8;
    delete old.settings.mainProjectionId;
    for (const p of old.projections) {
      delete p.rolling;
      delete p.rollingMonths;
    }
    expect((await call('POST', '/import/backup.json', old)).status).toBe(200);
    const state = models.loadState();
    expect(state.settings.mainProjectionId).toBeNull();
    expect(state.projections.every((p) => p.rolling === false)).toBe(true);
  });
});
