import React, { useEffect, useLayoutEffect, useRef, useState, useId } from 'react';
import { useApp } from '../context/AppContext';
import { getCurrencySymbol, parseMoneyInput } from '@shared/domain';
import { Money } from '@shared/types';

/** Inserts thousands separators into a plain numeric string ("-1234.5" → "-1,234.5"). */
function groupThousands(plain: string): string {
  const match = /^(-?)(\d*)(\.?\d*)$/.exec(plain);
  if (!match) return plain;
  const [, sign, int, frac] = match;
  return sign + int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + frac;
}

function centsToText(cents: Money): string {
  return cents === 0 ? '' : groupThousands((cents / 100).toFixed(2));
}

interface MoneyInputProps {
  value: Money;
  onChange: (cents: Money) => void;
  id?: string;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  className?: string;
  compact?: boolean;
}

export const MoneyInput: React.FC<MoneyInputProps> = ({
  value,
  onChange,
  id,
  label,
  placeholder = '0.00',
  disabled = false,
  required = false,
  error,
  className = '',
  compact = false,
}) => {
  // Ties the label to the input even when no id is passed (click-to-focus, screen readers)
  const autoId = useId();
  const inputId = id ?? autoId;
  const { settings } = useApp();
  const symbol = getCurrencySymbol(settings.currencyCode, settings.locale);
  const [text, setText] = useState<string>(() => centsToText(value));
  const inputRef = useRef<HTMLInputElement>(null);
  // Caret position to restore after commas are re-inserted, counted in non-comma characters
  const pendingCaret = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = inputRef.current;
    const target = pendingCaret.current;
    if (!el || target === null) return;
    pendingCaret.current = null;
    let pos = 0;
    let seen = 0;
    while (pos < text.length && seen < target) {
      if (text[pos] !== ',') seen++;
      pos++;
    }
    el.setSelectionRange(pos, pos);
  }, [text]);

  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(centsToText(value));
    }
  }, [value, focused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const caret = e.target.selectionStart ?? raw.length;
    let plain = raw.replace(/,/g, '');
    let caretInPlain = raw.slice(0, caret).replace(/,/g, '').length;

    // Backspace/Delete on a comma alone would be undone by re-grouping, so remove the adjacent digit instead
    const inputType = (e.nativeEvent as InputEvent).inputType;
    if (plain === text.replace(/,/g, '') && raw.length < text.length) {
      if (inputType === 'deleteContentBackward' && caretInPlain > 0) {
        plain = plain.slice(0, caretInPlain - 1) + plain.slice(caretInPlain);
        caretInPlain--;
      } else if (inputType === 'deleteContentForward') {
        plain = plain.slice(0, caretInPlain) + plain.slice(caretInPlain + 1);
      }
    }

    // Allow digits, one decimal point with up to 2 places, and an optional leading minus
    if (/^-?\d*\.?\d{0,2}$/.test(plain)) {
      pendingCaret.current = caretInPlain;
      setText(groupThousands(plain));
      onChange(parseMoneyInput(plain));
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const cents = parseMoneyInput(text);
    onChange(cents);
    setText(centsToText(cents));
  };

  return (
    <div className={className}>
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
        >
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </label>
      )}
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-3 text-xs font-medium text-slate-500 dark:text-slate-400">
          {symbol}
        </span>
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          inputMode="decimal"
          value={text}
          onFocus={() => setFocused(true)}
          onChange={handleChange}
          onBlur={handleBlur}
          placeholder={placeholder}
          disabled={disabled}
          className={`w-full rounded-lg border bg-white dark:bg-slate-950 font-mono-num tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50 ${
            compact ? 'py-1.5 pl-8 pr-2.5 text-xs' : 'py-2 pl-9 pr-3 text-sm'
          } ${
            error
              ? 'border-rose-500 dark:border-rose-500'
              : 'border-slate-300 dark:border-slate-700'
          }`}
        />
      </div>
      {error && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
};
