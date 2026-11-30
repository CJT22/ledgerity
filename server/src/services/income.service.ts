import { z } from 'zod';
import { getIncomeSourceDetail, listIncomeSummaries } from '../../../shared/queries';
import {
  IncomeEntry,
  IncomeSchedule,
  IncomeScheduleOverride,
  IncomeSource,
  IncomeSourceDetailPayload,
  IncomeSourceSummary,
  IncomeValuation,
} from '../../../shared/types';
import { BadRequestError, NotFoundError } from '../lib/errors';
import { applyPatch, uid, withId } from '../lib/util';
import {
  incomeEntryCreateSchema,
  incomeEntryPatchSchema,
  incomeOverrideSchema,
  incomeScheduleCreateSchema,
  incomeSchedulePatchSchema,
  incomeSourceCreateSchema,
  incomeSourcePatchSchema,
  incomeValuationCreateSchema,
  incomeValuationPatchSchema,
} from '../validation/schemas';
import { ServiceContext } from './context';

type Input<S extends z.ZodType> = z.output<S>;

/** Only costs have a category. */
function normalizeCategory<T extends { type: string; category?: string | null }>(row: T): T {
  return row.type === 'cost' ? { ...row, category: row.category ?? 'other' } : { ...row, category: null };
}

export class IncomeService {
  constructor(private readonly ctx: ServiceContext) {}

  private get m() {
    return this.ctx.models;
  }

  // ---- Sources ------------------------------------------------------------

  list(): IncomeSourceSummary[] {
    return listIncomeSummaries(this.m.loadState(), this.ctx.today());
  }

  get(id: string): IncomeSourceDetailPayload {
    this.requireSource(id);
    return getIncomeSourceDetail(this.m.loadState(), id, this.ctx.today());
  }

  private requireSource(id: string): IncomeSource {
    const s = this.m.incomeSources.get(id);
    if (!s) throw new NotFoundError('Income source');
    return s;
  }

  createSource(data: Input<typeof incomeSourceCreateSchema>): IncomeSource {
    const src = withId<IncomeSource>(data, uid('inc'));
    this.m.incomeSources.insert(src);
    return this.m.incomeSources.get(src.id)!;
  }

  updateSource(id: string, patch: Input<typeof incomeSourcePatchSchema>): IncomeSource {
    this.m.incomeSources.update(applyPatch(this.requireSource(id), patch));
    return this.m.incomeSources.get(id)!;
  }

  /**
   * Deletes the source with its schedules, entries and value updates. Linked expenses are kept
   * (only unlinked), and projection exclusions pointing at its schedules or entries are removed.
   */
  deleteSource(id: string): void {
    this.requireSource(id);
    this.ctx.db.transaction(() => {
      const ids = [
        ...this.m.incomeSchedules.list('source_id = ?', id).map((s) => s.id),
        ...this.m.incomeEntries.list('source_id = ?', id).map((e) => e.id),
      ];
      for (const sid of ids) {
        this.m.exclusions.deleteWhere(`source_type IN ('income_schedule', 'income_entry') AND source_id = ?`, sid);
      }
      this.m.incomeSources.delete(id); // children cascade; expenses.income_source_id is SET NULL
    });
  }

  // ---- Schedules ----------------------------------------------------------

  private requireSchedule(id: string): IncomeSchedule {
    const s = this.m.incomeSchedules.get(id);
    if (!s) throw new NotFoundError('Schedule');
    return s;
  }

  createSchedule(data: Input<typeof incomeScheduleCreateSchema>): IncomeSchedule {
    this.requireSource(data.sourceId);
    const sch = withId<IncomeSchedule>(normalizeCategory(data), uid('isch'));
    this.m.incomeSchedules.insert(sch);
    return this.m.incomeSchedules.get(sch.id)!;
  }

  updateSchedule(id: string, patch: Input<typeof incomeSchedulePatchSchema>): IncomeSchedule {
    const updated = normalizeCategory(applyPatch(this.requireSchedule(id), patch));
    this.m.incomeSchedules.update(updated);
    return this.m.incomeSchedules.get(id)!;
  }

  deleteSchedule(id: string): void {
    this.requireSchedule(id);
    this.ctx.db.transaction(() => {
      this.m.exclusions.deleteWhere(`source_type = 'income_schedule' AND source_id = ?`, id);
      this.m.incomeSchedules.delete(id); // per-date changes cascade
    });
  }

  upsertOverride(data: Input<typeof incomeOverrideSchema>): IncomeScheduleOverride {
    this.requireSchedule(data.scheduleId);
    const ov = data as IncomeScheduleOverride;
    this.m.incomeOverrides.upsert(ov);
    return this.m.incomeOverrides.get(ov.scheduleId, ov.originalDate)!;
  }

  deleteOverride(scheduleId: string, originalDate: string): void {
    if (!this.m.incomeOverrides.delete(scheduleId, originalDate)) throw new NotFoundError('Change');
  }

  // ---- Entries ------------------------------------------------------------

  private requireEntry(id: string): IncomeEntry {
    const e = this.m.incomeEntries.get(id);
    if (!e) throw new NotFoundError('Entry');
    return e;
  }

  private checkEntryType(sourceId: string, type: IncomeEntry['type']): void {
    const src = this.requireSource(sourceId);
    if ((type === 'contribution' || type === 'withdrawal') && src.kind !== 'investment') {
      throw new BadRequestError('Contributions and withdrawals are only for investments');
    }
  }

  createEntry(data: Input<typeof incomeEntryCreateSchema>): IncomeEntry {
    this.checkEntryType(data.sourceId, data.type);
    const entry = withId<IncomeEntry>(normalizeCategory(data), uid('ient'));
    this.m.incomeEntries.insert(entry);
    return this.m.incomeEntries.get(entry.id)!;
  }

  updateEntry(id: string, patch: Input<typeof incomeEntryPatchSchema>): IncomeEntry {
    const updated = normalizeCategory(applyPatch(this.requireEntry(id), patch));
    if (patch.type) this.checkEntryType(updated.sourceId, updated.type);
    this.m.incomeEntries.update(updated);
    return this.m.incomeEntries.get(id)!;
  }

  deleteEntry(id: string): void {
    this.requireEntry(id);
    this.ctx.db.transaction(() => {
      this.m.exclusions.deleteWhere(`source_type = 'income_entry' AND source_id = ?`, id);
      this.m.incomeEntries.delete(id);
    });
  }

  // ---- Investment value updates -------------------------------------------

  private requireValuation(id: string): IncomeValuation {
    const v = this.m.incomeValuations.get(id);
    if (!v) throw new NotFoundError('Value update');
    return v;
  }

  createValuation(data: Input<typeof incomeValuationCreateSchema>): IncomeValuation {
    this.requireSource(data.sourceId);
    const v = withId<IncomeValuation>(data, uid('ival'));
    this.m.incomeValuations.insert(v);
    return this.m.incomeValuations.get(v.id)!;
  }

  updateValuation(id: string, patch: Input<typeof incomeValuationPatchSchema>): IncomeValuation {
    this.m.incomeValuations.update(applyPatch(this.requireValuation(id), patch));
    return this.m.incomeValuations.get(id)!;
  }

  deleteValuation(id: string): void {
    if (!this.m.incomeValuations.delete(id)) throw new NotFoundError('Value update');
  }
}
