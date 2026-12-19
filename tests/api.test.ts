import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSeedState } from '@shared/seed';
import { DatabaseSync } from 'node:sqlite';
import type { AppState } from '@shared/types';
import { createApp } from '../server/src/app';
import { loadConfig } from '../server/src/config';
import { Db } from '../server/src/db/connection';
import { migrations } from '../server/src/db/migrations';
import { Models } from '../server/src/models';

const TODAY = '2026-11-24';

async function startServer(dbFile: string, dataDir?: string) {
  const config = loadConfig({
    dbFile,
    ...(dataDir ? { dataDir, backupsDir: path.join(dataDir, 'backups') } : {}),
    serveClient: false,
  });
  const db = new Db(dbFile);
  const models = new Models(db);
  models.replaceState(createSeedState(TODAY));
  const { app } = createApp({ db, models, config, today: () => TODAY });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const base = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;

  async function call<T = any>(method: string, p: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(base() + p, {
      method,
      headers: {
        ...(method !== 'GET' ? { 'X-Ledgerity-Client': '1' } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data: any = text;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      // text response
    }
    return { status: res.status, data: data as T };
  }

  return { db, models, server, call, close: () => new Promise<void>((r) => server.close(() => (db.close(), r()))) };
}

/** Removes undefined keys so states can be compared after a JSON/DB round trip. */
const normalize = (s: AppState) => JSON.parse(JSON.stringify(s));

describe('SQLite persistence', () => {
  it('stores and reloads the full demo state without losing anything', () => {
    const db = new Db(':memory:');
    const models = new Models(db);
    const seed = createSeedState(TODAY);
    models.replaceState(seed);
    const loaded = normalize(models.loadState());
    const expected = normalize(seed);
    // Optional booleans come back as explicit `false`
    for (const ov of expected.overrides) ov.skipped ??= false;
    expect(loaded).toEqual(expected);
    db.close();
  });
});

describe('REST API', () => {
  let t: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => {
    t = await startServer(':memory:');
  });
  afterAll(() => t.close());

  it('serves the dashboard and expense list', async () => {
    const dash = await t.call('GET', '/dashboard');
    expect(dash.status).toBe(200);
    expect(dash.data.today).toBe(TODAY);
    expect(dash.data.activeProjection.projection.id).toBe('proj_main');
    // Dues carry their expense's accent colour so the dashboard can tint each row
    const dues = [...dash.data.overdueDues, ...dash.data.upcomingDues30Days];
    expect(dues.length).toBeGreaterThan(0);
    for (const d of dues) expect(d.expenseColor).toMatch(/^#[0-9a-f]{6}$/i);
    const list = await t.call('GET', '/expenses');
    expect(list.data.map((e: any) => e.expense.id)).toContain('exp_pc');
  });

  it('rejects writes without the client header and requests for foreign hosts', async () => {
    const noHeader = await fetch(`http://127.0.0.1:${(t.server.address() as AddressInfo).port}/api/v1/system/clear`, {
      method: 'POST',
    });
    expect(noHeader.status).toBe(403);
    // fetch() refuses to override Host, so use node:http (simulates DNS rebinding)
    const statusFor = (hostHeader: string) =>
      new Promise<number>((resolve, reject) => {
        http
          .get(
            {
              host: '127.0.0.1',
              port: (t.server.address() as AddressInfo).port,
              path: '/api/v1/settings',
              headers: { Host: hostHeader },
            },
            (res) => {
              res.resume();
              resolve(res.statusCode ?? 0);
            }
          )
          .on('error', reject);
      });
    expect(await statusFor('evil.example.com')).toBe(403);
    // Another device's mDNS name could be re-pointed at this machine too
    expect(await statusFor('someone-else.local')).toBe(403);
    expect(await statusFor(`${os.hostname().toLowerCase()}.local:5174`)).toBe(200);
    expect(await statusFor('localhost:5174')).toBe(200);
  });

  it('refuses an affordability check outside the projection dates', async () => {
    const proj = (await t.call('GET', '/projections/proj_main')).data;
    const inside = await t.call('POST', '/affordability', { projectionId: 'proj_main', date: proj.startDate, amount: 100 });
    expect(inside.status).toBe(200);
    const after = await t.call('POST', '/affordability', { projectionId: 'proj_main', date: '2099-01-01', amount: 100 });
    expect(after.status).toBe(400);
    expect(after.data.error).toMatch(/Pick a date within/);
  });

  it('validates input with readable errors', async () => {
    const r = await t.call('POST', '/expenses', { name: '', icon: '🎮', color: '#000' });
    expect(r.status).toBe(400);
    expect(r.data.error).toMatch(/name/);
    const pay = await t.call('POST', '/payments', {
      date: TODAY,
      amount: 100,
      targetType: 'part',
      targetId: 'does-not-exist',
    });
    expect(pay.status).toBe(400);
  });

  it('PATCH only changes the fields sent (no silent defaults) and null clears a field', async () => {
    const created = await t.call('POST', '/expenses', {
      name: 'Bike',
      icon: '🚲',
      color: '#111',
      notes: 'some notes',
    });
    expect(created.status).toBe(201);
    const id = created.data.id;
    await t.call('PATCH', `/expenses/${id}`, { archived: true });
    const renamed = await t.call('PATCH', `/expenses/${id}`, { name: 'Road bike', notes: null });
    expect(renamed.data.archived).toBe(true);
    expect(renamed.data.name).toBe('Road bike');
    expect(renamed.data.notes).toBeUndefined();

    const s1 = await t.call('PATCH', '/settings', { lanAccess: false });
    const s2 = await t.call('PATCH', '/settings', { theme: 'dark' });
    expect(s1.data.lanAccess).toBe(false);
    expect(s2.data.lanAccess).toBe(false);
  });

  it('groups parts into one installment plan, logs payments, and cascades deletes', async () => {
    const exp = (await t.call('POST', '/expenses', { name: 'PC 2', icon: '🖥️', color: '#000' })).data;
    const mk = (name: string, price: number) =>
      t.call('POST', '/parts', {
        expenseId: exp.id,
        name,
        kind: 'one_time',
        isPlanned: true,
        price,
        paymentMode: null,
      });
    const gpu = (await mk('GPU', 3_000_000)).data;
    const cpu = (await mk('CPU', 1_000_000)).data;

    const plan = await t.call('POST', '/plans', {
      expenseId: exp.id,
      name: 'Card 6 mo',
      partAllocations: [
        { partId: gpu.id, amount: 3_000_000 },
        { partId: cpu.id, amount: 1_000_000 },
      ],
      principal: 4_000_000,
      downPayment: 0,
      interestMode: 'fixed_amount',
      interestValue: 120_000,
      fees: 0,
      feesSpread: 'first_due',
      termCount: 6,
      frequency: 'monthly',
      firstDueDate: '2026-12-10',
      weekendRule: 'next_business_day',
    });
    expect(plan.status).toBe(201);
    expect(plan.data.partAllocations).toHaveLength(2);

    const detail = (await t.call('GET', `/expenses/${exp.id}`)).data;
    // Covered parts become committed installment parts; interest is in the total
    expect(detail.parts.every((p: any) => p.paymentMode === 'installment' && !p.isPlanned)).toBe(true);
    expect(detail.summary.trueTotal).toBe(4_120_000);
    expect(detail.summary.costOfFinancing).toBe(120_000);

    const pay = await t.call('POST', '/payments', {
      date: '2026-12-10',
      amount: 686_667,
      targetType: 'plan_due',
      targetId: `${plan.data.id}:1`,
    });
    expect(pay.status).toBe(201);
    expect((await t.call('GET', `/expenses/${exp.id}`)).data.summary.paidSoFar).toBe(686_667);

    // Mismatched part from another expense is rejected
    const bad = await t.call('PATCH', `/plans/${plan.data.id}`, {
      partAllocations: [{ partId: 'part_gpu', amount: 1 }],
    });
    expect(bad.status).toBe(400);

    expect((await t.call('DELETE', `/plans/${plan.data.id}`)).status).toBe(204);
    const after = (await t.call('GET', `/expenses/${exp.id}`)).data;
    expect(after.payments).toHaveLength(0);
    expect(after.plans).toHaveLength(0);

    expect((await t.call('DELETE', `/expenses/${exp.id}`)).status).toBe(204);
    expect((await t.call('GET', `/expenses/${exp.id}`)).status).toBe(404);
  });

  it('duplicates a projection as a scenario with its items and overrides', async () => {
    const src = (await t.call('GET', '/projections/proj_main/run')).data;
    const dup = await t.call('POST', '/projections/proj_main/duplicate', { name: 'What if' });
    expect(dup.status).toBe(201);
    expect(dup.data.parentProjectionId).toBe('proj_main');
    const run = (await t.call('GET', `/projections/${dup.data.id}/run`)).data;
    expect(run.items).toHaveLength(src.items.length);
    expect(run.overrides).toHaveLength(src.overrides.length);
    expect(run.summary.endBalance).toBe(src.summary.endBalance);

    const cmp = (await t.call('GET', `/projections/compare?ids=proj_main,${dup.data.id}`)).data;
    expect(cmp.metrics[1].endBalanceDiff).toBe(0);
  });

  it('edits a single occurrence (legacy "done" input is folded in) and toggles exclusions', async () => {
    const run = (await t.call('GET', '/projections/proj_main/run')).data;
    const itemRow = run.rows.find((r: any) => r.source === 'item' && !r.edited);
    const ov = await t.call('PUT', '/overrides', {
      itemId: itemRow.itemId,
      originalDate: itemRow.originalDate,
      plannedAmount: itemRow.plannedAmount + 12_345,
    });
    expect(ov.status).toBe(200);
    const run2 = (await t.call('GET', '/projections/proj_main/run')).data;
    const row2 = run2.rows.find((r: any) => r.rowKey === itemRow.rowKey);
    expect(row2.edited).toBe(true);
    expect(row2.effectiveAmount).toBe(itemRow.plannedAmount + 12_345);

    // Clients/exports from before 2.0.0 may still send done + actual amount
    const legacy = await t.call('PUT', '/overrides', {
      itemId: itemRow.itemId,
      originalDate: itemRow.originalDate,
      status: 'done',
      actualAmount: 777,
    });
    expect(legacy.status).toBe(200);
    expect(legacy.data.plannedAmount).toBe(777);
    expect(legacy.data.status).toBeUndefined();

    const linked = run2.rows.find((r: any) => r.isLinkedFromExpense && !r.excluded);
    const ex = {
      projectionId: 'proj_main',
      sourceType: linked.linkedSourceType,
      sourceId: linked.linkedSourceId,
      occurrenceDate: linked.originalDate,
    };
    expect((await t.call('POST', '/exclusions/toggle', ex)).data.excluded).toBe(true);
    expect((await t.call('POST', '/exclusions/toggle', ex)).data.excluded).toBe(false);
  });

  it('creates a projection from labelled start sources and edits them', async () => {
    const created = await t.call('POST', '/projections', {
      name: 'Sources',
      startDate: '2026-12-01',
      endDate: '2027-01-31',
      includeExpenseDues: false,
      startSources: [
        { label: 'Bank', amount: 2_000_000 },
        { label: 'Cash', amount: 150_000 },
      ],
    });
    expect(created.status).toBe(201);
    expect(created.data.startSources).toEqual([
      { label: 'Bank', amount: 2_000_000 },
      { label: 'Cash', amount: 150_000 },
    ]);
    const run = (await t.call('GET', `/projections/${created.data.id}/run`)).data;
    expect(run.summary.startTotal).toBe(2_150_000);

    const patched = await t.call('PATCH', `/projections/${created.data.id}`, {
      startSources: [{ label: 'Lump sum', amount: 500_000 }],
    });
    expect(patched.status).toBe(200);
    expect(patched.data.startSources).toEqual([{ label: 'Lump sum', amount: 500_000 }]);

    const renamed = await t.call('PATCH', `/projections/${created.data.id}`, {
      name: 'Renamed',
      startDate: '2026-12-01',
      endDate: '2027-01-31',
    });
    expect(renamed.status).toBe(200);
    expect(renamed.data).toMatchObject({ name: 'Renamed', startDate: '2026-12-01', endDate: '2027-01-31' });
    const backwards = await t.call('PATCH', `/projections/${created.data.id}`, {
      startDate: '2027-02-01',
      endDate: '2027-01-01',
    });
    expect(backwards.status).toBe(400);

    const blank = await t.call('PATCH', `/projections/${created.data.id}`, {
      startSources: [{ label: '  ', amount: 1 }],
    });
    expect(blank.status).toBe(400);

    const transfer = await t.call('POST', '/projection-items', {
      projectionId: created.data.id,
      type: 'transfer',
      name: 'Move money',
      amount: 1,
      recurrence: { freq: 'once', interval: 1, startDate: '2026-12-05', weekendRule: 'none' },
    });
    expect(transfer.status).toBe(400);
    expect((await t.call('GET', '/accounts')).status).toBe(404);

    const base = { projectionId: created.data.id, type: 'minus', name: 'Snacks', amount: 100 };
    const custom = await t.call('POST', '/projection-items', {
      ...base,
      recurrence: {
        freq: 'custom',
        interval: 1,
        startDate: '2026-12-01',
        dates: ['2026-12-19', '2026-12-05', '2026-12-05'],
        weekendRule: 'none',
      },
    });
    expect(custom.status).toBe(201);
    expect(custom.data.recurrence.dates).toEqual(['2026-12-05', '2026-12-19']);
    expect(custom.data.recurrence.startDate).toBe('2026-12-05');

    const emptyCustom = await t.call('POST', '/projection-items', {
      ...base,
      recurrence: { freq: 'custom', interval: 1, startDate: '2026-12-01', dates: [], weekendRule: 'none' },
    });
    expect(emptyCustom.status).toBe(400);

    const legacy = await t.call('POST', '/projection-items', {
      ...base,
      recurrence: { freq: 'biweekly', interval: 1, startDate: '2026-12-04', weekendRule: 'none' },
    });
    expect(legacy.data.recurrence.freq).toBe('weekly');
    expect(legacy.data.recurrence.interval).toBe(2);
  });

  it('plans installment advance payments per projection, copies them to scenarios and backs them up', async () => {
    const proj = (await t.call('GET', '/projections/proj_main')).data;
    const date = proj.startDate;
    const bad = await t.call('POST', '/advances', { projectionId: 'proj_main', planId: 'plan_car', dates: [] });
    expect(bad.status).toBe(400);
    const missingPlan = await t.call('POST', '/advances', {
      projectionId: 'proj_main',
      planId: 'nope',
      dates: [{ date, count: 1 }],
    });
    expect(missingPlan.status).toBe(400);

    const created = await t.call('POST', '/advances', {
      projectionId: 'proj_main',
      planId: 'plan_car',
      dates: [{ date: proj.endDate, count: 1 }, { date, count: 2 }],
      note: 'Bonus month',
    });
    expect(created.status).toBe(201);
    expect(created.data.dates.map((d: any) => d.date)).toEqual([date, proj.endDate]); // sorted

    const run = (await t.call('GET', '/projections/proj_main/run')).data;
    expect(run.advances).toHaveLength(1);
    const advRow = run.rows.find((r: any) => r.source === 'linked_plan_advance' && r.effectiveDate === date);
    expect(advRow.advanceDues).toHaveLength(2);
    expect(advRow.note).toContain('Bonus month');
    // The covered installments are no longer on their own due dates
    for (const d of advRow.advanceDues) {
      expect(run.rows.some((r: any) => r.linkedSourceId === `plan_car:${d.seq}`)).toBe(false);
    }

    const patched = await t.call('PATCH', `/advances/${created.data.id}`, { dates: [{ date, count: 1 }] });
    expect(patched.status).toBe(200);
    expect(patched.data.dates).toEqual([{ date, count: 1 }]);
    expect(patched.data.note).toBe('Bonus month');
    expect(patched.data.pays).toBeUndefined(); // older advances pay the last installments
    const next = await t.call('PATCH', `/advances/${created.data.id}`, { pays: 'next' });
    expect(next.data.pays).toBe('next');
    expect((await t.call('PATCH', `/advances/${created.data.id}`, { pays: 'first' })).status).toBe(400);

    const dup = await t.call('POST', '/projections/proj_main/duplicate', { name: 'With advance' });
    const dupRun = (await t.call('GET', `/projections/${dup.data.id}/run`)).data;
    expect(dupRun.advances).toHaveLength(1);
    expect(dupRun.advances[0].id).not.toBe(created.data.id);

    const backup = (await t.call('GET', '/export/backup.json')).data;
    expect(backup.version).toBe(10);
    expect(backup.advances).toHaveLength(2);
    const restored = await t.call('POST', '/import/backup.json', backup);
    expect(restored.data.advances).toHaveLength(2);
    expect(restored.data.advances.some((a: any) => a.pays === 'next')).toBe(true);
    // Backups made before advance payments existed still import
    const { advances: _omit, ...old } = backup;
    const oldImport = await t.call('POST', '/import/backup.json', { ...old, version: 3 });
    expect(oldImport.status).toBe(200);
    expect(oldImport.data.advances).toEqual([]);
    await t.call('POST', '/import/backup.json', backup);

    expect((await t.call('DELETE', `/advances/${created.data.id}`)).status).toBe(204);
    expect((await t.call('DELETE', `/advances/${created.data.id}`)).status).toBe(404);
    // Deleting the plan removes advances that point at it
    await t.call('DELETE', '/plans/plan_car');
    expect((await t.call('GET', `/projections/${dup.data.id}/run`)).data.advances).toHaveLength(0);
  });

  it('exports CSV and imports a JSON backup (including AI Studio demo exports)', async () => {
    const csv = await t.call('GET', '/export/expenses.csv');
    expect(csv.status).toBe(200);
    expect(String(csv.data)).toContain('RecordType,Expense');

    const demo = createSeedState(TODAY) as any;
    delete demo.settings.lanAccess; // AI Studio exports predate this setting
    const imported = await t.call('POST', '/import/backup.json', demo);
    expect(imported.status).toBe(200);
    expect(imported.data.settings.lanAccess).toBe(false); // safe default
    expect(imported.data.settings.setupComplete).toBe(true);
    expect(imported.data.expenses).toHaveLength(demo.expenses.length);

    const garbage = await t.call('POST', '/import/backup.json', { hello: 'world' });
    expect(garbage.status).toBe(400);
  });

  it("an imported file never changes this computer's Phone access setting", async () => {
    const backup = createSeedState(TODAY);
    await t.call('PATCH', '/settings', { lanAccess: false });
    const opened = await t.call('POST', '/import/backup.json', { ...backup, settings: { ...backup.settings, lanAccess: true } });
    expect(opened.status).toBe(200);
    expect(opened.data.settings.lanAccess).toBe(false);
    expect((await t.call('GET', '/settings')).data.lanAccess).toBe(false);

    await t.call('PATCH', '/settings', { lanAccess: true });
    const closed = await t.call('POST', '/import/backup.json', { ...backup, settings: { ...backup.settings, lanAccess: false } });
    expect(closed.data.settings.lanAccess).toBe(true);
    await t.call('PATCH', '/settings', { lanAccess: false });
  });

  it('compares projections only over the dates each one covers', async () => {
    const short = await t.call('POST', '/projections', {
      name: 'Two weeks',
      startDate: '2026-12-01',
      endDate: '2026-12-14',
      includeExpenseDues: false,
      includeIncome: false,
      includeSavings: false,
      startSources: [{ label: 'Cash', amount: 100_000 }],
    });
    const long = await t.call('POST', '/projections', {
      name: 'Two months',
      startDate: '2026-11-15',
      endDate: '2027-01-15',
      includeExpenseDues: false,
      includeIncome: false,
      includeSavings: false,
      startSources: [{ label: 'Cash', amount: 50_000 }],
    });
    const cmp = (await t.call('GET', `/projections/compare?ids=${short.data.id},${long.data.id}`)).data;
    const on = (date: string) => cmp.mergedTimeline.find((pt: any) => pt.date === date).values;
    // Before its start and after its end, the short one has no value (its line stops)
    expect(on('2026-11-20')).not.toHaveProperty(short.data.id);
    expect(on('2026-12-30')).not.toHaveProperty(short.data.id);
    expect(on('2026-12-05')[short.data.id]).toBe(100_000);
    expect(on('2026-11-20')[long.data.id]).toBe(50_000);
  });

  it('erases all data, keeping display settings', async () => {
    await t.call('PATCH', '/settings', { currencyCode: 'USD', locale: 'en-US' });
    const r = await t.call('POST', '/system/clear');
    expect(r.data.expenses).toHaveLength(0);
    expect(r.data.projections).toHaveLength(0);
    expect(r.data.settings.currencyCode).toBe('USD');
    const dash = await t.call('GET', '/dashboard');
    expect(dash.status).toBe(200);
    expect(dash.data.activeProjection).toBeNull();
  });
});

describe('migration 3 (accounts removed)', () => {
  it('turns per-account start balances into labelled sources and drops account data', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerity-mig-'));
    const file = path.join(dir, 'old.sqlite');
    try {
      // Build a version-2 database the way older releases left it
      const old = new DatabaseSync(file);
      old.exec('PRAGMA foreign_keys = ON;');
      old.exec(`CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY, name TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));`);
      for (const m of migrations.filter((x) => x.version <= 2)) {
        old.exec(m.sql);
        old.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(m.version, m.name);
      }
      old.exec(`
        INSERT INTO settings (key, value_json) VALUES ('defaultAccountId', '"acc_bank"');
        INSERT INTO accounts (id, name, type, color) VALUES
          ('acc_bank', 'Payroll Bank', 'bank', '#000'), ('acc_cash', 'Cash', 'cash', '#000');
        INSERT INTO projections (id, name, start_date, end_date, expense_dues_account_id)
          VALUES ('p', 'Old', '2026-12-01', '2027-01-31', 'acc_bank');
        INSERT INTO projection_start_balances (projection_id, account_id, amount_minor) VALUES
          ('p', 'acc_bank', 4000000), ('p', 'acc_cash', 250000);
        INSERT INTO projection_items (id, projection_id, type, account_id, to_account_id, name, amount_minor, recurrence_json) VALUES
          ('i_rent', 'p', 'minus', 'acc_bank', NULL, 'Rent', 100000, '{"freq":"once","interval":1,"startDate":"2026-12-05","weekendRule":"none"}'),
          ('i_move', 'p', 'transfer', 'acc_bank', 'acc_cash', 'ATM', 50000, '{"freq":"once","interval":1,"startDate":"2026-12-06","weekendRule":"none"}');
        INSERT INTO occurrence_overrides (item_id, original_date, status, note) VALUES ('i_rent', '2026-12-05', 'done', 'Paid early');
      `);
      old.close();

      const db = new Db(file);
      const state = new Models(db).loadState();
      db.close();

      expect(state.projections[0].startSources).toEqual([
        { label: 'Payroll Bank', amount: 4_000_000 },
        { label: 'Cash', amount: 250_000 },
      ]);
      expect(state.projectionItems.map((i) => i.id)).toEqual(['i_rent']);
      expect(state.overrides).toHaveLength(1); // kept: columns were dropped in place
      expect('defaultAccountId' in state.settings).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('migration 4 (done tracking removed)', () => {
  it('turns recorded actual amounts/dates into per-date edits and drops done-only rows', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerity-mig4-'));
    const file = path.join(dir, 'old.sqlite');
    try {
      const old = new DatabaseSync(file);
      old.exec('PRAGMA foreign_keys = ON;');
      old.exec(`CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY, name TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));`);
      for (const m of migrations.filter((x) => x.version <= 3)) {
        old.exec(m.sql);
        old.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(m.version, m.name);
      }
      old.exec(`
        INSERT INTO projections (id, name, start_date, end_date) VALUES ('p', 'Old', '2026-12-01', '2027-01-31');
        INSERT INTO projection_items (id, projection_id, type, name, amount_minor, recurrence_json) VALUES
          ('i', 'p', 'minus', 'Groceries', 100000, '{"freq":"weekly","interval":1,"startDate":"2026-12-01","weekendRule":"none"}');
        INSERT INTO occurrence_overrides (item_id, original_date, status, actual_amount_minor, actual_date, skipped) VALUES
          ('i', '2026-12-01', 'done', 123400, '2026-12-02', 0),
          ('i', '2026-12-08', 'done', NULL, NULL, 0),
          ('i', '2026-12-15', 'planned', NULL, NULL, 1);
      `);
      old.close();

      const db = new Db(file);
      const state = new Models(db).loadState();
      db.close();

      expect(state.overrides).toEqual([
        { itemId: 'i', originalDate: '2026-12-01', skipped: false, movedToDate: '2026-12-02', plannedAmount: 123_400 },
        { itemId: 'i', originalDate: '2026-12-15', skipped: true },
      ]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Income API', () => {
  let t: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => {
    t = await startServer(':memory:');
  });
  afterAll(() => t.close());

  it('creates sources, schedules, entries and value updates, and validates them', async () => {
    const list = (await t.call('GET', '/income')).data;
    expect(list.map((s: any) => s.source.id)).toEqual(['inc_job', 'inc_content', 'inc_fund']);

    const src = await t.call('POST', '/income/sources', { name: 'Shop', kind: 'business', icon: '🛍️', color: '#000' });
    expect(src.status).toBe(201);
    expect(src.data.archived).toBe(false);
    expect((await t.call('POST', '/income/sources', { name: 'X', kind: 'nope', icon: 'x', color: '#000' })).status).toBe(400);

    const sch = await t.call('POST', '/income/schedules', {
      sourceId: src.data.id,
      name: 'Sales',
      type: 'income',
      amount: 100_000,
      category: 'tax', // ignored: only costs have a category
      recurrence: { freq: 'monthly', interval: 1, startDate: '2026-09-01', byMonthDays: [1], weekendRule: 'none' },
    });
    expect(sch.status).toBe(201);
    expect(sch.data.category).toBeUndefined();
    const cost = await t.call('POST', '/income/entries', {
      sourceId: src.data.id,
      type: 'cost',
      date: '2026-09-01',
      amount: 500_000,
      name: 'Stall',
    });
    expect(cost.data.category).toBe('other');
    // Contributions are only for investments
    const contrib = await t.call('POST', '/income/entries', {
      sourceId: src.data.id,
      type: 'contribution',
      date: '2026-09-01',
      amount: 1,
      name: 'X',
    });
    expect(contrib.status).toBe(400);
    expect((await t.call('POST', '/income/valuations', { sourceId: 'nope', date: '2026-09-01', value: 1 })).status).toBe(404);

    const ov = await t.call('PUT', '/income/overrides', {
      scheduleId: sch.data.id,
      originalDate: '2026-11-01',
      skipped: true,
    });
    expect(ov.status).toBe(200);

    const detail = (await t.call('GET', `/income/sources/${src.data.id}`)).data;
    expect(detail.summary.earnedSoFar).toBe(200_000); // Sep 1, Oct 1 (Nov 1 missed)
    expect(detail.summary.costsSoFar).toBe(500_000);
    expect(detail.summary.standing).toBe('recovering');
    expect(detail.overrides).toHaveLength(1);

    expect((await t.call('DELETE', `/income/overrides/${sch.data.id}/2026-11-01`)).status).toBe(204);
    expect((await t.call('DELETE', `/income/overrides/${sch.data.id}/2026-11-01`)).status).toBe(404);
  });

  it('links expenses, includes income in new projections and cleans up on delete', async () => {
    const src = (await t.call('POST', '/income/sources', { name: 'Studio', kind: 'business', icon: '🎨', color: '#000' })).data;
    expect((await t.call('PATCH', '/expenses/exp_pc', { incomeSourceId: 'nope' })).status).toBe(400);
    expect((await t.call('PATCH', '/expenses/exp_pc', { incomeSourceId: src.id })).status).toBe(200);
    const detail = (await t.call('GET', `/income/sources/${src.id}`)).data;
    expect(detail.linkedExpenses.map((e: any) => e.id)).toEqual(['exp_pc']);
    expect(detail.linkedExpenses[0].color).toBe('#0ea5e9');
    expect(detail.summary.costsSoFar).toBeGreaterThan(0);

    // New projections include the Income page unless told otherwise
    const proj = (
      await t.call('POST', '/projections', {
        name: 'New',
        startDate: TODAY,
        endDate: '2027-02-28',
        includeExpenseDues: false,
        startSources: [],
      })
    ).data;
    expect(proj.includeIncome).toBe(true);
    const sch = (
      await t.call('POST', '/income/schedules', {
        sourceId: src.id,
        name: 'Commissions',
        type: 'income',
        amount: 50_000,
        recurrence: { freq: 'monthly', interval: 1, startDate: TODAY, byMonthDays: [28], weekendRule: 'none' },
      })
    ).data;
    const run = (await t.call('GET', `/projections/${proj.id}/run`)).data;
    const row = run.rows.find((r: any) => r.linkedSourceId === sch.id);
    expect(row).toMatchObject({ source: 'linked_income', type: 'add', linkedIncomeSourceId: src.id });
    const ex = await t.call('POST', '/exclusions/toggle', {
      projectionId: proj.id,
      sourceType: 'income_schedule',
      sourceId: sch.id,
      occurrenceDate: row.originalDate,
    });
    expect(ex.data.excluded).toBe(true);

    expect((await t.call('DELETE', `/income/sources/${src.id}`)).status).toBe(204);
    expect((await t.call('GET', `/income/sources/${src.id}`)).status).toBe(404);
    // The expense is kept, only unlinked; exclusions for its schedules are removed
    const exp = (await t.call('GET', '/expenses/exp_pc')).data;
    expect(exp.expense.incomeSourceId).toBeUndefined();
    const backup = (await t.call('GET', '/export/backup.json')).data;
    expect(backup.exclusions.some((e: any) => e.sourceId === sch.id)).toBe(false);
  });

  it('backs up and restores income, and keeps old backups balanced', async () => {
    const backup = (await t.call('GET', '/export/backup.json')).data;
    expect(backup.version).toBe(10);
    expect(backup.incomeSources.length).toBeGreaterThan(0);
    expect(backup.incomeValuations.length).toBeGreaterThan(0);
    const restored = await t.call('POST', '/import/backup.json', backup);
    expect(restored.status).toBe(200);
    expect(restored.data.incomeSchedules).toEqual(backup.incomeSchedules);

    // A backup from before the Income page: projections must not suddenly gain income
    const old: any = { ...backup, version: 4 };
    for (const k of ['incomeSources', 'incomeSchedules', 'incomeOverrides', 'incomeEntries', 'incomeValuations']) {
      delete old[k];
    }
    old.projections = backup.projections.map(({ includeIncome: _i, ...p }: any) => p);
    const oldImport = await t.call('POST', '/import/backup.json', old);
    expect(oldImport.status).toBe(200);
    expect(oldImport.data.incomeSources).toEqual([]);
    expect(oldImport.data.projections.every((p: any) => p.includeIncome === false)).toBe(true);
    await t.call('POST', '/import/backup.json', backup);
  });
});

describe('theme setting', () => {
  let t: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => {
    t = await startServer(':memory:');
  });
  afterAll(() => t.close());

  it('only offers light and dark, and reads the old "system" choice as dark', async () => {
    expect((await t.call('GET', '/settings')).data.theme).toBe('dark');
    expect((await t.call('PATCH', '/settings', { theme: 'system' })).status).toBe(400);
    expect((await t.call('PATCH', '/settings', { theme: 'light' })).data.theme).toBe('light');

    // A value saved by an older version
    t.models.settings.set({ theme: 'system' as any });
    expect((await t.call('GET', '/settings')).data.theme).toBe('dark');

    // Older backups with "system" still import
    const backup = (await t.call('GET', '/export/backup.json')).data;
    const restored = await t.call('POST', '/import/backup.json', {
      ...backup,
      settings: { ...backup.settings, theme: 'system' },
    });
    expect(restored.status).toBe(200);
    expect(restored.data.settings.theme).toBe('dark');
  });
});

describe('migration 6 (Income page)', () => {
  it('keeps exclusions, leaves old projections without income and allows the new exclusion types', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerity-mig6-'));
    const file = path.join(dir, 'old.sqlite');
    try {
      const old = new DatabaseSync(file);
      old.exec('PRAGMA foreign_keys = ON;');
      old.exec(`CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY, name TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));`);
      for (const m of migrations.filter((x) => x.version <= 5)) {
        old.exec(m.sql);
        old.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(m.version, m.name);
      }
      old.exec(`
        INSERT INTO projections (id, name, start_date, end_date) VALUES ('p', 'Old', '2026-12-01', '2027-01-31');
        INSERT INTO projection_exclusions (projection_id, source_type, source_id, occurrence_date)
          VALUES ('p', 'plan_due', 'plan:1', '2026-12-15');
        INSERT INTO expenses (id, name, icon, color) VALUES ('e', 'Old expense', 'x', '#000');
      `);
      old.close();

      const db = new Db(file);
      const models = new Models(db);
      const state = models.loadState();
      expect(state.projections[0].includeIncome).toBe(false);
      expect(state.exclusions).toEqual([
        { projectionId: 'p', sourceType: 'plan_due', sourceId: 'plan:1', occurrenceDate: '2026-12-15' },
      ]);
      expect(state.expenses[0].incomeSourceId).toBeUndefined();
      models.exclusions.upsert({ projectionId: 'p', sourceType: 'income_entry', sourceId: 'x', occurrenceDate: '2026-12-20' });
      expect(models.loadState().exclusions).toHaveLength(2);
      // Deleting a projection still cascades to its exclusions after the rebuild
      models.projections.delete('p');
      expect(models.loadState().exclusions).toHaveLength(0);
      db.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Savings API', () => {
  let t: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => {
    t = await startServer(':memory:');
  });
  afterAll(() => t.close());

  it('creates goals with a starting balance, automatic deposits and entries, and validates them', async () => {
    const list = (await t.call('GET', '/savings')).data;
    expect(list.map((s: any) => s.goal.id)).toEqual(['sav_emergency', 'sav_monitor', 'sav_trip']);
    expect(list.find((s: any) => s.goal.id === 'sav_trip').status).toBe('completed');

    expect((await t.call('POST', '/savings/goals', { name: 'X', kind: 'target', icon: '🐷', color: '#000' })).status).toBe(400);
    const created = await t.call('POST', '/savings/goals', {
      name: 'Trip',
      kind: 'target',
      icon: '✈️',
      color: '#000',
      targetAmount: 1_000_000,
      startingAmount: 200_000,
    });
    expect(created.status).toBe(201);
    const id = created.data.id;

    const sch = await t.call('POST', '/savings/schedules', {
      goalId: id,
      name: 'Monthly',
      amount: 300_000,
      recurrence: { freq: 'monthly', interval: 1, startDate: '2026-12-01', byMonthDays: [1], weekendRule: 'none' },
    });
    expect(sch.status).toBe(201);
    expect((await t.call('POST', '/savings/entries', { goalId: id, type: 'spend', date: TODAY, amount: 0, name: 'x' })).status).toBe(400);
    expect((await t.call('POST', '/savings/entries', { goalId: id, type: 'deposit', date: TODAY, amount: 100_000, name: 'Gift' })).status).toBe(201);

    const detail = (await t.call('GET', `/savings/goals/${id}`)).data;
    expect(detail.summary.balance).toBe(300_000);
    // 3,000 now; deposits of 3,000 on Dec 1, Jan 1 and a 1,000 top-up on Feb 1 reach 10,000
    expect(detail.summary.projectedReachDate).toBe('2027-02-01');
    expect(detail.flows.filter((f: any) => f.upcoming).map((f: any) => f.amount)).toEqual([300_000, 300_000, 100_000]);

    const closed = await t.call('POST', `/savings/goals/${id}/close`, { date: TODAY });
    expect(closed.data).toMatchObject({ completedAt: TODAY, outcome: 'closed', targetAmount: 1_000_000 });
    expect((await t.call('POST', `/savings/goals/${id}/close`, { date: TODAY })).status).toBe(400);
    expect((await t.call('POST', `/savings/goals/${id}/reopen`)).data.completedAt).toBeUndefined();
  });

  it('marks parts as bought with savings, paying the rest in cash', async () => {
    // The demo monitor goal: 4 monthly deposits of 2,500 so far toward a 15,000 monitor
    const before = (await t.call('GET', '/savings/goals/sav_monitor')).data;
    expect(before.summary.target).toBe(1_500_000);
    const saved = before.summary.balance;
    expect(saved).toBeGreaterThan(0);

    const res = await t.call('POST', '/savings/goals/sav_monitor/purchase', { date: TODAY, mode: 'full' });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ completedAt: TODAY, outcome: 'bought_early', targetAmount: 1_500_000 });

    const exp = (await t.call('GET', '/expenses/exp_pc')).data;
    const part = exp.parts.find((p: any) => p.id === 'part_monitor');
    expect(part).toMatchObject({ isPlanned: false, paymentMode: 'full' });
    const pays = exp.payments.filter((p: any) => p.targetId === 'part_monitor');
    expect(pays.find((p: any) => p.savingsGoalId === 'sav_monitor').amount).toBe(saved);
    expect(pays.find((p: any) => !p.savingsGoalId).amount).toBe(1_500_000 - saved);
    expect(exp.savingsGoals[0].status).toBe('completed');

    const after = (await t.call('GET', '/savings/goals/sav_monitor')).data;
    expect(after.summary.balance).toBe(0);
    expect(after.summary.saved).toBe(saved);
    expect((await t.call('POST', '/savings/goals/sav_monitor/purchase', { date: TODAY, mode: 'full' })).status).toBe(400);
  });

  it('checks several purchases at once and still accepts the older single-purchase request', async () => {
    const multi = await t.call('POST', '/affordability', {
      projectionId: 'proj_main',
      purchases: [
        { label: 'Console', date: '2027-01-15', amount: 3_200_000, partId: 'part_console_unit' },
        { label: 'Controller', date: '2027-01-15', amount: 400_000, partId: 'part_console_ctrl' },
      ],
    });
    expect(multi.status).toBe(200);
    expect(multi.data.amount).toBe(3_600_000);
    expect(multi.data.purchases).toHaveLength(2);
    expect(multi.data.timeline.length).toBeGreaterThan(30);

    const single = await t.call('POST', '/affordability', { projectionId: 'proj_main', date: '2027-01-15', amount: 3_600_000 });
    expect(single.status).toBe(200);
    expect(single.data.endBalance).toBe(multi.data.endBalance);
    expect((await t.call('POST', '/affordability', { projectionId: 'proj_main', purchases: [] })).status).toBe(400);
  });

  it('keeps savings in backups, and older backups import with savings off', async () => {
    const backup = (await t.call('GET', '/export/backup.json')).data;
    expect(backup.savingsGoals.length).toBeGreaterThan(0);
    expect(backup.payments.some((p: any) => p.savingsGoalId)).toBe(true);
    const restored = await t.call('POST', '/import/backup.json', backup);
    expect(restored.status).toBe(200);
    expect(restored.data.savingsGoals).toEqual(backup.savingsGoals);
    expect(restored.data.payments).toEqual(backup.payments);

    const old: any = { ...backup, version: 5 };
    for (const k of ['savingsGoals', 'savingsSchedules', 'savingsOverrides', 'savingsEntries']) delete old[k];
    old.projections = backup.projections.map(({ includeSavings: _s, ...p }: any) => p);
    old.payments = backup.payments.map(({ savingsGoalId: _g, ...p }: any) => p);
    const oldImport = await t.call('POST', '/import/backup.json', old);
    expect(oldImport.status).toBe(200);
    expect(oldImport.data.savingsGoals).toEqual([]);
    expect(oldImport.data.projections.every((p: any) => p.includeSavings === false)).toBe(true);
    await t.call('POST', '/import/backup.json', backup);
  });

  it('keeps a goal when its parts or expense are deleted, with the target it had', async () => {
    const goalRes = await t.call('POST', '/savings/goals', {
      name: 'Console',
      kind: 'target',
      icon: '🎮',
      color: '#000',
      targetSource: 'parts',
      expenseId: 'exp_console',
      partIds: ['part_console_unit', 'part_console_ctrl'],
    });
    expect(goalRes.status).toBe(201);
    await t.call('DELETE', '/parts/part_console_ctrl');
    let g = (await t.call('GET', `/savings/goals/${goalRes.data.id}`)).data;
    expect(g.goal.partIds).toEqual(['part_console_unit']);
    expect(g.summary.target).toBe(3_200_000);

    await t.call('DELETE', '/expenses/exp_console');
    g = (await t.call('GET', `/savings/goals/${goalRes.data.id}`)).data;
    expect(g.goal).toMatchObject({ targetSource: 'custom', targetAmount: 3_200_000, partIds: [] });
    expect(g.goal.expenseId).toBeUndefined();
  });
});

describe('migration 7 (Savings page)', () => {
  it('keeps exclusions, leaves old projections without savings and allows savings exclusions', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerity-mig7-'));
    const file = path.join(dir, 'old.sqlite');
    try {
      const old = new DatabaseSync(file);
      old.exec('PRAGMA foreign_keys = ON;');
      old.exec(`CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY, name TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));`);
      for (const m of migrations.filter((x) => x.version <= 6)) {
        old.exec(m.sql);
        old.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(m.version, m.name);
      }
      old.exec(`
        INSERT INTO projections (id, name, start_date, end_date, include_income) VALUES ('p', 'Old', '2026-12-01', '2027-01-31', 1);
        INSERT INTO projection_exclusions (projection_id, source_type, source_id, occurrence_date)
          VALUES ('p', 'income_entry', 'x', '2026-12-15');
      `);
      old.close();

      const db = new Db(file);
      const models = new Models(db);
      const state = models.loadState();
      expect(state.projections[0]).toMatchObject({ includeIncome: true, includeSavings: false });
      expect(state.exclusions).toHaveLength(1);
      expect(state.savingsGoals).toEqual([]);
      models.exclusions.upsert({ projectionId: 'p', sourceType: 'savings_schedule', sourceId: 's', occurrenceDate: '2026-12-20' });
      expect(models.loadState().exclusions).toHaveLength(2);
      models.projections.delete('p');
      expect(models.loadState().exclusions).toHaveLength(0);
      db.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('file backups', () => {
  let dir: string;
  let t: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerity-test-'));
    t = await startServer(path.join(dir, 'ledgerity.sqlite'), dir);
  });
  afterAll(async () => {
    await t.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('creates a backup and restores it after data changes', async () => {
    const before = (await t.call('GET', '/expenses')).data.length;
    const backup = await t.call('POST', '/backups');
    expect(backup.status).toBe(201);
    expect(backup.data.kind).toBe('manual');

    await t.call('POST', '/system/clear');
    expect((await t.call('GET', '/expenses')).data).toHaveLength(0);

    const restored = await t.call('POST', `/backups/${backup.data.fileName}/restore`);
    expect(restored.status).toBe(204);
    expect((await t.call('GET', '/expenses')).data).toHaveLength(before);

    const list = (await t.call('GET', '/backups')).data as any[];
    expect(list.some((b) => b.kind === 'pre-restore')).toBe(true);
  });

  it("restoring a backup keeps this computer's Phone access setting", async () => {
    await t.call('PATCH', '/settings', { lanAccess: true });
    const backup = await t.call('POST', '/backups');
    await t.call('PATCH', '/settings', { lanAccess: false });
    expect((await t.call('POST', `/backups/${backup.data.fileName}/restore`)).status).toBe(204);
    expect((await t.call('GET', '/settings')).data.lanAccess).toBe(false);
  });

  it('refuses path traversal and non-backup files', async () => {
    const r = await t.call('POST', `/backups/${encodeURIComponent('../ledgerity.sqlite')}/restore`);
    expect(r.status).toBe(400);
  });
});

describe('Icons API', () => {
  // A real 1×1 PNG
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const PNG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  let t: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => {
    t = await startServer(':memory:');
  });
  afterAll(async () => {
    await t.close();
  });

  const fetchRaw = (p: string) =>
    fetch(`http://127.0.0.1:${(t.server.address() as AddressInfo).port}/api/v1${p}`);
  const age = (id: string) =>
    t.db.run(`UPDATE icon_images SET created_at = '2000-01-01T00:00:00.000Z' WHERE id = ?`, id);

  it('accepts line icons, initials, pictures and emoji, and rejects broken ones', async () => {
    // A family with skin tones is 23 characters long
    for (const icon of ['i:car', 'i:gamepad-2', 't:AB', 't:Ñ', 'img:0123456789abcdef01234567', '🚗', 'x', '👨🏻‍👩🏻‍👧🏻‍👦🏻']) {
      const r = await t.call('POST', '/expenses', { name: 'Icon test', icon, color: '#0ea5e9' });
      expect(r.status, icon).toBe(201);
      expect(r.data.icon).toBe(icon);
    }
    for (const icon of ['i:Car', 'i:', 't:ABCD', 't:A B', 'img:nothex', 'img:0123', '', 'this text is far, far too long to be one emoji']) {
      const r = await t.call('POST', '/expenses', { name: 'Icon test', icon, color: '#0ea5e9' });
      expect(r.status, icon).toBe(400);
    }
    const src = await t.call('POST', '/income/sources', { name: 'Shop', kind: 'business', icon: 't:SH', color: '#000000' });
    expect(src.status).toBe(201);
    const bad = await t.call('PATCH', `/savings/goals/sav_emergency`, { icon: 'i:bad name' });
    expect(bad.status).toBe(400);
  });

  it('stores an uploaded picture once and serves it with long caching', async () => {
    const up = await t.call('POST', '/icons', { dataUrl: PNG });
    expect(up.status).toBe(201);
    expect(up.data.id).toMatch(/^[a-f0-9]{24}$/);
    const again = await t.call('POST', '/icons', { dataUrl: PNG });
    expect(again.data.id).toBe(up.data.id);

    const res = await fetchRaw(`/icons/${up.data.id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('cache-control')).toContain('immutable');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(bytes.slice(1, 4))).toEqual([0x50, 0x4e, 0x47]); // "PNG"

    expect((await fetchRaw('/icons/0123456789abcdef01234567')).status).toBe(404);
  });

  it('refuses pictures that are not PNG, WebP or JPEG, or are too big', async () => {
    const svg = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}`;
    const html = `data:image/png;base64,${Buffer.from('<html><script>alert(1)</script></html>').toString('base64')}`;
    const huge = `data:image/png;base64,${Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(300 * 1024)]).toString('base64')}`;
    for (const dataUrl of [svg, html, huge, 'not a data url']) {
      expect((await t.call('POST', '/icons', { dataUrl })).status).toBe(400);
    }
  });

  it('removes pictures nothing uses after a day, keeping the ones in use', async () => {
    const used = (await t.call('POST', '/icons', { dataUrl: PNG })).data.id;
    await t.call('PATCH', '/expenses/exp_car', { icon: `img:${used}` });
    const unused = (await t.call('POST', '/icons', { dataUrl: PNG2 })).data.id;
    age(used);
    age(unused);
    // Any upload tidies up
    await t.call('POST', '/icons', { dataUrl: PNG });
    expect((await fetchRaw(`/icons/${used}`)).status).toBe(200);
    expect((await fetchRaw(`/icons/${unused}`)).status).toBe(404);
  });

  it('carries pictures in use through a backup and restore', async () => {
    const id = (await t.call('POST', '/icons', { dataUrl: PNG })).data.id;
    await t.call('PATCH', '/expenses/exp_pc', { icon: `img:${id}` });
    const spare = (await t.call('POST', '/icons', { dataUrl: PNG2 })).data.id;

    const backup = (await t.call('GET', '/export/backup.json')).data;
    expect(backup.version).toBe(10);
    expect(backup.iconImages.map((i: any) => i.id)).toContain(id);
    expect(backup.iconImages.map((i: any) => i.id)).not.toContain(spare);

    await t.call('POST', '/system/clear');
    expect((await fetchRaw(`/icons/${id}`)).status).toBe(404);

    const restored = await t.call('POST', '/import/backup.json', backup);
    expect(restored.status).toBe(200);
    expect(restored.data.expenses.find((e: any) => e.id === 'exp_pc').icon).toBe(`img:${id}`);
    expect((await fetchRaw(`/icons/${id}`)).status).toBe(200);

    // Older backups have no pictures; a picture that isn't a real image is refused
    const { iconImages: _omit, ...old } = backup;
    expect((await t.call('POST', '/import/backup.json', { ...old, version: 6 })).status).toBe(200);
    const tampered = { ...backup, iconImages: [{ id, dataUrl: 'data:image/png;base64,AAAA' }] };
    expect((await t.call('POST', '/import/backup.json', tampered)).status).toBe(400);
  });

  it('gives imported pictures the id of their content, so an id never shows two pictures', async () => {
    const realId = (await t.call('POST', '/icons', { dataUrl: PNG })).data.id;
    const backup = (await t.call('GET', '/export/backup.json')).data;
    // e.g. a backup from the in-browser demo (random ids), with the same picture twice
    const fakeA = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const fakeB = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    const edited = {
      ...backup,
      iconImages: [
        { id: fakeA, dataUrl: PNG },
        { id: fakeB, dataUrl: PNG },
      ],
      expenses: backup.expenses.map((e: any) =>
        e.id === 'exp_pc' ? { ...e, icon: `img:${fakeA}` } : e.id === 'exp_car' ? { ...e, icon: `img:${fakeB}` } : e
      ),
    };
    const restored = await t.call('POST', '/import/backup.json', edited);
    expect(restored.status).toBe(200);
    const icon = (id: string) => restored.data.expenses.find((e: any) => e.id === id).icon;
    expect(icon('exp_pc')).toBe(`img:${realId}`);
    expect(icon('exp_car')).toBe(`img:${realId}`);
    expect((await fetchRaw(`/icons/${fakeA}`)).status).toBe(404);
    expect((await fetchRaw(`/icons/${realId}`)).status).toBe(200);
    const after = (await t.call('GET', '/export/backup.json')).data;
    expect(after.iconImages.map((i: any) => i.id)).toEqual([realId]);
  });
});

describe('REST API: keeping data consistent', () => {
  let t: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => {
    t = await startServer(':memory:');
  });
  afterAll(() => t.close());

  it('rejects dates that do not exist instead of rolling them over', async () => {
    const res = await t.call('POST', '/checkpoints', { projectionId: 'proj_main', date: '2026-02-31', actualBalance: 0 });
    expect(res.status).toBe(400);
    const ok = await t.call('POST', '/checkpoints', { projectionId: 'proj_main', date: '2028-02-29', actualBalance: 0 });
    expect(ok.status).toBe(201);
  });

  it('keeps the sources a checkpoint was added up from, and rejects ones that do not add up', async () => {
    const sources = [{ name: 'Cash', amount: 150_050 }, { amount: 1_200_000 }, { name: 'Card', amount: -250_025 }];
    const bad = await t.call('POST', '/checkpoints', {
      projectionId: 'proj_main', date: '2028-03-01', actualBalance: 1, sources,
    });
    expect(bad.status).toBe(400);
    const ok = await t.call('POST', '/checkpoints', {
      projectionId: 'proj_main', date: '2028-03-01', actualBalance: 1_100_025, sources,
    });
    expect(ok.status).toBe(201);
    expect(ok.data.sources).toEqual(sources);

    // The web client sends null for a balance entered as one amount
    const single = await t.call('POST', '/checkpoints', {
      projectionId: 'proj_main', date: '2028-03-02', actualBalance: 5_000, note: null, sources: null,
    });
    expect(single.status).toBe(201);
    expect(single.data.sources).toBeUndefined();

    // Survives a backup and restore
    const backup = (await t.call('GET', '/export/backup.json')).data;
    expect(backup.checkpoints.find((c: any) => c.id === ok.data.id).sources).toEqual(sources);
    expect((await t.call('POST', '/import/backup.json', backup)).status).toBeLessThan(300);
    const after = (await t.call('GET', '/export/backup.json')).data;
    expect(after.checkpoints.find((c: any) => c.id === ok.data.id).sources).toEqual(sources);
  });

  it('rejects a locale that would break formatting', async () => {
    expect((await t.call('PATCH', '/settings', { locale: 'not a locale!' })).status).toBe(400);
    expect((await t.call('PATCH', '/settings', { locale: 'en-US' })).data.locale).toBe('en-US');
  });

  it('refuses to switch a part with logged payments to another kind', async () => {
    // The Game Pass part is recurring and has payments in the demo data
    const res = await t.call('PATCH', '/parts/part_gamepass', { kind: 'one_time', paymentMode: 'full' });
    expect(res.status).toBe(400);
    expect(res.data.error).toMatch(/payments logged/);
  });

  it('refuses to shorten a plan below an installment that has a payment', async () => {
    const res = await t.call('PATCH', '/plans/plan_pc', { termCount: 1 });
    expect(res.status).toBe(400);
    expect((await t.call('PATCH', '/plans/plan_pc', { termCount: 18 })).status).toBe(200);
  });

  it('answers 400, not a server error, for a payment from a savings goal that does not exist', async () => {
    const res = await t.call('POST', '/payments', {
      date: TODAY,
      amount: 100,
      targetType: 'part',
      targetId: 'part_case',
      savingsGoalId: 'sav_missing',
    });
    expect(res.status).toBe(400);
  });
});

describe('Already paid when adding or editing', () => {
  let t: Awaited<ReturnType<typeof startServer>>;
  let expenseId: string;
  beforeAll(async () => {
    t = await startServer(':memory:');
    expenseId = (await t.call('POST', '/expenses', { name: 'License', icon: '🪪', color: '#000' })).data.id;
  });
  afterAll(() => t.close());

  const part = (extra: object) => ({
    expenseId, name: 'Fee', kind: 'one_time', isPlanned: false, price: 58_500, paymentMode: 'full', ...extra,
  });
  const paymentsOf = async (targetId: string) =>
    (await t.call('GET', `/expenses/${expenseId}`)).data.payments.filter((p: any) => p.targetId.startsWith(targetId));

  it('logs the payment with a new part, and accepts null (sent when not marked)', async () => {
    const res = await t.call('POST', '/parts', part({ alreadyPaid: { date: '2026-11-20', amount: null } }));
    expect(res.status).toBe(201);
    expect(res.data.alreadyPaid).toBeUndefined();
    expect((await paymentsOf(res.data.id)).map((p: any) => [p.date, p.amount, p.targetType])).toEqual([
      ['2026-11-20', 58_500, 'part'],
    ]);
    const plain = await t.call('POST', '/parts', part({ alreadyPaid: null }));
    expect(plain.status).toBe(201);
    expect(await paymentsOf(plain.data.id)).toEqual([]);
  });

  it('saves nothing when the payment is refused', async () => {
    const before = (await t.call('GET', `/expenses/${expenseId}`)).data.parts.length;
    const res = await t.call('POST', '/parts', part({ paymentMode: 'flexible', alreadyPaid: { date: '2026-11-20', amount: 99_999 } }));
    expect(res.status).toBe(400);
    expect((await t.call('GET', `/expenses/${expenseId}`)).data.parts.length).toBe(before);
  });

  it('pays the rest when editing a part that was partly paid', async () => {
    const created = (await t.call('POST', '/parts', part({ paymentMode: 'flexible', alreadyPaid: { date: '2026-11-01', amount: 8_500 } }))).data;
    const edited = await t.call('PATCH', `/parts/${created.id}`, { paymentMode: 'full', alreadyPaid: { date: '2026-11-10' } });
    expect(edited.status).toBe(200);
    expect((await paymentsOf(created.id)).map((p: any) => p.amount).sort()).toEqual([50_000, 8_500].sort());
    // Nothing left to pay now
    expect((await t.call('PATCH', `/parts/${created.id}`, { alreadyPaid: { date: '2026-11-10' } })).status).toBe(400);
  });

  it('marks past recurring dates and plan dues as paid', async () => {
    const fee = await t.call('POST', '/parts', part({
      kind: 'recurring',
      paymentMode: null,
      price: 1_000,
      recurrence: { freq: 'monthly', interval: 1, startDate: '2026-09-01', weekendRule: 'none' },
      alreadyPaid: { date: '2026-11-20' },
    }));
    expect(fee.status).toBe(201);
    expect((await paymentsOf(fee.data.id)).map((p: any) => p.occurrenceDate).sort()).toEqual(['2026-09-01', '2026-10-01', '2026-11-01']);

    const bike = (await t.call('POST', '/parts', part({ price: 300_000, paymentMode: 'installment' }))).data;
    const plan = await t.call('POST', '/plans', {
      expenseId,
      name: 'Card',
      partAllocations: [{ partId: bike.id, amount: 300_000 }],
      principal: 300_000,
      downPayment: 0,
      interestMode: 'none',
      interestValue: 0,
      fees: 0,
      feesSpread: 'all_dues',
      termCount: 3,
      frequency: 'monthly',
      firstDueDate: '2026-10-05',
      weekendRule: 'none',
      alreadyPaid: { date: '2026-11-20' },
    });
    expect(plan.status).toBe(201);
    expect((await paymentsOf(plan.data.id)).map((p: any) => [p.targetId.split(':')[1], p.amount]).sort()).toEqual([
      ['1', 100_000],
      ['2', 100_000],
    ]);
    const detail = (await t.call('GET', `/expenses/${expenseId}`)).data;
    expect(detail.summary.overdueCount).toBe(0);
  });
});
