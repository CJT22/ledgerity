import { randomUUID } from 'node:crypto';
import { referencedImageIds } from '../../../shared/icons';
import { applyUndo, diffStates, iconsInPatch, UNDO_WINDOW_MS, UndoConflictError, UndoPatch } from '../../../shared/undo';
import { UndoHandle } from '../../../shared/types';
import { BadRequestError } from '../lib/errors';
import { ServiceContext } from './context';

/**
 * Undo after delete: records what a delete removed or changed, and puts it back on request
 * within UNDO_WINDOW_MS. See shared/undo.ts for how a delete is compared and reversed.
 */
export class UndoService {
  constructor(private readonly ctx: ServiceContext) {}

  private get m() {
    return this.ctx.models;
  }

  private cutoff(): string {
    return new Date(Date.now() - UNDO_WINDOW_MS).toISOString();
  }

  /**
   * Forgets deletes that can no longer be undone. Their patches hold the deleted data, which
   * shouldn't linger in the database (or in backups) once the undo window has passed.
   */
  prune(): void {
    this.m.undoLog.prune(this.cutoff());
  }

  /** Runs `fn` (a delete) and returns its result with a handle to undo it, if it changed anything. */
  record<T>(fn: () => T): { result: T; undo: UndoHandle | null } {
    return this.ctx.db.transaction(() => {
      const before = this.m.loadState();
      const result = fn();
      const patch = diffStates(before, this.m.loadState());
      if (!patch) return { result, undo: null };
      // Keep the pictures the restored records use, in case they're cleaned up meanwhile
      const images = [];
      for (const id of referencedImageIds(iconsInPatch(patch))) {
        const img = this.m.iconImages.get(id);
        if (img) images.push({ id, dataUrl: `data:${img.mime};base64,${img.base64}` });
      }
      if (images.length) patch.images = images;
      const token = randomUUID();
      this.prune();
      this.m.undoLog.insert(token, JSON.stringify(patch));
      return { result, undo: { token } };
    });
  }

  /** Puts back what the delete behind `token` removed or changed. */
  undo(token: string): void {
    this.ctx.db.transaction(() => {
      const raw = this.m.undoLog.get(token, this.cutoff());
      if (!raw) throw new BadRequestError('This can no longer be undone. Deletes can be undone for 10 minutes.');
      const patch = JSON.parse(raw) as UndoPatch;
      let restored;
      try {
        restored = applyUndo(this.m.loadState(), patch);
      } catch (err) {
        if (err instanceof UndoConflictError) throw new BadRequestError(err.message);
        throw err;
      }
      for (const img of patch.images ?? []) {
        const match = /^data:([^;]+);base64,(.*)$/.exec(img.dataUrl);
        if (match) this.m.iconImages.insert(img.id, match[1], match[2]);
      }
      this.m.replaceState(restored, { keepIconImages: true });
      this.m.undoLog.delete(token);
    });
  }

  /** Forgets every pending undo (after an import, restore, demo reset or erase). */
  clear(): void {
    this.m.undoLog.deleteAll();
  }
}
