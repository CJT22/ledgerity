import { ImageOff, Shapes } from 'lucide-react';
import React, { useState } from 'react';
import { parseIcon } from '@shared/icons';
import { api } from '../api';
import { findSymbol } from './icons/iconSet';

const FALLBACK_ACCENT = '#64748b';

/** A stored accent colour as `#rrggbb`; anything else (e.g. from a hand-edited import) falls back to slate. */
export const accentHex = (color: string | null | undefined): string =>
  color && /^#[0-9a-f]{6}$/i.test(color) ? color : FALLBACK_ACCENT;

/** Translucent wash of an accent colour, readable behind an icon in both themes. */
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

/** An uploaded picture, or a placeholder if it can't be loaded (e.g. missing from a backup). */
const UploadedPicture: React.FC<{ id: string; glyphSize: number | string; color: string | null | undefined }> = ({
  id,
  glyphSize,
  color,
}) => {
  const url = api.iconImageUrl(id);
  const [failed, setFailed] = useState(false);
  if (!url || failed) return <ImageOff size={glyphSize} color={accentHex(color)} strokeWidth={2} />;
  return (
    <img src={url} alt="" draggable={false} className="w-full h-full object-cover" onError={() => setFailed(true)} />
  );
};

/**
 * What an icon draws inside its square: a line icon in the accent colour, initials, an
 * uploaded picture (filling the square) or an emoji. Sizes may be px numbers or CSS lengths.
 */
const IconContent: React.FC<{
  icon: string;
  color: string | null | undefined;
  glyphSize: number | string;
  /** Font size of one initial; longer initials shrink to fit. */
  letterSize: number | string;
  emojiSize: number | string;
}> = ({ icon, color, glyphSize, letterSize, emojiSize }) => {
  const parsed = parseIcon(icon);
  const hex = accentHex(color);
  switch (parsed?.kind) {
    case 'symbol': {
      const Icon = findSymbol(parsed.name)?.Icon ?? Shapes;
      return <Icon size={glyphSize} color={hex} strokeWidth={2} />;
    }
    case 'initials': {
      const n = Array.from(parsed.text).length;
      const scale = n >= 3 ? 0.68 : n === 2 ? 0.82 : 1;
      return (
        <span
          className="font-bold leading-none tracking-tight"
          style={{
            color: hex,
            fontFamily: 'var(--font-display)',
            fontSize: typeof letterSize === 'number' ? letterSize * scale : `calc(${letterSize} * ${scale})`,
          }}
        >
          {parsed.text}
        </span>
      );
    }
    case 'image':
      return <UploadedPicture key={parsed.id} id={parsed.id} glyphSize={glyphSize} color={color} />;
    case 'emoji':
      return <span style={{ fontSize: emojiSize, lineHeight: 1 }}>{parsed.emoji}</span>;
    default:
      return <Shapes size={glyphSize} color={hex} strokeWidth={2} />;
  }
};

const SIZES = {
  sm: { box: 'w-7 h-7 rounded-lg', glyph: 16, letter: 13, emoji: 14 },
  md: { box: 'w-10 h-10 rounded-xl', glyph: 20, letter: 17, emoji: 20 },
  lg: { box: 'w-12 h-12 rounded-xl', glyph: 24, letter: 20, emoji: 24 },
  xl: { box: 'w-16 h-16 rounded-2xl', glyph: 30, letter: 26, emoji: 32 },
} as const;

/** An expense's, income source's or savings goal's icon on a square tinted with its accent colour. */
export const IconTile: React.FC<{
  icon: string;
  color: string | null | undefined;
  size?: keyof typeof SIZES;
  className?: string;
}> = ({ icon, color, size = 'md', className = '' }) => {
  const s = SIZES[size];
  return (
    <span
      className={`${s.box} flex items-center justify-center shrink-0 overflow-hidden ${className}`}
      style={{ backgroundColor: accentTint(color) }}
      aria-hidden="true"
    >
      <IconContent icon={icon} color={color} glyphSize={s.glyph} letterSize={s.letter} emojiSize={s.emoji} />
    </span>
  );
};

/** An icon without its tinted square, for buttons that draw their own (e.g. the icon picker). */
export const IconGlyph: React.FC<{ icon: string; color: string | null | undefined }> = ({ icon, color }) => (
  <span className="w-6 h-6 rounded-md overflow-hidden flex items-center justify-center" aria-hidden="true">
    <IconContent icon={icon} color={color} glyphSize={18} letterSize={15} emojiSize={18} />
  </span>
);

/**
 * An icon sized to the surrounding text, for lines like "For [icon] Gaming PC". Emoji show
 * as they are; other icons get a small tinted square so they read as a badge.
 */
export const InlineIcon: React.FC<{ icon: string; color?: string | null; className?: string }> = ({
  icon,
  color,
  className = '',
}) => {
  const isEmoji = parseIcon(icon)?.kind === 'emoji';
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 align-[-0.25em] w-[1.3em] h-[1.3em] overflow-hidden ${
        isEmoji ? '' : 'rounded-[0.3em]'
      } ${className}`}
      style={isEmoji ? undefined : { backgroundColor: accentTint(color) }}
      aria-hidden="true"
    >
      <IconContent icon={icon} color={color} glyphSize="0.9em" letterSize="0.75em" emojiSize="1em" />
    </span>
  );
};
