import { createHash } from 'node:crypto';
import { parseIconImageDataUrl } from '../../../shared/icons';
import { BadRequestError, NotFoundError } from '../lib/errors';
import { ServiceContext } from './context';

/** How long an uploaded picture is kept while nothing uses it (e.g. a form still open). */
const UNUSED_GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * A picture's id: a hash of its content. The same picture always gets the same id, and an id
 * never points at different content, which is what lets browsers cache pictures for good.
 */
export const iconImageId = (base64: string): string =>
  createHash('sha256').update(base64).digest('hex').slice(0, 24);

/** Uploaded icon pictures. The browser resizes them to 128×128 before uploading. */
export class IconsService {
  constructor(private readonly ctx: ServiceContext) {}

  private get repo() {
    return this.ctx.models.iconImages;
  }

  /** Stores a picture and returns its id (the same picture always gets the same id). */
  upload(dataUrl: string): { id: string } {
    const parsed = parseIconImageDataUrl(dataUrl);
    if (!parsed) throw new BadRequestError('Use a PNG, WebP or JPEG picture under 200 KB');
    const id = iconImageId(parsed.base64);
    this.ctx.db.transaction(() => {
      this.repo.pruneUnused(new Date(Date.now() - UNUSED_GRACE_MS).toISOString());
      this.repo.insert(id, parsed.mime, parsed.base64);
    });
    return { id };
  }

  get(id: string): { mime: string; bytes: Buffer } {
    const row = this.repo.get(id);
    if (!row) throw new NotFoundError('Icon picture');
    return { mime: row.mime, bytes: Buffer.from(row.base64, 'base64') };
  }
}
