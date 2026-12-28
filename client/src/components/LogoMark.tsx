import React from 'react';

/**
 * Ledgerity's mark ("building blocks"): an L of two blocks, with smaller blocks stepping up and
 * ahead. Drawn without a tile so it sits on light and dark backgrounds alike. Keep the shapes in
 * step with client/public/favicon.svg (which crops and shifts its viewBox to centre it in a tab).
 */
export const LogoMark: React.FC<{
  size?: number;
  className?: string;
  title?: string;
  /** Builds the mark up block by block (the startup splash). Styles live in index.css. */
  animated?: boolean;
}> = ({ size = 32, className = '', title, animated = false }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    className={`shrink-0 ${className}`}
    role={title ? 'img' : undefined}
    aria-label={title}
    aria-hidden={title ? undefined : true}
  >
    <rect x="10" y="10" width="14" height="44" rx="4" fill="#10b981" className={animated ? 'splash-block splash-rise' : undefined} />
    <rect x="10" y="40" width="30" height="14" rx="4" fill="#059669" className={animated ? 'splash-block splash-slide' : undefined} />
    <rect
      x="36"
      y="24"
      width="11"
      height="11"
      rx="3"
      fill="#34d399"
      fillOpacity="0.8"
      className={animated ? 'splash-block splash-step-1' : undefined}
    />
    <rect
      x="45"
      y="10"
      width="9"
      height="9"
      rx="2.5"
      fill="#6ee7b7"
      fillOpacity="0.55"
      className={animated ? 'splash-block splash-step-2' : undefined}
    />
  </svg>
);
