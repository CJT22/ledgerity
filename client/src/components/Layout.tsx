import {
  CalendarDays,
  ChartNoAxesColumn,
  Ellipsis,
  HandCoins,
  LayoutDashboard,
  PiggyBank,
  Receipt,
  Search,
  Settings as SettingsIcon,
  TrendingUp,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { SEARCH_SHORTCUT, useCommandPalette } from './CommandPalette';
import { LogoMark } from './LogoMark';
import { OfflineBanner } from './ServerStatus';
import { ThemeToggle } from './ThemeToggle';

interface NavItem {
  to: string;
  label: string;
  icon: React.ElementType;
  end: boolean;
}

/** Sidebar groups (desktop), separated by thin dividers. */
const NAV_GROUPS: NavItem[][] = [
  [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays, end: false },
    { to: '/review', label: 'Review', icon: ChartNoAxesColumn, end: false },
  ],
  [
    { to: '/expenses', label: 'Expenses', icon: Receipt, end: false },
    { to: '/income', label: 'Income', icon: HandCoins, end: false },
    { to: '/savings', label: 'Savings', icon: PiggyBank, end: false },
    { to: '/projections', label: 'Projections', icon: TrendingUp, end: false },
  ],
  [{ to: '/settings', label: 'Settings', icon: SettingsIcon, end: false }],
];

/**
 * Phone tab bar: four pages plus More. Five tabs leave room for readable labels; the rest are
 * one tap away in the More sheet (and Income and Savings also from the Dashboard's cards).
 */
const PHONE_TABS: NavItem[] = [
  { to: '/', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/expenses', label: 'Expenses', icon: Receipt, end: false },
  { to: '/projections', label: 'Projections', icon: TrendingUp, end: false },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays, end: false },
];
const MORE_ITEMS: (NavItem & { hint: string })[] = [
  { to: '/income', label: 'Income', icon: HandCoins, end: false, hint: 'Jobs, ventures, investments' },
  { to: '/savings', label: 'Savings', icon: PiggyBank, end: false, hint: 'Goals and funds' },
  { to: '/review', label: 'Review', icon: ChartNoAxesColumn, end: false, hint: 'Month and year in review' },
  { to: '/settings', label: 'Settings', icon: SettingsIcon, end: false, hint: 'Backups and preferences' },
];

const isActive = (pathname: string, item: Pick<NavItem, 'to' | 'end'>) =>
  item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`);

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const { openSearch } = useCommandPalette();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = MORE_ITEMS.some((i) => isActive(location.pathname, i));

  // Close the More sheet when the page changes or Escape is pressed
  useEffect(() => setMoreOpen(false), [location.pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMoreOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
          <LogoMark size={32} />
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <NavLink
                to="/"
                className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap"
              >
                Ledgerity
              </NavLink>
              <VersionTag />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
              Your money, today and ahead
            </p>
          </div>
        </div>

        <div className="px-3 pt-4">
          <button
            type="button"
            onClick={openSearch}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
          >
            <Search className="w-4 h-4 shrink-0" />
            <span className="flex-1 text-left">Search…</span>
            <kbd className="text-[10px] font-medium font-sans text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded px-1.5 py-0.5 bg-white dark:bg-slate-900">
              {SEARCH_SHORTCUT}
            </kbd>
          </button>
        </div>

        <nav className="flex-1 px-3 py-3 overflow-y-auto" aria-label="Primary Navigation">
          {NAV_GROUPS.map((group, gi) => (
            <div
              key={gi}
              className={`space-y-1 ${gi > 0 ? 'mt-3 pt-3 border-t border-slate-100 dark:border-slate-800' : ''}`}
            >
              {group.map((item) => {
                const Icon = item.icon;
                const active = isActive(location.pathname, item);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-600 dark:text-emerald-400' : ''}`} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Appearance
          </div>
          <ThemeToggle fullWidth />
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        <OfflineBanner />
        {/* Mobile compact header */}
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm">
          <div className="flex items-center gap-2">
            <LogoMark size={22} />
            <NavLink
              to="/"
              className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap"
            >
              Ledgerity
            </NavLink>
            <VersionTag />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openSearch}
              aria-label="Search"
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              <Search className="w-[18px] h-[18px]" />
            </button>
            <ThemeToggle compact />
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </main>
      </div>

      {/* Phone: More sheet */}
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="More pages">
          <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-xs" onClick={() => setMoreOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">More</h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {MORE_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isActive(location.pathname, item);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={`flex flex-col gap-2 rounded-xl border p-3.5 transition-colors ${
                      active
                        ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-500/10'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px]" />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">{item.label}</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">{item.hint}</span>
                    </span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar: 4 pages + More */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 pb-[env(safe-area-inset-bottom)] border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm grid grid-cols-5"
        aria-label="Mobile Navigation"
      >
        {PHONE_TABS.map((item) => {
          const Icon = item.icon;
          const active = isActive(location.pathname, item) && !moreOpen;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={`h-16 flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <TabIcon icon={Icon} active={active} />
              <span className="truncate max-w-full px-0.5">{item.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          className={`h-16 flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
            moreActive || moreOpen ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <TabIcon icon={Ellipsis} active={moreActive || moreOpen} />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
};

/** A tab's icon, sitting in a soft pill when its tab is the current one. */
const TabIcon: React.FC<{ icon: React.ElementType; active: boolean }> = ({ icon: Icon, active }) => (
  <span
    className={`flex items-center justify-center w-12 h-7 rounded-full transition-colors ${
      active ? 'bg-emerald-100 dark:bg-emerald-500/15' : ''
    }`}
  >
    <Icon className="w-5 h-5" />
  </span>
);

/** App version (from package.json at build time). */
export const VersionTag: React.FC = () => (
  <span
    className="text-[10px] font-medium font-mono-num text-slate-500 dark:text-slate-400"
    title={`Ledgerity version ${__APP_VERSION__}`}
  >
    v{__APP_VERSION__}
  </span>
);
