import { normalizeHex } from './palette';

const KEY = 'ledgerity_recent_colors';
const MAX = 8;

/** Accent colours saved recently on this device, newest first. */
export function recentColors(): string[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.map((x) => (typeof x === 'string' ? normalizeHex(x) : null)).filter((x): x is string => x !== null);
  } catch {
    return [];
  }
}

/** Remembers an accent colour once a form using it is saved. */
export function rememberColor(color: string): void {
  const c = normalizeHex(color);
  if (!c) return;
  try {
    const next = [c, ...recentColors().filter((x) => x !== c)].slice(0, MAX);
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: recents are a nicety
  }
}
