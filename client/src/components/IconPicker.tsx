import { ChevronDown, ChevronUp, ImagePlus, Search, X } from 'lucide-react';
import React, { useId, useMemo, useRef, useState } from 'react';
import {
  imageIcon,
  initialsIcon,
  MAX_INITIALS,
  normalizeInitials,
  parseIcon,
  suggestInitials,
  symbolIcon,
} from '@shared/icons';
import { api } from '../api';
import { EMOJI_GROUPS, singleEmoji } from './icons/emojiSet';
import { SYMBOL_GROUPS, symbolLabel } from './icons/iconSet';
import { FitMode, loadImageFile, renderIconImage } from './icons/processImage';
import { recentIcons } from './icons/recentIcons';
import { accentHex, accentTint, IconGlyph, IconTile } from './IconTile';

type Tab = 'icons' | 'emoji' | 'initials' | 'upload';

const TABS: { id: Tab; label: string }[] = [
  { id: 'icons', label: 'Icons' },
  { id: 'emoji', label: 'Emoji' },
  { id: 'initials', label: 'Initials' },
  { id: 'upload', label: 'Upload' },
];

const QUICK_PICKS = 7;

function tabFor(value: string): Tab {
  const kind = parseIcon(value)?.kind;
  if (kind === 'emoji') return 'emoji';
  if (kind === 'initials') return 'initials';
  if (kind === 'image') return 'upload';
  return 'icons';
}

/** Words for screen readers and tooltips. */
function iconLabel(value: string): string {
  const p = parseIcon(value);
  switch (p?.kind) {
    case 'symbol':
      return symbolLabel(p.name);
    case 'emoji':
      return `Emoji ${p.emoji}`;
    case 'initials':
      return `Initials ${p.text}`;
    case 'image':
      return 'Uploaded picture';
    default:
      return 'Icon';
  }
}

/** Every word of the query starts some word of the texts ("rent" finds "rent", not "parents"). */
function matches(query: string, ...texts: string[]): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = texts.join(' ').toLowerCase().split(/[\s-]+/);
  return words.every((w) => hay.some((h) => h.startsWith(w)));
}

const emojiShortcut = (): string | null => {
  const p = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Windows/i.test(p)) return 'Win + .';
  if (/Mac OS X/i.test(p) && !/iPhone|iPad/i.test(p)) return 'Ctrl + Cmd + Space';
  return null;
};

/** Enter in a field inside the picker must not submit the surrounding form. */
const noSubmit = (e: React.KeyboardEvent) => {
  if (e.key === 'Enter') e.preventDefault();
};

const Choice: React.FC<{
  icon: string;
  color: string;
  selected: boolean;
  onClick: () => void;
  label?: string;
  bordered?: boolean;
}> = ({ icon, color, selected, onClick, label, bordered = true }) => {
  const text = label ?? iconLabel(icon);
  return (
    <button
      type="button"
      onClick={onClick}
      title={text}
      aria-label={text}
      aria-pressed={selected}
      style={selected ? { borderColor: accentHex(color), backgroundColor: accentTint(color) } : undefined}
      className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors ${
        selected
          ? ''
          : `${bordered ? 'border-slate-200 dark:border-slate-700' : 'border-transparent'} hover:bg-slate-100 dark:hover:bg-slate-800`
      }`}
    >
      <IconGlyph icon={icon} color={color} />
    </button>
  );
};

const SearchBox: React.FC<{ value: string; onChange: (v: string) => void; placeholder: string; label: string }> = ({
  value,
  onChange,
  placeholder,
  label,
}) => (
  <div className="relative">
    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        noSubmit(e);
        // Escape clears the search first, instead of closing the dialog around it
        if (e.key === 'Escape' && value) {
          e.preventDefault();
          e.stopPropagation();
          onChange('');
        }
      }}
      placeholder={placeholder}
      aria-label={label}
      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-8 py-1.5 text-xs text-slate-900 dark:text-slate-100"
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange('')}
        aria-label="Clear search"
        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
      >
        <X className="w-3 h-3" />
      </button>
    )}
  </div>
);

const groupHeading = 'text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1';
const scrollArea = 'mt-2 max-h-56 overflow-y-auto pr-1 space-y-3';
const hintText = 'text-[11px] text-slate-500 dark:text-slate-400';

interface IconPickerProps {
  value: string;
  onChange: (icon: string) => void;
  /** Accent colour the icon is drawn in. */
  color: string;
  /** Quick picks that suit this kind of item; recently used icons come first. */
  suggestions: string[];
  /** The item's name, to suggest initials. */
  name?: string;
  /** Visible label of the field, for screen readers. */
  label?: string;
}

/**
 * Icon field: a live preview, a row of quick picks, and a panel to browse line icons, emoji,
 * initials, or upload a picture.
 */
export const IconPicker: React.FC<IconPickerProps> = ({ value, onChange, color, suggestions, name = '', label = 'Icon' }) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('icons');
  const [query, setQuery] = useState('');
  const panelId = useId();

  // Fixed while the form is open, so picking one doesn't reshuffle the row
  const base = useMemo(() => Array.from(new Set([...recentIcons(), ...suggestions])), [suggestions]);
  const firstPicks = base.slice(0, QUICK_PICKS);
  // The current icon always shows, first, when it isn't one of the quick picks
  const row = value && !firstPicks.includes(value) ? [value, ...base.slice(0, QUICK_PICKS - 1)] : firstPicks;

  const toggle = () => {
    if (!open) setTab(tabFor(value));
    setOpen(!open);
  };

  return (
    <div>
      <div className="flex items-center gap-3">
        <IconTile icon={value} color={color} size="lg" />
        <div className="flex flex-wrap items-center gap-1.5 min-w-0" role="group" aria-label={`${label}: quick picks`}>
          {row.map((icon) => (
            <Choice key={icon} icon={icon} color={color} selected={icon === value} onClick={() => onChange(icon)} />
          ))}
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-controls={panelId}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
          >
            {open ? 'Less' : 'More'}
            {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {open && (
        <div
          id={panelId}
          className="mt-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40"
        >
          <div role="tablist" aria-label={`${label} type`} className="flex gap-1 p-1.5 border-b border-slate-200 dark:border-slate-800">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  tab === t.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="p-3" role="tabpanel">
            {tab === 'icons' && <SymbolsTab value={value} onChange={onChange} color={color} query={query} setQuery={setQuery} />}
            {tab === 'emoji' && <EmojiTab value={value} onChange={onChange} color={color} query={query} setQuery={setQuery} />}
            {tab === 'initials' && <InitialsTab value={value} onChange={onChange} color={color} name={name} />}
            {tab === 'upload' && <UploadTab value={value} onChange={onChange} color={color} />}
          </div>
        </div>
      )}
    </div>
  );
};

interface TabProps {
  value: string;
  onChange: (icon: string) => void;
  color: string;
}

const SymbolsTab: React.FC<TabProps & { query: string; setQuery: (q: string) => void }> = ({
  value,
  onChange,
  color,
  query,
  setQuery,
}) => {
  const groups = SYMBOL_GROUPS.map((g) => ({
    label: g.label,
    icons: g.icons.filter((i) => matches(query, i.name.replace(/-/g, ' '), i.keywords, g.label)),
  })).filter((g) => g.icons.length > 0);
  return (
    <>
      <SearchBox value={query} onChange={setQuery} placeholder="Search, e.g. car, rent, school" label="Search icons" />
      <div className={scrollArea}>
        {groups.map((g) => (
          <div key={g.label}>
            <div className={groupHeading}>{g.label}</div>
            <div className="flex flex-wrap gap-1">
              {g.icons.map((i) => {
                const icon = symbolIcon(i.name);
                return (
                  <Choice
                    key={i.name}
                    icon={icon}
                    color={color}
                    selected={icon === value}
                    onClick={() => onChange(icon)}
                    bordered={false}
                  />
                );
              })}
            </div>
          </div>
        ))}
        {groups.length === 0 && (
          <p className={hintText}>
            No icons match “{query}”. Try another word, or use an emoji, initials or your own picture.
          </p>
        )}
      </div>
    </>
  );
};

const EmojiTab: React.FC<TabProps & { query: string; setQuery: (q: string) => void }> = ({
  value,
  onChange,
  color,
  query,
  setQuery,
}) => {
  const [typed, setTyped] = useState('');
  const typedEmoji = singleEmoji(typed);
  const shortcut = emojiShortcut();
  const groups = EMOJI_GROUPS.map((g) => ({
    label: g.label,
    emoji: g.emoji.filter(([, words]) => matches(query, words, g.label)),
  })).filter((g) => g.emoji.length > 0);
  const applyTyped = () => {
    if (typedEmoji) {
      onChange(typedEmoji);
      setTyped('');
    }
  };
  return (
    <>
      <SearchBox value={query} onChange={setQuery} placeholder="Search, e.g. pizza, gift, travel" label="Search emoji" />
      <div className={scrollArea}>
        {groups.map((g) => (
          <div key={g.label}>
            <div className={groupHeading}>{g.label}</div>
            <div className="flex flex-wrap gap-1">
              {g.emoji.map(([em, words]) => (
                <Choice
                  key={em}
                  icon={em}
                  color={color}
                  selected={em === value}
                  onClick={() => onChange(em)}
                  label={words.split(' ')[0]}
                  bordered={false}
                />
              ))}
            </div>
          </div>
        ))}
        {groups.length === 0 && <p className={hintText}>No emoji here match “{query}”. Paste any emoji below.</p>}
      </div>
      <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800">
        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1" htmlFor="icon-any-emoji">
          Any other emoji
        </label>
        <div className="flex items-center gap-2">
          <input
            id="icon-any-emoji"
            type="text"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              noSubmit(e);
              if (e.key === 'Enter') applyTyped();
            }}
            placeholder="Paste or type one"
            className="w-36 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={applyTyped}
            disabled={!typedEmoji}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            Use
          </button>
        </div>
        <p className={`mt-1 ${typed && !typedEmoji ? 'text-[11px] text-rose-600 dark:text-rose-400' : hintText}`}>
          {typed && !typedEmoji
            ? 'Enter just one emoji.'
            : shortcut
              ? `Tip: press ${shortcut} to open your computer's emoji keyboard.`
              : 'Use your keyboard’s emoji key to pick one.'}
        </p>
      </div>
    </>
  );
};

const InitialsTab: React.FC<TabProps & { name: string }> = ({ value, onChange, color, name }) => {
  const current = parseIcon(value);
  const ideas = suggestInitials(name);
  // Looking at this tab changes nothing: the icon changes once something is typed or picked
  const [text, setText] = useState(current?.kind === 'initials' ? current.text : '');

  const set = (raw: string) => {
    const t = normalizeInitials(raw);
    setText(t);
    if (t) onChange(initialsIcon(t));
  };

  return (
    <div className="space-y-2">
      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300" htmlFor="icon-initials">
        Up to {MAX_INITIALS} letters or numbers
      </label>
      <input
        id="icon-initials"
        type="text"
        value={text}
        onChange={(e) => set(e.target.value)}
        onKeyDown={noSubmit}
        placeholder={ideas[0] ? `e.g. ${ideas[0]}` : 'e.g. AB'}
        autoComplete="off"
        className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-sm font-semibold tracking-wide text-slate-900 dark:text-slate-100"
      />
      {ideas.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={hintText}>From the name:</span>
          {ideas.map((idea) => {
            const icon = initialsIcon(idea);
            return <Choice key={idea} icon={icon} color={color} selected={icon === value} onClick={() => set(idea)} />;
          })}
        </div>
      )}
      <p className={hintText}>Drawn in the accent colour, like the line icons.</p>
    </div>
  );
};

const UploadTab: React.FC<TabProps> = ({ value, onChange, color }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [fit, setFit] = useState<FitMode>('fill');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [done, setDone] = useState(false);

  const rendered = useMemo((): { url: string | null; error: string } => {
    if (!img) return { url: null, error: '' };
    try {
      return { url: renderIconImage(img, fit), error: '' };
    } catch (err) {
      return { url: null, error: err instanceof Error ? err.message : "This picture can't be used." };
    }
  }, [img, fit]);
  const preview = rendered.url;
  const shownError = error || rendered.error;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setDone(false);
    try {
      setImg(await loadImageFile(file));
    } catch (err) {
      setImg(null);
      setError(err instanceof Error ? err.message : "This picture can't be opened.");
    }
  };

  const save = async () => {
    if (!preview) return;
    setBusy(true);
    setError('');
    try {
      const { id } = await api.uploadIconImage(preview);
      onChange(imageIcon(id));
      setImg(null);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the picture.');
    } finally {
      setBusy(false);
    }
  };

  const fitBtn = (mode: FitMode, text: string) => (
    <button
      type="button"
      onClick={() => setFit(mode)}
      aria-pressed={fit === mode}
      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
        fit === mode
          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
      }`}
    >
      {text}
    </button>
  );

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void pick(e.dataTransfer.files[0]);
        }}
        className={`w-full rounded-lg border-2 border-dashed px-4 py-5 flex flex-col items-center gap-1.5 text-center transition-colors ${
          dragOver
            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
            : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800/60'
        }`}
      >
        <ImagePlus className="w-5 h-5 text-slate-400" />
        <span className="text-xs font-medium text-slate-700 dark:text-slate-200">Choose a picture or drop it here</span>
        <span className={hintText}>PNG, JPEG, WebP or SVG, like a logo or a photo. It's saved as a small square.</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif,image/bmp"
        className="hidden"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {img && preview && (
        <div className="flex flex-wrap items-center gap-3">
          <span
            className="w-16 h-16 rounded-2xl overflow-hidden flex items-center justify-center shrink-0"
            style={{ backgroundColor: accentTint(color) }}
          >
            <img src={preview} alt="Preview of the new icon" className="w-full h-full object-cover" />
          </span>
          <div className="space-y-2">
            <div className="inline-flex gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-900" role="group" aria-label="How the picture fits">
              {fitBtn('fill', 'Fill square')}
              {fitBtn('fit', 'Show all')}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy ? 'Saving…' : 'Use this picture'}
              </button>
              <button
                type="button"
                onClick={() => setImg(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {shownError && <p className="text-[11px] text-rose-600 dark:text-rose-400">{shownError}</p>}
      {!img && (done || parseIcon(value)?.kind === 'image') && (
        <p className={hintText}>
          {done ? 'Picture added. ' : 'This item uses your own picture. '}
          Save the form to keep it, or choose another picture to replace it.
        </p>
      )}
    </div>
  );
};
