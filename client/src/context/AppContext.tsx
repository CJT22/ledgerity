import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { api, ApiError } from '../api';
import { SERVER_STATUS_EVENT, ServerStatusDetail } from '../api/errors';
import { DEFAULT_SETTINGS } from '@shared/defaults';
import { formatCompactMoney, formatDisplayDate, formatMoney } from '@shared/domain';
import { ISODate, Money, Settings, UndoHandle } from '@shared/types';

export type ToastVariant = 'success' | 'error' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  /** A button on the toast, e.g. Undo. */
  action?: ToastAction;
  /** How long the toast stays (default 3.6 s). */
  durationMs?: number;
}

export interface ToastMessage {
  id: string;
  message: string;
  variant: ToastVariant;
  action?: ToastAction;
}

/** How long a toast with an Undo button stays. */
const UNDO_TOAST_MS = 8000;

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface ConfirmState {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

interface AppContextValue {
  settings: Settings;
  ready: boolean;
  /** False while the server can't be reached. */
  serverOnline: boolean;
  /** Set when the very first load failed (nothing to show yet). */
  initialLoadError: string | null;
  resolvedTheme: 'light' | 'dark';
  refreshContext: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  formatAmount: (cents: Money, opts?: { showSign?: boolean }) => string;
  formatCompact: (cents: Money) => string;
  formatDate: (iso: ISODate | null | undefined) => string;
  toast: (message: string, variant?: ToastVariant, options?: ToastOptions) => void;
  /** "X deleted" with an Undo button (when the delete can be undone). */
  toastDeleted: (message: string, undo: UndoHandle | null) => void;
  dismissToast: (id: string) => void;
  /** Goes up whenever data changed outside the page (undo, quick add): pages reload on it. */
  dataVersion: number;
  notifyDataChanged: () => void;
  toasts: ToastMessage[];
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  confirmState: ConfirmState | null;
  resolveConfirm: (value: boolean) => void;
}


const AppContext = createContext<AppContextValue | null>(null);

/** Copy of the theme setting in this browser, used before settings arrive from the server. */
const THEME_CACHE_KEY = 'ledgerity_theme';

function readCachedTheme(): 'light' | 'dark' {
  try {
    return window.localStorage.getItem(THEME_CACHE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Start in the last theme used on this device (dark the first time), so the page doesn't
  // flash the wrong theme while settings load
  const [settings, setSettings] = useState<Settings>(() => ({ ...DEFAULT_SETTINGS, theme: readCachedTheme() }));
  const [ready, setReady] = useState(false);
  const [serverOnline, setServerOnline] = useState(true);
  const [initialLoadError, setInitialLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const notifyDataChanged = useCallback(() => setDataVersion((v) => v + 1), []);

  const refreshContext = useCallback(async () => {
    setSettings(await api.getSettings());
    setReady(true);
    setInitialLoadError(null);
  }, []);

  useEffect(() => {
    refreshContext().catch((err: unknown) => {
      setInitialLoadError(err instanceof Error ? err.message : 'Failed to load Ledgerity');
    });
  }, [refreshContext]);

  // Track server reachability (reported by the HTTP client)
  useEffect(() => {
    const onStatus = (e: Event) => {
      const online = (e as CustomEvent<ServerStatusDetail>).detail.online;
      setServerOnline(online);
      if (online && !ready) void refreshContext().catch(() => undefined);
    };
    window.addEventListener(SERVER_STATUS_EVENT, onStatus);
    return () => window.removeEventListener(SERVER_STATUS_EVENT, onStatus);
  }, [ready, refreshContext]);

  const resolvedTheme: 'light' | 'dark' = settings.theme === 'light' ? 'light' : 'dark';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
    try {
      window.localStorage.setItem(THEME_CACHE_KEY, resolvedTheme);
    } catch {
      // storage unavailable: the saved setting still applies once loaded
    }
  }, [resolvedTheme]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const updated = await api.updateSettings(patch);
    setSettings(updated);
  }, []);

  const formatAmount = useCallback(
    (cents: Money, opts?: { showSign?: boolean }) =>
      formatMoney(cents, settings.currencyCode, settings.locale, opts),
    [settings.currencyCode, settings.locale]
  );

  const formatCompact = useCallback(
    (cents: Money) =>
      formatCompactMoney(cents, settings.currencyCode, settings.locale),
    [settings.currencyCode, settings.locale]
  );

  const formatDate = useCallback(
    (iso: ISODate | null | undefined) => formatDisplayDate(iso, settings.dateFormat),
    [settings.dateFormat]
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((message: string, variant: ToastVariant = 'success', options?: ToastOptions) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, variant, action: options?.action }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, options?.durationMs ?? 3600);
  }, []);

  const toastDeleted = useCallback(
    (message: string, undo: UndoHandle | null) => {
      if (!undo) {
        toast(message);
        return;
      }
      let used = false;
      toast(message, 'success', {
        durationMs: UNDO_TOAST_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            if (used) return;
            used = true;
            api
              .undo(undo.token)
              .then(() => {
                notifyDataChanged();
                toast('Restored');
              })
              .catch((err: unknown) => toast(err instanceof Error ? err.message : "Couldn't undo", 'error', { durationMs: 7000 }));
          },
        },
      });
    },
    [toast, notifyDataChanged]
  );

  // Pages load data with try/finally; surface any API error they don't catch as a toast.
  useEffect(() => {
    const onUnhandled = (e: PromiseRejectionEvent) => {
      if (!(e.reason instanceof ApiError)) return;
      e.preventDefault();
      if (!e.reason.isNetworkError) toast(e.reason.message, 'error');
    };
    window.addEventListener('unhandledrejection', onUnhandled);
    return () => window.removeEventListener('unhandledrejection', onUnhandled);
  }, [toast]);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmState({ options, resolve });
    });
  }, []);

  const resolveConfirm = useCallback((value: boolean) => {
    setConfirmState((prev) => {
      if (prev) prev.resolve(value);
      return null;
    });
  }, []);

  const value: AppContextValue = {
    settings,
    ready,
    serverOnline,
    initialLoadError,
    resolvedTheme,
    refreshContext,
    updateSettings,
    formatAmount,
    formatCompact,
    formatDate,
    toast,
    toastDeleted,
    dismissToast,
    dataVersion,
    notifyDataChanged,
    toasts,
    confirm,
    confirmState,
    resolveConfirm,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

/**
 * Loads a page's data on mount, and again whenever data changes outside the page (an undo, or
 * something added from the quick-add menu or search). `load` should be a stable callback.
 */
export function usePageData(load: () => unknown): void {
  const { dataVersion } = useApp();
  useEffect(() => {
    void load();
  }, [load, dataVersion]);
}
