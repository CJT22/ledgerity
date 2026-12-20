/**
 * Accent colours: the preset palette, their names, and the maths behind the custom colour
 * picker and its readability check. Colours are stored as lowercase `#rrggbb`.
 */

export interface PresetColor {
  hex: string;
  name: string;
}

/** One mid shade per hue, in rainbow order. Every one reads well on light and dark cards. */
export const PRESET_COLORS: PresetColor[] = [
  { hex: '#ef4444', name: 'Red' },
  { hex: '#f97316', name: 'Orange' },
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#eab308', name: 'Yellow' },
  { hex: '#84cc16', name: 'Lime' },
  { hex: '#22c55e', name: 'Green' },
  { hex: '#10b981', name: 'Emerald' },
  { hex: '#14b8a6', name: 'Teal' },
  { hex: '#06b6d4', name: 'Cyan' },
  { hex: '#0ea5e9', name: 'Sky' },
  { hex: '#3b82f6', name: 'Blue' },
  { hex: '#6366f1', name: 'Indigo' },
  { hex: '#8b5cf6', name: 'Violet' },
  { hex: '#a855f7', name: 'Purple' },
  { hex: '#d946ef', name: 'Fuchsia' },
  { hex: '#ec4899', name: 'Pink' },
  { hex: '#f43f5e', name: 'Rose' },
  { hex: '#64748b', name: 'Slate' },
  { hex: '#78716c', name: 'Stone' },
];

/** The quick picks shown before any recent colours exist (the original seven). */
export const CORE_COLORS = ['#10b981', '#0ea5e9', '#8b5cf6', '#f59e0b', '#ec4899', '#ef4444', '#64748b'];

const NAMES = new Map(PRESET_COLORS.map((c) => [c.hex, c.name]));

/** `#3B82F6`, `3b82f6` or `#38f` → `#3b82f6`; anything else → null. */
export function normalizeHex(input: string): string | null {
  let s = input.trim().toLowerCase();
  if (!s.startsWith('#')) s = `#${s}`;
  if (/^#[0-9a-f]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return /^#[0-9a-f]{6}$/.test(s) ? s : null;
}

/** Name for tooltips and screen readers: "Teal", or "Custom #3B82F6". */
export const accentName = (color: string): string =>
  NAMES.get(color.toLowerCase()) ?? `Custom ${color.toUpperCase()}`;

// ---- HSV, for the custom picker ---------------------------------------------

export interface Hsv {
  /** 0–360 */
  h: number;
  /** 0–100 */
  s: number;
  /** 0–100 */
  v: number;
}

const toRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

export function hexToHsv(hex: string): Hsv {
  const [r, g, b] = toRgb(hex).map((c) => c / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? (d / max) * 100 : 0, v: max * 100 };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const sv = s / 100;
  const vv = v / 100;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return vv - vv * sv * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${[f(5), f(3), f(1)]
    .map((c) => Math.round(c * 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

// ---- Readability -------------------------------------------------------------

const LIGHT_CARD: [number, number, number] = [255, 255, 255];
const DARK_CARD: [number, number, number] = [15, 23, 42]; // slate-900
/** Below this, the icon blurs into its tinted square. The palette's lowest is yellow in light mode, 1.74. */
const MIN_CONTRAST = 1.7;

const luminance = ([r, g, b]: number[]) => {
  const lin = (c: number) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

/** Contrast of the icon against its square: the colour at 15% over the card (see accentTint). */
function tileContrast(hex: string, card: [number, number, number]): number {
  const fg = toRgb(hex);
  const bg = fg.map((c, i) => c * 0.15 + card[i] * 0.85);
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Colour for a small mark (e.g. a check) drawn on top of an accent colour: white, unless the
 * accent is so light that white would vanish (yellow, lime, pale custom colours).
 */
export function markOnAccent(hex: string): string {
  const c = normalizeHex(hex);
  if (!c) return '#ffffff';
  const whiteContrast = 1.05 / (luminance(toRgb(c)) + 0.05);
  return whiteContrast < 2 ? '#0f172a' : '#ffffff';
}

/** Which themes a colour is hard to see in. */
export function hardToSeeIn(hex: string): { light: boolean; dark: boolean } {
  const c = normalizeHex(hex);
  if (!c) return { light: false, dark: false };
  return { light: tileContrast(c, LIGHT_CARD) < MIN_CONTRAST, dark: tileContrast(c, DARK_CARD) < MIN_CONTRAST };
}
