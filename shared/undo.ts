/**
 * Undo after delete.
 *
 * A delete can remove or change records in several places (deleting an expense takes its parts,
 * plans and payments, and unlinks savings goals that saved for it). Rather than teach every
 * delete how to reverse itself, the state before and after the delete is compared, and the
 * difference is kept as an UndoPatch. Undoing puts back exactly what the delete removed or
 * changed, with the same ids, and nothing else.
 *
 * Undo is refused, with nothing changed, when it would clash with what happened since: a record
 * the delete changed has been changed again, an id is in use again, or something a restored
 * record belongs to (its expense, plan, source, goal or projection) is gone.
 */
import type { IconImage } from './icons';
import { AppState } from './types';

/** How long a delete can be undone. */
export const UNDO_WINDOW_MS = 10 * 60 * 1000;

type Row = Record<string, unknown>;

/** Every list in AppState that a delete can touch, with how its records are identified. */
const COLLECTIONS = {
  expenses: (r: Row) => String(r.id),
  parts: (r: Row) => String(r.id),
  plans: (r: Row) => String(r.id),
  payments: (r: Row) => String(r.id),
  projections: (r: Row) => String(r.id),
  projectionItems: (r: Row) => String(r.id),
  overrides: (r: Row) => `${r.itemId}|${r.originalDate}`,
  exclusions: (r: Row) => `${r.projectionId}|${r.sourceType}|${r.sourceId}|${r.occurrenceDate}`,
  checkpoints: (r: Row) => String(r.id),
  advances: (r: Row) => String(r.id),
  incomeSources: (r: Row) => String(r.id),
  incomeSchedules: (r: Row) => String(r.id),
  incomeOverrides: (r: Row) => `${r.scheduleId}|${r.originalDate}`,
  incomeEntries: (r: Row) => String(r.id),
  incomeValuations: (r: Row) => String(r.id),
  savingsGoals: (r: Row) => String(r.id),
  savingsSchedules: (r: Row) => String(r.id),
  savingsOverrides: (r: Row) => `${r.scheduleId}|${r.originalDate}`,
  savingsEntries: (r: Row) => String(r.id),
} as const;

export type UndoCollection = keyof typeof COLLECTIONS;
const COLLECTION_NAMES = Object.keys(COLLECTIONS) as UndoCollection[];

export interface UndoPatch {
  /** Records the delete removed, with where they were in their list. */
  removed: Partial<Record<UndoCollection, { index: number; record: Row }[]>>;
  /** Records the delete changed: as they were before, and right after. */
  changed: Partial<Record<UndoCollection, { before: Row; after: Row }[]>>;
  /** Records the delete added (none today; kept so the patch is complete). */
  added: Partial<Record<UndoCollection, Row[]>>;
  /** Uploaded pictures the restored records use, in case they were cleaned up meanwhile. */
  images?: IconImage[];
}

/** JSON with sorted keys and absent/null fields dropped: the same record always compares equal. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const out: Row = {};
      for (const k of Object.keys(v as Row).sort()) {
        const x = (v as Row)[k];
        if (x !== null && x !== undefined) out[k] = x;
      }
      return out;
    }
    return v;
  });
}

const listOf = (state: AppState, c: UndoCollection): Row[] => ((state[c] ?? []) as unknown as Row[]);

/** What changed between `before` and `after` (null when nothing did). */
export function diffStates(before: AppState, after: AppState): UndoPatch | null {
  const patch: UndoPatch = { removed: {}, changed: {}, added: {} };
  let any = false;
  for (const c of COLLECTION_NAMES) {
    const key = COLLECTIONS[c];
    const beforeList = listOf(before, c);
    const afterByKey = new Map(listOf(after, c).map((r) => [key(r), r]));
    const beforeKeys = new Set<string>();
    beforeList.forEach((record, index) => {
      const k = key(record);
      beforeKeys.add(k);
      const now = afterByKey.get(k);
      if (!now) {
        (patch.removed[c] ??= []).push({ index, record });
        any = true;
      } else if (canonical(now) !== canonical(record)) {
        (patch.changed[c] ??= []).push({ before: record, after: now });
        any = true;
      }
    });
    for (const [k, record] of afterByKey) {
      if (!beforeKeys.has(k)) {
        (patch.added[c] ??= []).push(record);
        any = true;
      }
    }
  }
  return any ? patch : null;
}

/** Icons (`img:<id>` and others) used by records the patch would bring back. */
export function iconsInPatch(patch: UndoPatch): string[] {
  const icons: string[] = [];
  for (const c of ['expenses', 'incomeSources', 'savingsGoals'] as const) {
    for (const r of patch.removed[c] ?? []) if (typeof r.record.icon === 'string') icons.push(r.record.icon);
    for (const r of patch.changed[c] ?? []) if (typeof r.before.icon === 'string') icons.push(r.before.icon);
  }
  return icons;
}

export class UndoConflictError extends Error {
  constructor(message = "Something it depended on has changed since, so this can't be undone. Restore a backup in Settings if you need it back.") {
    super(message);
    this.name = 'UndoConflictError';
  }
}

/** A restored record that points at something no longer there, as a readable reason (or null). */
function missingParent(state: AppState, c: UndoCollection, r: Row): string | null {
  const has = (list: { id: string }[] | undefined, id: unknown) => (list ?? []).some((x) => x.id === id);
  const optional = (list: { id: string }[] | undefined, id: unknown) => id === null || id === undefined || has(list, id);
  switch (c) {
    case 'expenses':
      return optional(state.incomeSources, r.incomeSourceId) ? null : 'its income source';
    case 'parts':
      return has(state.expenses, r.expenseId) ? null : 'its expense';
    case 'plans': {
      if (!has(state.expenses, r.expenseId)) return 'its expense';
      const allocs = (r.partAllocations ?? []) as { partId: string }[];
      return allocs.every((a) => has(state.parts, a.partId)) ? null : 'a part it covers';
    }
    case 'payments': {
      if (!optional(state.savingsGoals, r.savingsGoalId)) return 'the savings goal it was paid from';
      const target = String(r.targetId);
      if (r.targetType === 'part' || r.targetType === 'recurring_occurrence') return has(state.parts, target) ? null : 'what it paid for';
      if (r.targetType === 'plan_due') return has(state.plans, target.split(':')[0]) ? null : 'its installment plan';
      return state.plans.some((pl) => pl.charges.some((ch) => ch.id === target)) ? null : 'the charge it paid';
    }
    case 'projections':
      return optional(state.projections, r.parentProjectionId) ? null : 'the projection it was a scenario of';
    case 'projectionItems':
    case 'checkpoints':
    case 'exclusions':
      return has(state.projections, r.projectionId) ? null : 'its projection';
    case 'advances':
      if (!has(state.projections, r.projectionId)) return 'its projection';
      return has(state.plans, r.planId) ? null : 'its installment plan';
    case 'overrides':
      return has(state.projectionItems, r.itemId) ? null : 'its series';
    case 'incomeSchedules':
    case 'incomeEntries':
    case 'incomeValuations':
      return has(state.incomeSources, r.sourceId) ? null : 'its income source';
    case 'incomeOverrides':
      return has(state.incomeSchedules, r.scheduleId) ? null : 'its schedule';
    case 'savingsGoals': {
      if (!optional(state.expenses, r.expenseId)) return 'the expense it saves for';
      return ((r.partIds ?? []) as string[]).every((id) => has(state.parts, id)) ? null : 'a part it saves for';
    }
    case 'savingsSchedules':
    case 'savingsEntries':
      return has(state.savingsGoals, r.goalId) ? null : 'its savings goal';
    case 'savingsOverrides':
      return has(state.savingsSchedules, r.scheduleId) ? null : 'its automatic deposit';
    default:
      return null;
  }
}

/**
 * `current` with the patch undone. Throws UndoConflictError (and changes nothing) when that would
 * clash with what happened since the delete.
 */
export function applyUndo(current: AppState, patch: UndoPatch): AppState {
  const next: AppState = { ...current };
  const touched: [UndoCollection, Row][] = [];

  for (const c of COLLECTION_NAMES) {
    const removed = patch.removed[c] ?? [];
    const changed = patch.changed[c] ?? [];
    const added = patch.added[c] ?? [];
    if (removed.length + changed.length + added.length === 0) continue;
    const key = COLLECTIONS[c];
    let list = [...listOf(current, c)];
    const indexOf = (k: string) => list.findIndex((r) => key(r) === k);

    for (const { before, after } of changed) {
      const i = indexOf(key(before));
      if (i < 0 || canonical(list[i]) !== canonical(after)) throw new UndoConflictError();
      list[i] = before;
      touched.push([c, before]);
    }
    for (const record of added) {
      const i = indexOf(key(record));
      if (i < 0) continue;
      if (canonical(list[i]) !== canonical(record)) throw new UndoConflictError();
      list = list.filter((_, j) => j !== i);
    }
    // Back where they were, lowest position first so later ones land after earlier ones
    for (const { index, record } of [...removed].sort((a, b) => a.index - b.index)) {
      if (indexOf(key(record)) >= 0) throw new UndoConflictError();
      list.splice(Math.min(index, list.length), 0, record);
      touched.push([c, record]);
    }
    (next as unknown as Record<string, Row[]>)[c] = list;
  }

  for (const [c, record] of touched) {
    const missing = missingParent(next, c, record);
    if (missing) {
      throw new UndoConflictError(
        `This can't be undone because ${missing} was deleted or changed since. Restore a backup in Settings if you need it back.`
      );
    }
  }
  return next;
}
