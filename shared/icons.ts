/**
 * Icons of expenses, income sources and savings goals, stored as one text value:
 *
 *   i:car            a line icon from the app's own set (drawn in the accent colour)
 *   t:AB             initials: 1–3 letters or digits on the accent tile
 *   img:<24 hex>     an uploaded picture, stored separately (see IconImage)
 *   🚗               an emoji (no prefix; every icon saved before 2.10.0 is one)
 */

export type ParsedIcon =
  | { kind: 'symbol'; name: string }
  | { kind: 'initials'; text: string }
  | { kind: 'image'; id: string }
  | { kind: 'emoji'; emoji: string };

/** An uploaded icon picture, as kept in backups: a small square PNG, WebP or JPEG. */
export interface IconImage {
  id: string;
  dataUrl: string;
}

export const MAX_INITIALS = 3;
export const ICON_IMAGE_ID_RE = /^[a-f0-9]{24}$/;
const SYMBOL_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const INITIALS_RE = /^[\p{L}\p{N}&+#]+$/u;
/** Room for long emoji, e.g. a family with skin tones (up to 2.9.x this was 16). */
export const MAX_EMOJI_LENGTH = 32;

/** Icons given to new items. */
export const DEFAULT_ICONS = {
  expense: 'i:shopping-bag',
  incomeSource: 'i:briefcase-business',
  savingsGoal: 'i:piggy-bank',
} as const;

export const symbolIcon = (name: string) => `i:${name}`;
export const imageIcon = (id: string) => `img:${id}`;
export const initialsIcon = (text: string) => `t:${normalizeInitials(text)}`;

/** Up to 3 letters, digits or & + #, upper-cased; anything else is dropped. */
export function normalizeInitials(text: string): string {
  return Array.from(text.replace(/[^\p{L}\p{N}&+#]/gu, '').toUpperCase())
    .slice(0, MAX_INITIALS)
    .join('');
}

/** Initials suggested for a name: "Loan from Sam" → ["LFS", "LO", "L"], "Car" → ["C", "CA"]. */
export function suggestInitials(name: string): string[] {
  const words = name.split(/\s+/).map(normalizeInitials).filter(Boolean);
  if (words.length === 0) return [];
  const out = [
    normalizeInitials(words.map((w) => Array.from(w)[0]).join('')),
    normalizeInitials(words[0].slice(0, 2)),
    normalizeInitials(words[0].slice(0, 1)),
  ];
  return Array.from(new Set(out.filter(Boolean)));
}

/** Reads a stored icon; null when it is not a valid one (e.g. a hand-edited import). */
export function parseIcon(raw: string | null | undefined): ParsedIcon | null {
  if (!raw) return null;
  if (raw.startsWith('i:')) {
    const name = raw.slice(2);
    return name.length <= 48 && SYMBOL_RE.test(name) ? { kind: 'symbol', name } : null;
  }
  if (raw.startsWith('t:')) {
    const text = raw.slice(2);
    const len = Array.from(text).length;
    return len >= 1 && len <= MAX_INITIALS && INITIALS_RE.test(text) ? { kind: 'initials', text } : null;
  }
  if (raw.startsWith('img:')) {
    const id = raw.slice(4);
    return ICON_IMAGE_ID_RE.test(id) ? { kind: 'image', id } : null;
  }
  // Emoji are kept as typed: older versions accepted any short text here
  return raw.length <= MAX_EMOJI_LENGTH && raw.trim() !== '' ? { kind: 'emoji', emoji: raw } : null;
}

export const isValidIcon = (raw: string): boolean => parseIcon(raw) !== null;

/** Largest stored picture. The app saves 128×128 images, which are far smaller. */
export const MAX_ICON_IMAGE_BYTES = 200 * 1024;
const DATA_URL_RE = /^data:(image\/(?:png|webp|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/;

/**
 * Checks an icon picture: a base64 PNG, WebP or JPEG data URL whose bytes really are that
 * format (by their signature) and no bigger than MAX_ICON_IMAGE_BYTES.
 */
export function parseIconImageDataUrl(dataUrl: string): { mime: string; base64: string } | null {
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_ICON_IMAGE_BYTES * 1.4 + 64) return null;
  const m = DATA_URL_RE.exec(dataUrl);
  if (!m) return null;
  const [, mime, base64] = m;
  if (base64.length % 4 !== 0 || (base64.length / 4) * 3 > MAX_ICON_IMAGE_BYTES + 2) return null;
  let head: string;
  try {
    head = atob(base64.slice(0, 16));
  } catch {
    return null;
  }
  const ok =
    mime === 'image/png'
      ? head.startsWith('\x89PNG\r\n\x1a\n')
      : mime === 'image/jpeg'
        ? head.startsWith('\xff\xd8\xff')
        : head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP';
  return ok ? { mime, base64 } : null;
}

/** Picture ids an icon list points at. */
export function referencedImageIds(icons: Iterable<string>): Set<string> {
  const ids = new Set<string>();
  for (const icon of icons) {
    const p = parseIcon(icon);
    if (p?.kind === 'image') ids.add(p.id);
  }
  return ids;
}
