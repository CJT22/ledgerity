import { Check, ChevronDown } from 'lucide-react';
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { InlineIcon } from './IconTile';

export interface IconSelectOption {
  value: string;
  label: string;
  /** A stored icon (see shared/icons.ts), drawn before the label. */
  icon?: string;
  color?: string | null;
  /** Muted text after the label, e.g. "4 of 12 left". */
  detail?: string;
}

interface IconSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: IconSelectOption[];
  /** Shown when no option has the current value. */
  placeholder?: string;
  id?: string;
  'aria-label'?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
}

const MAX_LIST_PX = 264;

const OptionText: React.FC<{ option: IconSelectOption }> = ({ option }) => (
  <span className="flex items-center gap-2 min-w-0">
    {option.icon && <InlineIcon icon={option.icon} color={option.color} />}
    <span className="truncate">
      {option.label}
      {option.detail && <span className="text-slate-500 dark:text-slate-400"> {option.detail}</span>}
    </span>
  </span>
);

/**
 * A dropdown like <select>, but its options can show item icons (line icons, initials and
 * pictures can't be drawn inside a native <select>). Keyboard: arrows, Home/End, Enter,
 * Escape and type-to-find, with focus kept on the button.
 */
export const IconSelect: React.FC<IconSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Choose…',
  id,
  'aria-label': ariaLabel,
  size = 'md',
  disabled = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  const openList = () => {
    if (disabled || options.length === 0) return;
    setActive(Math.max(0, selectedIndex));
    setOpen(true);
  };
  const choose = (i: number) => {
    const o = options[i];
    if (!o) return;
    onChange(o.value);
    setOpen(false);
  };

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const want = Math.min(MAX_LIST_PX, options.length * 36 + 8);
    const below = window.innerHeight - r.bottom - 8;
    const up = below < want && r.top > below;
    const width = Math.max(r.width, 200);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    setPos(up ? { left, width, bottom: window.innerHeight - r.top + 4 } : { left, width, top: r.bottom + 4 });
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (listRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (listRef.current?.contains(e.target as Node)) return; // scrolling the list itself
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, listId]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1;
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        e.preventDefault();
        if (!open) openList();
        else setActive((i) => (e.key === 'ArrowDown' ? Math.min(last, i + 1) : Math.max(0, i - 1)));
        return;
      case 'Home':
      case 'End':
        if (!open) return;
        e.preventDefault();
        setActive(e.key === 'Home' ? 0 : last);
        return;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (open) choose(active);
        else openList();
        return;
      case 'Escape':
        if (open) {
          // Close only the list, not the dialog around it
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        }
        return;
      case 'Tab':
        setOpen(false);
        return;
      default:
        // Type a letter to jump to the next option starting with it
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const ch = e.key.toLowerCase();
          const from = open ? active : Math.max(0, selectedIndex);
          for (let k = 1; k <= options.length; k++) {
            const i = (from + k) % options.length;
            if (options[i].label.toLowerCase().startsWith(ch)) {
              if (open) setActive(i);
              else onChange(options[i].value);
              break;
            }
          }
        }
    }
  };

  const sizeCls = size === 'sm' ? 'px-2 py-1.5 text-xs' : 'px-3 py-2 text-sm';

  return (
    <>
      <button
        ref={btnRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        // Space is handled on key down; stop the key up from clicking the button again (Firefox)
        onKeyUp={(e) => e.key === ' ' && e.preventDefault()}
        className={`w-full flex items-center justify-between gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-left text-slate-900 dark:text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed ${sizeCls} ${className}`}
      >
        {selected ? (
          <OptionText option={selected} />
        ) : (
          <span className="truncate text-slate-500 dark:text-slate-400">{placeholder}</span>
        )}
        <ChevronDown className={`w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open &&
        pos &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            style={{ position: 'fixed', left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: MAX_LIST_PX }}
            className="z-[60] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1"
          >
            {options.map((o, i) => (
              <li
                key={o.value || '__none'}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={o.value === value}
                onMouseEnter={() => setActive(i)}
                // Keep focus on the button so the keyboard keeps working
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
                className={`flex items-center justify-between gap-2 px-3 py-2 cursor-pointer ${
                  size === 'sm' ? 'text-xs' : 'text-sm'
                } text-slate-800 dark:text-slate-100 ${i === active ? 'bg-slate-100 dark:bg-slate-800' : ''}`}
              >
                <OptionText option={o} />
                {o.value === value && <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />}
              </li>
            ))}
          </ul>,
          document.body
        )}
    </>
  );
};
