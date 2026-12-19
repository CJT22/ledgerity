/**
 * Models: repositories that map SQLite rows to the shared domain types.
 * They contain no business rules; see ../services for those.
 */
import { DEFAULT_SETTINGS, EXPORT_VERSION } from '../../../shared/defaults';
import { IconImage, parseIconImageDataUrl, referencedImageIds } from '../../../shared/icons';
import {
  AppState,
  BalanceCheckpoint,
  Expense,
  IncomeEntry,
  IncomeSchedule,
  IncomeScheduleOverride,
  IncomeSource,
  IncomeValuation,
  InstallmentAdvance,
  InstallmentPlan,
  LinkedExclusion,
  OccurrenceOverride,
  Part,
  Payment,
  PlanCharge,
  Projection,
  ProjectionItem,
  SavingsEntry,
  SavingsGoal,
  SavingsSchedule,
  SavingsScheduleOverride,
  Settings,
} from '../../../shared/types';
import { Db } from '../db/connection';
import { col, TableRepo } from './tableRepo';

export class SettingsRepo {
  constructor(private readonly db: Db) {}

  get(): Settings {
    const rows = this.db.all<{ key: string; value_json: string }>('SELECT key, value_json FROM settings');
    const stored: Record<string, unknown> = {};
    for (const r of rows) stored[r.key] = JSON.parse(r.value_json);
    // Unknown keys are ignored; missing keys fall back to defaults (new settings need no migration)
    const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const k of Object.keys(DEFAULT_SETTINGS)) {
      if (k in stored) out[k] = stored[k];
    }
    // "system" was removed in 2.3.0: anything but light means dark
    if (out.theme !== 'light') out.theme = 'dark';
    // A locale saved before it was validated could break every page that formats money or dates
    try {
      new Intl.NumberFormat(String(out.locale));
    } catch {
      out.locale = DEFAULT_SETTINGS.locale;
    }
    return out as unknown as Settings;
  }

  set(patch: Partial<Settings>): void {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      this.db.run(
        `INSERT INTO settings (key, value_json) VALUES (?, ?)
         ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json`,
        key,
        JSON.stringify(value)
      );
    }
  }

  deleteAll(): void {
    this.db.run('DELETE FROM settings');
  }
}

export class ExpensesRepo extends TableRepo<Expense> {
  constructor(db: Db) {
    super(db, 'expenses', [
      col('id', 'id'),
      col('name', 'name'),
      col('description', 'description'),
      col('icon', 'icon'),
      col('color', 'color'),
      col('archived', 'archived', 'bool'),
      col('notes', 'notes'),
      col('incomeSourceId', 'income_source_id'),
    ]);
  }
}

export class PartsRepo extends TableRepo<Part> {
  constructor(db: Db) {
    super(db, 'parts', [
      col('id', 'id'),
      col('expenseId', 'expense_id'),
      col('name', 'name'),
      col('notes', 'notes'),
      col('kind', 'kind'),
      col('isPlanned', 'is_planned', 'bool'),
      col('price', 'price_minor', 'int'),
      col('paymentMode', 'payment_mode', 'text', 'null'),
      col('recurrence', 'recurrence_json', 'json'),
    ]);
  }
}

type PlanRow = Omit<InstallmentPlan, 'partAllocations' | 'charges'>;
type ChargeRow = PlanCharge & { planId: string };

/** Installment plans, including their part allocations and charges. */
export class PlansRepo {
  private readonly base: TableRepo<PlanRow>;
  private readonly charges: TableRepo<ChargeRow>;

  constructor(private readonly db: Db) {
    this.base = new TableRepo<PlanRow>(db, 'installment_plans', [
      col('id', 'id'),
      col('expenseId', 'expense_id'),
      col('name', 'name'),
      col('principal', 'principal_minor', 'int'),
      col('downPayment', 'down_payment_minor', 'int'),
      col('downPaymentDate', 'down_payment_date'),
      col('interestMode', 'interest_mode'),
      col('interestValue', 'interest_value', 'real'),
      col('installmentAmount', 'installment_amount_minor', 'int'),
      col('fees', 'fees_minor', 'int'),
      col('feesSpread', 'fees_spread'),
      col('termCount', 'term_count', 'int'),
      col('frequency', 'frequency'),
      col('firstDueDate', 'first_due_date'),
      col('weekendRule', 'weekend_rule'),
      col('notes', 'notes'),
    ]);
    this.charges = new TableRepo<ChargeRow>(db, 'plan_charges', [
      col('id', 'id'),
      col('planId', 'plan_id'),
      col('date', 'date'),
      col('amount', 'amount_minor', 'int'),
      col('reason', 'reason'),
    ]);
  }

  private hydrate(rows: PlanRow[]): InstallmentPlan[] {
    if (rows.length === 0) return [];
    const allocs = this.db.all<{ plan_id: string; part_id: string; allocated_minor: number }>(
      'SELECT plan_id, part_id, allocated_minor FROM plan_parts ORDER BY rowid'
    );
    const charges = this.charges.list();
    return rows.map((p) => ({
      ...p,
      partAllocations: allocs
        .filter((a) => a.plan_id === p.id)
        .map((a) => ({ partId: a.part_id, amount: Number(a.allocated_minor) })),
      charges: charges
        .filter((c) => c.planId === p.id)
        .map(({ planId: _planId, ...c }) => c),
    }));
  }

  list(): InstallmentPlan[] {
    return this.hydrate(this.base.list());
  }

  get(id: string): InstallmentPlan | undefined {
    const row = this.base.get(id);
    return row ? this.hydrate([row])[0] : undefined;
  }

  private writeChildren(plan: InstallmentPlan): void {
    this.db.run('DELETE FROM plan_parts WHERE plan_id = ?', plan.id);
    const seen = new Set<string>();
    for (const a of plan.partAllocations) {
      if (seen.has(a.partId)) continue; // one row per part
      seen.add(a.partId);
      this.db.run(
        'INSERT INTO plan_parts (plan_id, part_id, allocated_minor) VALUES (?, ?, ?)',
        plan.id,
        a.partId,
        Math.round(a.amount)
      );
    }
    const keep = new Set(plan.charges.map((c) => c.id));
    for (const existing of this.charges.list('plan_id = ?', plan.id)) {
      if (!keep.has(existing.id)) this.charges.delete(existing.id);
    }
    for (const c of plan.charges) this.charges.upsert({ ...c, planId: plan.id });
  }

  insert(plan: InstallmentPlan): void {
    const { partAllocations: _a, charges: _c, ...row } = plan;
    this.base.insert(row);
    this.writeChildren(plan);
  }

  update(plan: InstallmentPlan): boolean {
    const { partAllocations: _a, charges: _c, ...row } = plan;
    const ok = this.base.update(row);
    if (ok) this.writeChildren(plan);
    return ok;
  }

  delete(id: string): boolean {
    return this.base.delete(id); // allocations & charges cascade
  }

  deleteByExpense(expenseId: string): void {
    this.base.deleteWhere('expense_id = ?', expenseId);
  }

  deleteAll(): void {
    this.base.deleteAll();
  }
}

export class PaymentsRepo extends TableRepo<Payment> {
  constructor(db: Db) {
    super(db, 'payments', [
      col('id', 'id'),
      col('date', 'date'),
      col('amount', 'amount_minor', 'int'),
      col('note', 'note'),
      col('targetType', 'target_type'),
      col('targetId', 'target_id'),
      col('occurrenceDate', 'occurrence_date'),
      col('savingsGoalId', 'savings_goal_id'),
    ]);
  }
}

type ProjectionRowBase = Omit<Projection, 'startSources'>;

/** Projections, including their start sources (kept in entry order). */
export class ProjectionsRepo {
  private readonly base: TableRepo<ProjectionRowBase>;

  constructor(private readonly db: Db) {
    this.base = new TableRepo<ProjectionRowBase>(db, 'projections', [
      col('id', 'id'),
      col('name', 'name'),
      col('startDate', 'start_date'),
      col('endDate', 'end_date'),
      col('parentProjectionId', 'parent_projection_id', 'text', 'null'),
      col('includeExpenseDues', 'include_expense_dues', 'bool'),
      col('includeIncome', 'include_income', 'bool'),
      col('includeSavings', 'include_savings', 'bool'),
      col('startNote', 'start_note'),
      col('endNote', 'end_note'),
      col('rolling', 'rolling', 'bool'),
      col('rollingMonths', 'rolling_months', 'int'),
    ]);
  }

  private hydrate(rows: ProjectionRowBase[]): Projection[] {
    if (rows.length === 0) return [];
    const sources = this.db.all<{
      projection_id: string;
      label: string;
      amount_minor: number;
    }>('SELECT projection_id, label, amount_minor FROM projection_start_sources ORDER BY rowid');
    return rows.map((p) => ({
      ...p,
      startSources: sources
        .filter((s) => s.projection_id === p.id)
        .map((s) => ({ label: s.label, amount: Number(s.amount_minor) })),
    }));
  }

  list(): Projection[] {
    return this.hydrate(this.base.list());
  }

  get(id: string): Projection | undefined {
    const row = this.base.get(id);
    return row ? this.hydrate([row])[0] : undefined;
  }

  private writeSources(p: Projection): void {
    this.db.run('DELETE FROM projection_start_sources WHERE projection_id = ?', p.id);
    for (const s of p.startSources) {
      this.db.run(
        'INSERT INTO projection_start_sources (projection_id, label, amount_minor) VALUES (?, ?, ?)',
        p.id,
        s.label,
        Math.round(s.amount)
      );
    }
  }

  insert(p: Projection): void {
    const { startSources: _s, ...row } = p;
    this.base.insert(row);
    this.writeSources(p);
  }

  update(p: Projection): boolean {
    const { startSources: _s, ...row } = p;
    const ok = this.base.update(row);
    if (ok) this.writeSources(p);
    return ok;
  }

  delete(id: string): boolean {
    return this.base.delete(id); // children cascade; scenario parents are SET NULL
  }

  deleteAll(): void {
    this.base.deleteAll();
  }
}

export class ProjectionItemsRepo extends TableRepo<ProjectionItem> {
  constructor(db: Db) {
    super(db, 'projection_items', [
      col('id', 'id'),
      col('projectionId', 'projection_id'),
      col('type', 'type'),
      col('name', 'name'),
      col('amount', 'amount_minor', 'int'),
      col('note', 'note'),
      col('recurrence', 'recurrence_json', 'json'),
    ]);
  }
}

export class OverridesRepo extends TableRepo<OccurrenceOverride> {
  constructor(db: Db) {
    super(
      db,
      'occurrence_overrides',
      [
        col('itemId', 'item_id'),
        col('originalDate', 'original_date'),
        col('skipped', 'skipped', 'bool'),
        col('movedToDate', 'moved_to_date'),
        col('plannedAmount', 'planned_amount_minor', 'int'),
        col('note', 'note'),
      ],
      ['itemId', 'originalDate']
    );
  }
}

export class ExclusionsRepo extends TableRepo<LinkedExclusion> {
  constructor(db: Db) {
    super(
      db,
      'projection_exclusions',
      [
        col('projectionId', 'projection_id'),
        col('sourceType', 'source_type'),
        col('sourceId', 'source_id'),
        col('occurrenceDate', 'occurrence_date'),
      ],
      ['projectionId', 'sourceType', 'sourceId', 'occurrenceDate'],
      false
    );
  }
}

export class CheckpointsRepo extends TableRepo<BalanceCheckpoint> {
  constructor(db: Db) {
    super(db, 'balance_checkpoints', [
      col('id', 'id'),
      col('projectionId', 'projection_id'),
      col('date', 'date'),
      col('actualBalance', 'actual_balance_minor', 'int'),
      col('note', 'note'),
      col('sources', 'sources_json', 'json'),
    ]);
  }
}

export class AdvancesRepo extends TableRepo<InstallmentAdvance> {
  constructor(db: Db) {
    super(db, 'projection_advances', [
      col('id', 'id'),
      col('projectionId', 'projection_id'),
      col('planId', 'plan_id'),
      col('dates', 'dates_json', 'json'),
      col('pays', 'pays'),
      col('note', 'note'),
    ]);
  }
}

export class IncomeSourcesRepo extends TableRepo<IncomeSource> {
  constructor(db: Db) {
    super(db, 'income_sources', [
      col('id', 'id'),
      col('name', 'name'),
      col('kind', 'kind'),
      col('description', 'description'),
      col('icon', 'icon'),
      col('color', 'color'),
      col('archived', 'archived', 'bool'),
      col('notes', 'notes'),
    ]);
  }
}

export class IncomeSchedulesRepo extends TableRepo<IncomeSchedule> {
  constructor(db: Db) {
    super(db, 'income_schedules', [
      col('id', 'id'),
      col('sourceId', 'source_id'),
      col('name', 'name'),
      col('type', 'type'),
      col('amount', 'amount_minor', 'int'),
      col('category', 'category'),
      col('recurrence', 'recurrence_json', 'json'),
      col('note', 'note'),
    ]);
  }
}

export class IncomeOverridesRepo extends TableRepo<IncomeScheduleOverride> {
  constructor(db: Db) {
    super(
      db,
      'income_schedule_overrides',
      [
        col('scheduleId', 'schedule_id'),
        col('originalDate', 'original_date'),
        col('skipped', 'skipped', 'bool'),
        col('movedToDate', 'moved_to_date'),
        col('amount', 'amount_minor', 'int'),
        col('note', 'note'),
      ],
      ['scheduleId', 'originalDate']
    );
  }
}

export class IncomeEntriesRepo extends TableRepo<IncomeEntry> {
  constructor(db: Db) {
    super(db, 'income_entries', [
      col('id', 'id'),
      col('sourceId', 'source_id'),
      col('type', 'type'),
      col('date', 'date'),
      col('amount', 'amount_minor', 'int'),
      col('name', 'name'),
      col('category', 'category'),
      col('note', 'note'),
    ]);
  }
}

export class IncomeValuationsRepo extends TableRepo<IncomeValuation> {
  constructor(db: Db) {
    super(db, 'income_valuations', [
      col('id', 'id'),
      col('sourceId', 'source_id'),
      col('date', 'date'),
      col('value', 'value_minor', 'int'),
      col('note', 'note'),
    ]);
  }
}

export class SavingsGoalsRepo extends TableRepo<SavingsGoal> {
  constructor(db: Db) {
    super(db, 'savings_goals', [
      col('id', 'id'),
      col('name', 'name'),
      col('kind', 'kind'),
      col('icon', 'icon'),
      col('color', 'color'),
      col('targetSource', 'target_source'),
      col('targetAmount', 'target_minor', 'int'),
      col('targetDate', 'target_date'),
      col('expenseId', 'expense_id'),
      col('partIds', 'part_ids_json', 'json'),
      col('completedAt', 'completed_at'),
      col('outcome', 'outcome'),
      col('notes', 'notes'),
    ]);
  }
}

export class SavingsSchedulesRepo extends TableRepo<SavingsSchedule> {
  constructor(db: Db) {
    super(db, 'savings_schedules', [
      col('id', 'id'),
      col('goalId', 'goal_id'),
      col('name', 'name'),
      col('amount', 'amount_minor', 'int'),
      col('recurrence', 'recurrence_json', 'json'),
      col('note', 'note'),
    ]);
  }
}

export class SavingsOverridesRepo extends TableRepo<SavingsScheduleOverride> {
  constructor(db: Db) {
    super(
      db,
      'savings_schedule_overrides',
      [
        col('scheduleId', 'schedule_id'),
        col('originalDate', 'original_date'),
        col('skipped', 'skipped', 'bool'),
        col('movedToDate', 'moved_to_date'),
        col('amount', 'amount_minor', 'int'),
        col('note', 'note'),
      ],
      ['scheduleId', 'originalDate']
    );
  }
}

export class SavingsEntriesRepo extends TableRepo<SavingsEntry> {
  constructor(db: Db) {
    super(db, 'savings_entries', [
      col('id', 'id'),
      col('goalId', 'goal_id'),
      col('type', 'type'),
      col('date', 'date'),
      col('amount', 'amount_minor', 'int'),
      col('name', 'name'),
      col('note', 'note'),
    ]);
  }
}

/** Icons in use, as `img:<id>` values; anything else stored in an icon column is ignored. */
const ICONS_IN_USE_SQL = `
  SELECT icon FROM expenses
  UNION SELECT icon FROM income_sources
  UNION SELECT icon FROM savings_goals`;

/** Uploaded icon pictures, keyed by a hash of their content. */
export class IconImagesRepo {
  constructor(private readonly db: Db) {}

  get(id: string): { mime: string; base64: string } | undefined {
    const row = this.db.get<{ mime: string; data_base64: string }>(
      'SELECT mime, data_base64 FROM icon_images WHERE id = ?',
      id
    );
    return row ? { mime: row.mime, base64: row.data_base64 } : undefined;
  }

  /**
   * Stores a picture. If the same picture (same id) is already there, its upload time is renewed
   * instead, so an old unused copy picked again in a form isn't pruned before the form is saved.
   */
  insert(id: string, mime: string, base64: string): void {
    this.db.run(
      `INSERT INTO icon_images (id, mime, data_base64) VALUES (?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      id,
      mime,
      base64
    );
  }

  /** Pictures that some expense, income source or savings goal uses, for backups. */
  listInUse(): IconImage[] {
    const inUse = referencedImageIds(this.db.all<{ icon: string }>(ICONS_IN_USE_SQL).map((r) => r.icon));
    const out: IconImage[] = [];
    for (const id of inUse) {
      const row = this.get(id);
      if (row) out.push({ id, dataUrl: `data:${row.mime};base64,${row.base64}` });
    }
    return out;
  }

  /**
   * Deletes pictures nothing uses that were uploaded before `before` (ISO timestamp). The grace
   * period keeps a picture that was just uploaded in a form that hasn't been saved yet.
   */
  pruneUnused(before: string): number {
    const inUse = referencedImageIds(this.db.all<{ icon: string }>(ICONS_IN_USE_SQL).map((r) => r.icon));
    let removed = 0;
    for (const r of this.db.all<{ id: string }>('SELECT id FROM icon_images WHERE created_at < ?', before)) {
      if (!inUse.has(r.id)) removed += this.db.run('DELETE FROM icon_images WHERE id = ?', r.id).changes;
    }
    return removed;
  }

  deleteAll(): void {
    this.db.run('DELETE FROM icon_images');
  }
}

/** Recent deletes that can still be undone (see shared/undo.ts). */
export class UndoLogRepo {
  constructor(private readonly db: Db) {}

  insert(token: string, patchJson: string): void {
    this.db.run('INSERT INTO undo_log (token, patch_json) VALUES (?, ?)', token, patchJson);
  }

  /** The patch, if the token exists and was saved at or after `notBefore` (ISO timestamp). */
  get(token: string, notBefore: string): string | undefined {
    return this.db.get<{ patch_json: string }>(
      'SELECT patch_json FROM undo_log WHERE token = ? AND created_at >= ?',
      token,
      notBefore
    )?.patch_json;
  }

  delete(token: string): void {
    this.db.run('DELETE FROM undo_log WHERE token = ?', token);
  }

  /** Forgets deletes saved before `before` (ISO timestamp). */
  prune(before: string): void {
    this.db.run('DELETE FROM undo_log WHERE created_at < ?', before);
  }

  deleteAll(): void {
    this.db.run('DELETE FROM undo_log');
  }
}

/** All repositories bound to one database. */
export class Models {
  readonly settings: SettingsRepo;
  readonly expenses: ExpensesRepo;
  readonly parts: PartsRepo;
  readonly plans: PlansRepo;
  readonly payments: PaymentsRepo;
  readonly projections: ProjectionsRepo;
  readonly items: ProjectionItemsRepo;
  readonly overrides: OverridesRepo;
  readonly exclusions: ExclusionsRepo;
  readonly checkpoints: CheckpointsRepo;
  readonly advances: AdvancesRepo;
  readonly incomeSources: IncomeSourcesRepo;
  readonly incomeSchedules: IncomeSchedulesRepo;
  readonly incomeOverrides: IncomeOverridesRepo;
  readonly incomeEntries: IncomeEntriesRepo;
  readonly incomeValuations: IncomeValuationsRepo;
  readonly savingsGoals: SavingsGoalsRepo;
  readonly savingsSchedules: SavingsSchedulesRepo;
  readonly savingsOverrides: SavingsOverridesRepo;
  readonly savingsEntries: SavingsEntriesRepo;
  readonly iconImages: IconImagesRepo;
  readonly undoLog: UndoLogRepo;

  constructor(readonly db: Db) {
    this.settings = new SettingsRepo(db);
    this.expenses = new ExpensesRepo(db);
    this.parts = new PartsRepo(db);
    this.plans = new PlansRepo(db);
    this.payments = new PaymentsRepo(db);
    this.projections = new ProjectionsRepo(db);
    this.items = new ProjectionItemsRepo(db);
    this.overrides = new OverridesRepo(db);
    this.exclusions = new ExclusionsRepo(db);
    this.checkpoints = new CheckpointsRepo(db);
    this.advances = new AdvancesRepo(db);
    this.incomeSources = new IncomeSourcesRepo(db);
    this.incomeSchedules = new IncomeSchedulesRepo(db);
    this.incomeOverrides = new IncomeOverridesRepo(db);
    this.incomeEntries = new IncomeEntriesRepo(db);
    this.incomeValuations = new IncomeValuationsRepo(db);
    this.savingsGoals = new SavingsGoalsRepo(db);
    this.savingsSchedules = new SavingsSchedulesRepo(db);
    this.savingsOverrides = new SavingsOverridesRepo(db);
    this.savingsEntries = new SavingsEntriesRepo(db);
    this.iconImages = new IconImagesRepo(db);
    this.undoLog = new UndoLogRepo(db);
  }

  /**
   * Full snapshot, the shape the shared query layer works on. Icon pictures are left out
   * (every read would carry them); exports add them with iconImages.listInUse().
   */
  loadState(): AppState {
    return {
      version: EXPORT_VERSION,
      settings: this.settings.get(),
      expenses: this.expenses.list(),
      parts: this.parts.list(),
      plans: this.plans.list(),
      payments: this.payments.list(),
      projections: this.projections.list(),
      projectionItems: this.items.list(),
      overrides: this.overrides.list(),
      exclusions: this.exclusions.list(),
      checkpoints: this.checkpoints.list(),
      advances: this.advances.list(),
      incomeSources: this.incomeSources.list(),
      incomeSchedules: this.incomeSchedules.list(),
      incomeOverrides: this.incomeOverrides.list(),
      incomeEntries: this.incomeEntries.list(),
      incomeValuations: this.incomeValuations.list(),
      savingsGoals: this.savingsGoals.list(),
      savingsSchedules: this.savingsSchedules.list(),
      savingsOverrides: this.savingsOverrides.list(),
      savingsEntries: this.savingsEntries.list(),
    };
  }

  /**
   * Replaces ALL data with `state` in one transaction. With `keepIconImages` (undo), uploaded
   * pictures are left alone instead of being replaced by `state.iconImages`.
   */
  replaceState(state: AppState, opts: { keepIconImages?: boolean } = {}): void {
    this.db.transaction(() => {
      // Children first is not required (FK cascades), but clear everything explicitly
      this.payments.deleteAll();
      this.projections.deleteAll();
      this.expenses.deleteAll();
      this.incomeSources.deleteAll(); // schedules, overrides, entries, values cascade
      this.savingsGoals.deleteAll(); // schedules, overrides, entries cascade
      if (!opts.keepIconImages) this.iconImages.deleteAll();
      this.settings.deleteAll();

      this.settings.set(state.settings);

      // Icons that point at a picture the backup doesn't have show a placeholder
      if (!opts.keepIconImages) {
        for (const img of state.iconImages ?? []) {
          const parsed = parseIconImageDataUrl(img.dataUrl);
          if (parsed) this.iconImages.insert(img.id, parsed.mime, parsed.base64);
        }
      }

      // Income sources before expenses, which may link to them
      const sourceIds = new Set<string>();
      for (const src of state.incomeSources ?? []) {
        this.incomeSources.insert(src);
        sourceIds.add(src.id);
      }
      const scheduleIds = new Set<string>();
      for (const sch of state.incomeSchedules ?? []) {
        if (!sourceIds.has(sch.sourceId)) continue;
        this.incomeSchedules.insert(sch);
        scheduleIds.add(sch.id);
      }
      for (const ov of state.incomeOverrides ?? []) {
        if (scheduleIds.has(ov.scheduleId)) this.incomeOverrides.upsert(ov);
      }
      for (const en of state.incomeEntries ?? []) if (sourceIds.has(en.sourceId)) this.incomeEntries.insert(en);
      for (const v of state.incomeValuations ?? []) if (sourceIds.has(v.sourceId)) this.incomeValuations.insert(v);

      for (const e of state.expenses) {
        const linkOk = e.incomeSourceId && sourceIds.has(e.incomeSourceId);
        this.expenses.insert({ ...e, incomeSourceId: linkOk ? e.incomeSourceId : null });
      }
      const expenseIds = new Set(state.expenses.map((e) => e.id));
      for (const p of state.parts) if (expenseIds.has(p.expenseId)) this.parts.insert(p);
      const partIds = new Set(state.parts.filter((p) => expenseIds.has(p.expenseId)).map((p) => p.id));
      for (const pl of state.plans) {
        if (!expenseIds.has(pl.expenseId)) continue;
        this.plans.insert({
          ...pl,
          partAllocations: pl.partAllocations.filter((a) => partIds.has(a.partId)),
        });
      }
      // Savings goals after expenses (they may save for one), before payments (made from them)
      const goalIds = new Set<string>();
      for (const g of state.savingsGoals ?? []) {
        const expenseOk = g.expenseId && expenseIds.has(g.expenseId);
        this.savingsGoals.insert({
          ...g,
          expenseId: expenseOk ? g.expenseId : null,
          partIds: expenseOk ? g.partIds.filter((id) => partIds.has(id)) : [],
        });
        goalIds.add(g.id);
      }
      const savingsScheduleIds = new Set<string>();
      for (const sch of state.savingsSchedules ?? []) {
        if (!goalIds.has(sch.goalId)) continue;
        this.savingsSchedules.insert(sch);
        savingsScheduleIds.add(sch.id);
      }
      for (const ov of state.savingsOverrides ?? []) {
        if (savingsScheduleIds.has(ov.scheduleId)) this.savingsOverrides.upsert(ov);
      }
      for (const en of state.savingsEntries ?? []) if (goalIds.has(en.goalId)) this.savingsEntries.insert(en);

      for (const pay of state.payments) {
        const goalOk = pay.savingsGoalId && goalIds.has(pay.savingsGoalId);
        this.payments.insert({ ...pay, savingsGoalId: goalOk ? pay.savingsGoalId : null });
      }

      // Insert parents before their scenarios so the self-reference FK is satisfied
      const projIds = new Set(state.projections.map((p) => p.id));
      const inserted = new Set<string>();
      let pending = [...state.projections];
      while (pending.length) {
        const waiting = pending.filter(
          (p) => p.parentProjectionId && projIds.has(p.parentProjectionId) && !inserted.has(p.parentProjectionId)
        );
        const ready = pending.filter((p) => !waiting.includes(p));
        // A cycle in parent links leaves nothing ready: break it rather than fail the restore
        const batch = ready.length ? ready : waiting.map((p) => ({ ...p, parentProjectionId: null }));
        for (const p of batch) {
          const parentOk = p.parentProjectionId && projIds.has(p.parentProjectionId);
          this.projections.insert({ ...p, parentProjectionId: parentOk ? p.parentProjectionId : null });
          inserted.add(p.id);
        }
        pending = ready.length ? waiting : [];
      }

      const itemIds = new Set<string>();
      for (const it of state.projectionItems) {
        if (!projIds.has(it.projectionId)) continue;
        this.items.insert(it);
        itemIds.add(it.id);
      }
      for (const ov of state.overrides) if (itemIds.has(ov.itemId)) this.overrides.upsert(ov);
      for (const ex of state.exclusions) if (projIds.has(ex.projectionId)) this.exclusions.upsert(ex);
      for (const cp of state.checkpoints) if (projIds.has(cp.projectionId)) this.checkpoints.insert(cp);
      const planIds = new Set(state.plans.filter((pl) => expenseIds.has(pl.expenseId)).map((pl) => pl.id));
      for (const adv of state.advances ?? []) {
        if (projIds.has(adv.projectionId) && planIds.has(adv.planId)) this.advances.insert(adv);
      }
    });
  }
}
