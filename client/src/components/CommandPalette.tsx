import {
  CalendarDays,
  ChartNoAxesColumn,
  CornerDownLeft,
  Download,
  HandCoins,
  LayoutDashboard,
  Moon,
  PiggyBank,
  Receipt,
  Search,
  Settings as SettingsIcon,
  Sun,
  TrendingUp,
} from 'lucide-react';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useApp } from '../context/AppContext';
import { todayISODate } from '@shared/domain';
import { SearchEntry, SearchEntryKind } from '@shared/types';
import { IconTile } from './IconTile';
import { QUICK_ACTIONS, useQuickActions } from './QuickActions';

interface CommandPaletteValue {
  openSearch: () => void;
}

const CommandPaletteContext = createContext<CommandPaletteValue | null>(null);

export function useCommandPalette(): CommandPaletteValue {
  const ctx = useContext(CommandPaletteContext);
  if (!ctx) throw new Error('useCommandPalette must be used inside CommandPaletteProvider');
  return ctx;
}

/** "Ctrl K" or "⌘K", whichever this computer uses. */
export const SEARCH_SHORTCUT =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';

const RECENT_KEY = 'ledgerity_recent_search';
const MAX_RECENT = 5;
const MAX_RESULTS = 40;

const KIND_GROUP: Record<SearchEntryKind, string> = {
  expense: 'Expenses',
  part: 'Expenses',
  plan: 'Expenses',
  income: 'Income',
  income_schedule: 'Income',
  goal: 'Savings',
  savings_schedule: 'Savings',
  projection: 'Projections',
  projection_item: 'Projections',
};
const GROUP_ORDER = ['Actions', 'Pages', 'Recent', 'Expenses', 'Income', 'Savings', 'Projections'];

interface Command {
  key: string;
  group: string;
  title: string;
  subtitle?: string;
  /** Words that find it besides its title. */
  keywords?: string;
  icon?: React.ReactNode;
  entry?: SearchEntry;
  run: () => void;
}

function readRecent(): string[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function rememberRecent(key: string) {
  try {
    const next = [key, ...readRecent().filter((k) => k !== key)].slice(0, MAX_RECENT);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable: recent picks just aren't remembered
  }
}

/**
 * How well `text` matches `query` (0 = not at all). Every word of the query must appear; words
 * at the start of the text or of a word score higher. Small typos are forgiven when the query's
 * letters appear in order close together in the title (e.g. "gmng pc" finds "Gaming PC", but
 * "gam" doesn't find "Log a payment").
 */
export function matchScore(query: string, title: string, extra = ''): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const t = title.toLowerCase();
  const all = `${t} ${extra.toLowerCase()}`;
  let score = 0;
  for (const word of q.split(/\s+/)) {
    const i = all.indexOf(word);
    if (i >= 0) {
      score += i === 0 ? 30 : /\s|[-–(·/]/.test(all[i - 1]) ? 20 : 10;
      if (i < t.length) score += 5; // in the title, not only the subtitle
      continue;
    }
    // Letters in order within the title, spread over at most twice the word's length
    if (word.length < 3) return 0;
    let best = -1;
    for (let start = t.indexOf(word[0]); start >= 0; start = t.indexOf(word[0], start + 1)) {
      let pos = start + 1;
      let ok = true;
      for (const ch of word.slice(1)) {
        pos = t.indexOf(ch, pos);
        if (pos < 0) {
          ok = false;
          break;
        }
        pos++;
      }
      if (ok && pos - start <= word.length * 2) {
        best = start;
        break;
      }
    }
    if (best < 0) return 0;
    score += 3;
  }
  return score;
}

function downloadText(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const iconCls = 'w-4 h-4 text-slate-500 dark:text-slate-400';

/** Search everything (Ctrl+K / ⌘K), and run common actions, from any page. */
export const CommandPaletteProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const { openQuickAction } = useQuickActions();
  const { settings, updateSettings, toast, dataVersion } = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [entries, setEntries] = useState<SearchEntry[] | null>(null);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const loadedVersion = useRef(-1);

  const openSearch = useCallback(() => {
    setQuery('');
    setActive(0);
    setOpen(true);
  }, []);

  // Ctrl+K / ⌘K from anywhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => {
          if (!o) {
            setQuery('');
            setActive(0);
          }
          return !o;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Load what can be found each time it opens after data changed (cheap: names only)
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    if (loadedVersion.current === dataVersion && entries) return;
    let cancelled = false;
    api
      .getSearchIndex()
      .then((list) => {
        if (cancelled) return;
        setEntries(list);
        loadedVersion.current = dataVersion;
      })
      .catch(() => {
        if (cancelled) return;
        // Don't retry in a loop: search still finds pages and actions
        setEntries([]);
        loadedVersion.current = dataVersion;
      });
    return () => {
      cancelled = true;
    };
  }, [open, dataVersion, entries]);

  // Reload next time after something is added or deleted elsewhere
  useEffect(() => {
    loadedVersion.current = -1;
  }, [dataVersion]);

  const close = () => setOpen(false);

  const commands = useMemo<Command[]>(() => {
    const go = (to: string) => () => navigate(to);
    const actions: Command[] = [
      ...QUICK_ACTIONS.map((a) => {
        const Icon = a.icon;
        return {
          key: `action:${a.kind}`,
          group: 'Actions',
          title: a.label,
          subtitle: a.hint,
          keywords: 'add new create log',
          icon: <Icon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
          run: () => openQuickAction(a.kind),
        };
      }),
      {
        key: 'action:theme',
        group: 'Actions',
        title: settings.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        keywords: 'theme appearance dark light mode',
        icon: settings.theme === 'dark' ? <Sun className={iconCls} /> : <Moon className={iconCls} />,
        run: () => void updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' }),
      },
      {
        key: 'action:backup',
        group: 'Actions',
        title: 'Download a backup (JSON)',
        keywords: 'export save backup download',
        icon: <Download className={iconCls} />,
        run: () => {
          api
            .exportBackup()
            .then((json) => {
              downloadText(`ledgerity-backup-${todayISODate()}.json`, json, 'application/json');
              toast('Backup downloaded');
            })
            .catch((err: unknown) => toast(err instanceof Error ? err.message : 'Export failed', 'error'));
        },
      },
    ];
    const pages: Command[] = [
      { key: 'page:/', title: 'Dashboard', icon: <LayoutDashboard className={iconCls} />, run: go('/'), keywords: 'home overview' },
      { key: 'page:/calendar', title: 'Calendar', icon: <CalendarDays className={iconCls} />, run: go('/calendar'), keywords: 'dates month schedule' },
      { key: 'page:/review', title: 'Review', icon: <ChartNoAxesColumn className={iconCls} />, run: go('/review'), keywords: 'monthly yearly report summary' },
      { key: 'page:/expenses', title: 'Expenses', icon: <Receipt className={iconCls} />, run: go('/expenses') },
      { key: 'page:/income', title: 'Income', icon: <HandCoins className={iconCls} />, run: go('/income') },
      { key: 'page:/savings', title: 'Savings', icon: <PiggyBank className={iconCls} />, run: go('/savings') },
      { key: 'page:/projections', title: 'Projections', icon: <TrendingUp className={iconCls} />, run: go('/projections'), keywords: 'forecast scenarios' },
      { key: 'page:/settings', title: 'Settings', icon: <SettingsIcon className={iconCls} />, run: go('/settings'), keywords: 'backup currency preferences' },
    ].map((p) => ({ ...p, group: 'Pages', subtitle: 'Page' }));
    const found: Command[] = (entries ?? []).map((e) => ({
      key: e.key,
      group: KIND_GROUP[e.kind],
      title: e.title,
      subtitle: e.archived ? `${e.subtitle} · archived` : e.subtitle,
      entry: e,
      run: go(e.to),
    }));
    return [...actions, ...pages, ...found];
  }, [entries, navigate, openQuickAction, settings.theme, updateSettings, toast]);

  const results = useMemo(() => {
    const q = query.trim();
    if (!q) {
      // Nothing typed: recent picks, then the actions and pages
      const byKey = new Map(commands.map((c) => [c.key, c]));
      const recent = readRecent()
        .map((k) => byKey.get(k))
        .filter((c): c is Command => Boolean(c))
        .map((c) => ({ ...c, group: 'Recent' }));
      const recentKeys = new Set(recent.map((c) => c.key));
      return [...recent, ...commands.filter((c) => (c.group === 'Actions' || c.group === 'Pages') && !recentKeys.has(c.key))];
    }
    return commands
      .map((c) => ({ c, score: matchScore(q, c.title, `${c.subtitle ?? ''} ${c.keywords ?? ''}`) - (c.entry?.archived ? 4 : 0) }))
      .filter((x) => x.score > 0)
      .sort(
        (a, b) =>
          GROUP_ORDER.indexOf(a.c.group) - GROUP_ORDER.indexOf(b.c.group) || b.score - a.score || a.c.title.localeCompare(b.c.title)
      )
      .slice(0, MAX_RESULTS)
      .map((x) => x.c);
    // `open`: recent picks are re-read each time search opens
  }, [commands, query, open]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const runCommand = (c: Command) => {
    // The theme switch reads differently each time, so it isn't kept as a recent pick
    if (c.key !== 'action:theme') rememberRecent(c.key);
    close();
    c.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const c = results[active];
      if (c) runCommand(c);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      // Keep a dialog that's open underneath from closing too
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      if (query) setQuery('');
      else close();
    }
  };

  let lastGroup = '';
  return (
    <CommandPaletteContext.Provider value={{ openSearch }}>
      {children}
      {open && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center p-3 sm:p-4 sm:pt-[12vh] bg-slate-950/50 backdrop-blur-xs" role="dialog" aria-modal="true" aria-label="Search">
          <div className="absolute inset-0" onClick={close} />
          <div className="relative z-10 w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl flex flex-col max-h-[80vh] overflow-hidden">
            <div className="flex items-center gap-2.5 px-4 border-b border-slate-200 dark:border-slate-800">
              <Search className="w-4 h-4 shrink-0 text-slate-400" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Search expenses, income, savings, projections…"
                className="flex-1 min-w-0 py-3.5 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                role="combobox"
                aria-expanded="true"
                aria-controls="command-results"
                aria-activedescendant={results[active] ? `cmd-${active}` : undefined}
              />
              <kbd className="hidden sm:inline text-[10px] font-medium text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5">Esc</kbd>
            </div>
            <div ref={listRef} id="command-results" role="listbox" className="flex-1 overflow-y-auto p-2">
              {entries === null && query.trim() ? (
                <p className="px-3 py-6 text-center text-sm text-slate-500 dark:text-slate-400">Loading…</p>
              ) : results.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-slate-500 dark:text-slate-400">Nothing matches “{query.trim()}”.</p>
              ) : (
                results.map((c, i) => {
                  const header = c.group !== lastGroup ? c.group : null;
                  lastGroup = c.group;
                  return (
                    <React.Fragment key={`${c.group}:${c.key}`}>
                      {header && (
                        <div className="px-3 pt-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          {header}
                        </div>
                      )}
                      <button
                        type="button"
                        id={`cmd-${i}`}
                        data-index={i}
                        role="option"
                        aria-selected={i === active}
                        onMouseMove={() => setActive(i)}
                        onClick={() => runCommand(c)}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
                          i === active ? 'bg-slate-100 dark:bg-slate-800' : ''
                        }`}
                      >
                        <span className="w-7 h-7 shrink-0 flex items-center justify-center">
                          {c.entry?.icon ? (
                            <IconTile icon={c.entry.icon} color={c.entry.color ?? null} size="sm" />
                          ) : c.icon ? (
                            c.icon
                          ) : (
                            <TrendingUp className={iconCls} />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{c.title}</span>
                          {c.subtitle && (
                            <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">{c.subtitle}</span>
                          )}
                        </span>
                        {i === active && <CornerDownLeft className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />}
                      </button>
                    </React.Fragment>
                  );
                })
              )}
            </div>
            <div className="hidden sm:flex items-center gap-4 px-4 py-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
              <span>↑↓ to move</span>
              <span>Enter to open</span>
              <span>Esc to close</span>
            </div>
          </div>
        </div>
      )}
    </CommandPaletteContext.Provider>
  );
};
