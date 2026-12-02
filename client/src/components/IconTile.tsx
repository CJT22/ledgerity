import React from 'react';

const FALLBACK_ACCENT = '#64748b';

/** A stored accent colour as `#rrggbb`; anything else (e.g. from a hand-edited import) falls back to slate. */
export const accentHex = (color: string | null | undefined): string =>
  color && /^#[0-9a-f]{6}$/i.test(color) ? color : FALLBACK_ACCENT;

/** Translucent wash of an accent colour, readable behind an emoji in both themes. */
export const accentTint = (color: string | null | undefined): string => `${accentHex(color)}26`;

/** Thin coloured edge on the left of a rounded card, drawn inside it so the layout doesn't shift. */
export const accentStripe = (color: string | null | undefined): React.CSSProperties => ({
  boxShadow: `inset 3px 0 0 ${accentHex(color)}`,
});

const ACCENT_NAMES: Record<string, string> = {
  '#0ea5e9': 'Sky',
  '#10b981': 'Emerald',
  '#f59e0b': 'Amber',
  '#8b5cf6': 'Violet',
  '#ec4899': 'Pink',
  '#ef4444': 'Red',
  '#64748b': 'Slate',
};

/** Human name for a palette colour, for screen readers. */
export const accentName = (color: string): string => ACCENT_NAMES[color.toLowerCase()] ?? color;

const SIZES = {
  sm: 'w-7 h-7 rounded-lg text-sm',
  md: 'w-10 h-10 rounded-xl text-xl',
  lg: 'w-12 h-12 rounded-xl text-2xl',
} as const;

/** An expense's or income source's emoji on a square tinted with its accent colour. */
export const IconTile: React.FC<{
  icon: string;
  color: string | null | undefined;
  size?: keyof typeof SIZES;
  className?: string;
}> = ({ icon, color, size = 'md', className = '' }) => (
  <span
    className={`${SIZES[size]} flex items-center justify-center shrink-0 ${className}`}
    style={{ backgroundColor: accentTint(color) }}
    aria-hidden="true"
  >
    {icon}
  </span>
);
