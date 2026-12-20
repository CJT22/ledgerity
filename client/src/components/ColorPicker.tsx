import { AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { accentName, CORE_COLORS, hardToSeeIn, hexToHsv, Hsv, hsvToHex, normalizeHex, PRESET_COLORS } from './colors/palette';
import { recentColors } from './colors/recentColors';
import { accentHex, IconTile } from './IconTile';

// Same as CORE_COLORS, so the row keeps one length whether or not the current colour is a quick pick
const QUICK_PICKS = 7;
const FALLBACK = '#3b82f6';

const groupHeading = 'text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5';
const sliderFocus = 'outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900';

const clamp = (n: number, max = 100) => Math.min(max, Math.max(0, n));

const Swatch: React.FC<{ color: string; selected: boolean; onClick: () => void }> = ({ color, selected, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={accentName(color)}
    aria-pressed={selected}
    title={accentName(color)}
    // The faint inner edge keeps very dark or very light custom colours visible as a swatch
    style={{ backgroundColor: color, boxShadow: 'inset 0 0 0 1px rgba(127,127,127,0.35)' }}
    className={`w-6 h-6 rounded-full shrink-0 transition-transform ${
      selected ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110' : 'hover:scale-110'
    }`}
  />
);

/** The icon on a light card and on a dark card, to check a colour in both themes. */
const ThemePreview: React.FC<{ icon: string; color: string }> = ({ icon, color }) => (
  <div className="flex gap-1.5 shrink-0" aria-hidden="true">
    <div className="rounded-lg bg-white border border-slate-200 p-1 flex flex-col items-center gap-0.5">
      <IconTile icon={icon} color={color} size="sm" />
      <span className="text-[9px] leading-none text-slate-500">Light</span>
    </div>
    <div className="rounded-lg bg-slate-900 border border-slate-700 p-1 flex flex-col items-center gap-0.5">
      <IconTile icon={icon} color={color} size="sm" />
      <span className="text-[9px] leading-none text-slate-400">Dark</span>
    </div>
  </div>
);

interface ColorPickerProps {
  value: string;
  onChange: (color: string) => void;
  /** The item's icon, shown in the light/dark preview when a colour is hard to see. */
  icon?: string;
  /** Visible label of the field, for screen readers. */
  label?: string;
}

/**
 * Accent colour field: a row of quick picks (recent colours first) and a panel with the full
 * preset palette and a custom colour picker.
 */
export const ColorPicker: React.FC<ColorPickerProps> = ({ value, onChange, icon = '', label = 'Accent color' }) => {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  // What the rest of the app draws for this value (an unreadable one shows as slate)
  const current = accentHex(value);

  // Fixed while the form is open, so picking one doesn't reshuffle the row
  const base = useMemo(() => Array.from(new Set([...recentColors(), ...CORE_COLORS])), []);
  const firstPicks = base.slice(0, QUICK_PICKS);
  // The current colour always shows, first, when it isn't one of the quick picks
  const row = !firstPicks.includes(current) ? [current, ...base.slice(0, QUICK_PICKS - 1)] : firstPicks;

  const hard = hardToSeeIn(current);
  const warning =
    hard.light && hard.dark
      ? 'This color is hard to see in light and dark mode. Try a brighter, more vivid color.'
      : hard.light
        ? 'This color is hard to see in light mode. Try a darker shade.'
        : hard.dark
          ? 'This color is hard to see in dark mode. Try a lighter shade.'
          : null;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`${label}: quick picks`}>
        {row.map((c) => (
          <Swatch key={c} color={c} selected={c === current} onClick={() => onChange(c)} />
        ))}
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={panelId}
          className="ml-1 h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
        >
          {open ? 'Less' : 'More'}
          {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {open && (
        <div
          id={panelId}
          className="mt-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 p-3 space-y-3"
        >
          <div>
            <div className={groupHeading}>Presets</div>
            <div className="flex flex-wrap gap-2 p-1" role="group" aria-label={`${label}: presets`}>
              {PRESET_COLORS.map((c) => (
                <Swatch key={c.hex} color={c.hex} selected={c.hex === current} onClick={() => onChange(c.hex)} />
              ))}
            </div>
          </div>
          <div>
            <div className={groupHeading}>Custom</div>
            <CustomColor value={current} onChange={onChange} />
          </div>
        </div>
      )}

      {/* Below the panel, so it appearing mid-drag doesn't move the colour square under the pointer */}
      {warning && (
        <div
          role="status"
          className="mt-2 flex items-center gap-3 rounded-lg border border-amber-300/70 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 px-3 py-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <p className="flex-1 text-[11px] text-amber-800 dark:text-amber-300">{warning}</p>
          <ThemePreview icon={icon} color={current} />
        </div>
      )}
    </div>
  );
};

/** A colour square (saturation × brightness), a hue slider and a hex code box. */
const CustomColor: React.FC<{ value: string; onChange: (color: string) => void }> = ({ value, onChange }) => {
  const valid = normalizeHex(value);
  const [hsv, setHsvState] = useState<Hsv>(() => hexToHsv(valid ?? FALLBACK));
  const [text, setText] = useState((valid ?? '').toUpperCase());
  const hsvRef = useRef(hsv);
  const squareRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);

  const setHsv = (next: Hsv) => {
    hsvRef.current = next;
    setHsvState(next);
  };

  /** A grey, black or white has no hue of its own: keep the hue slider where it was. */
  const fromHex = (hex: string): Hsv => {
    const next = hexToHsv(hex);
    return next.s === 0 || next.v === 0 ? { ...next, h: hsvRef.current.h } : next;
  };

  // Follow a colour picked elsewhere (a preset or quick pick). Our own changes already match.
  useEffect(() => {
    if (!valid) return;
    if (hsvToHex(hsvRef.current) !== valid) setHsv(fromHex(valid));
    setText((prev) => (normalizeHex(prev) === valid ? prev : valid.toUpperCase()));
  }, [valid]);

  const apply = (next: Hsv) => {
    setHsv(next);
    const hex = hsvToHex(next);
    setText(hex.toUpperCase());
    onChange(hex);
  };

  const fromSquare = (e: React.PointerEvent) => {
    const r = squareRef.current!.getBoundingClientRect();
    apply({
      ...hsvRef.current,
      s: clamp(((e.clientX - r.left) / r.width) * 100),
      v: clamp(100 - ((e.clientY - r.top) / r.height) * 100),
    });
  };
  const fromHue = (e: React.PointerEvent) => {
    const r = hueRef.current!.getBoundingClientRect();
    apply({ ...hsvRef.current, h: clamp(((e.clientX - r.left) / r.width) * 360, 360) });
  };

  /** Pointer handlers that keep following the pointer while it's held down, even off the control. */
  const drag = (update: (e: React.PointerEvent) => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return; // a right-click opens the menu; it shouldn't change the colour
      e.preventDefault();
      e.currentTarget.focus();
      e.currentTarget.setPointerCapture(e.pointerId);
      update(e);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) update(e);
    },
  });

  const onSquareKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const { s, v } = hsvRef.current;
    const next =
      e.key === 'ArrowLeft' ? { s: s - step } : e.key === 'ArrowRight' ? { s: s + step }
      : e.key === 'ArrowDown' ? { v: v - step } : e.key === 'ArrowUp' ? { v: v + step }
      : null;
    if (!next) return;
    e.preventDefault();
    apply({
      ...hsvRef.current,
      s: clamp(next.s ?? s),
      v: clamp(next.v ?? v),
    });
  };
  const onHueKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const { h } = hsvRef.current;
    const next =
      e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? h - step
      : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? h + step
      : e.key === 'Home' ? 0 : e.key === 'End' ? 360
      : null;
    if (next === null) return;
    e.preventDefault();
    apply({ ...hsvRef.current, h: clamp(next, 360) });
  };

  const commitText = () => {
    const hex = normalizeHex(text);
    if (!hex) {
      setText((valid ?? '').toUpperCase());
      return;
    }
    setHsv(fromHex(hex));
    setText(hex.toUpperCase());
    onChange(hex);
  };

  const hex = hsvToHex(hsv);
  const hueColor = `hsl(${Math.round(hsv.h)} 100% 50%)`;

  return (
    <div className="space-y-2.5">
      <div
        ref={squareRef}
        role="slider"
        tabIndex={0}
        aria-label="Saturation and brightness"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.s)}
        aria-valuetext={`Saturation ${Math.round(hsv.s)}%, brightness ${Math.round(hsv.v)}%`}
        onKeyDown={onSquareKey}
        {...drag(fromSquare)}
        className={`relative h-28 rounded-lg cursor-crosshair touch-none select-none ${sliderFocus}`}
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hueColor})` }}
      >
        <span
          className="absolute w-3.5 h-3.5 -ml-[7px] -mt-[7px] rounded-full border-2 border-white shadow ring-1 ring-black/30 pointer-events-none"
          style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%`, backgroundColor: hex }}
        />
      </div>

      <div
        ref={hueRef}
        role="slider"
        tabIndex={0}
        aria-label="Hue"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        onKeyDown={onHueKey}
        {...drag(fromHue)}
        className={`relative h-3 rounded-full cursor-pointer touch-none select-none ${sliderFocus}`}
        style={{ background: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }}
      >
        <span
          className="absolute top-1/2 w-4 h-4 -ml-2 -mt-2 rounded-full border-2 border-white shadow ring-1 ring-black/30 pointer-events-none"
          style={{ left: `${(hsv.h / 360) * 100}%`, backgroundColor: hueColor }}
        />
      </div>

      <div className="flex items-center gap-2">
        <span
          className="w-8 h-8 rounded-lg shrink-0"
          style={{ backgroundColor: valid ?? hex, boxShadow: 'inset 0 0 0 1px rgba(127,127,127,0.35)' }}
          aria-hidden="true"
        />
        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            // Apply full codes as they're typed or pasted; short ones like #38f wait for Enter or leaving the box
            const hex6 = /^#?[0-9a-f]{6}$/i.test(e.target.value.trim()) ? normalizeHex(e.target.value) : null;
            if (hex6) {
              setHsv(fromHex(hex6));
              onChange(hex6);
            }
          }}
          onBlur={commitText}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitText();
            }
          }}
          placeholder="#3B82F6"
          maxLength={7}
          spellCheck={false}
          aria-label="Hex color code"
          className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono uppercase text-slate-900 dark:text-slate-100"
        />
        <span className="text-[11px] text-slate-500 dark:text-slate-400">Drag in the square, or paste a hex code.</span>
      </div>
    </div>
  );
};
