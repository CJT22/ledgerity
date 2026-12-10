import { parseIcon } from '@shared/icons';

const KEY = 'ledgerity_recent_icons';
const MAX = 12;

/** Icons saved recently on this device, newest first. */
export function recentIcons(): string[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && parseIcon(x) !== null) : [];
  } catch {
    return [];
  }
}

/**
 * Remembers an icon once a form using it is saved. Pictures are left out: an unused one is
 * removed after a day, which would leave a broken entry here.
 */
export function rememberIcon(icon: string): void {
  const parsed = parseIcon(icon);
  if (!parsed || parsed.kind === 'image') return;
  try {
    const next = [icon, ...recentIcons().filter((x) => x !== icon)].slice(0, MAX);
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: recents are a nicety
  }
}
