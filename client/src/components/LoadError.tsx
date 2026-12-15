import { AlertTriangle, RotateCw } from 'lucide-react';
import React, { useState } from 'react';
import { ApiError } from '../api';

/** True when a load failed because the thing doesn't exist (as opposed to the server being down). */
export const isNotFoundError = (err: unknown): boolean =>
  // ApiError from the server; NotFoundError from the in-browser demo, which runs the same queries
  (err instanceof ApiError && err.status === 404) || (err instanceof Error && err.name === 'NotFoundError');

/**
 * Shown when a page's data couldn't be loaded. Says so plainly (instead of an empty list or
 * "not found", which would look like the data is gone) and offers to try again.
 */
export const LoadError: React.FC<{
  /** What couldn't be loaded, e.g. "your expenses". */
  what: string;
  error: unknown;
  onRetry: () => Promise<unknown> | void;
}> = ({ what, error, onRetry }) => {
  const [retrying, setRetrying] = useState(false);
  const offline = error instanceof ApiError && error.isNetworkError;
  const detail = offline
    ? "Ledgerity's server isn't answering. Check that it's still running, then try again."
    : error instanceof Error && error.message
      ? error.message
      : 'Something went wrong.';

  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20 px-6 py-10 flex flex-col items-center text-center"
    >
      <div className="w-10 h-10 rounded-full bg-rose-100 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-3">
        <AlertTriangle className="w-5 h-5" aria-hidden="true" />
      </div>
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Couldn't load {what}</h3>
      <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mt-1 leading-relaxed break-words">
        {detail} Your data hasn't been changed.
      </p>
      <button
        type="button"
        onClick={() => void retry()}
        disabled={retrying}
        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-emerald-600 text-white hover:bg-slate-800 dark:hover:bg-emerald-700 disabled:opacity-50 transition-colors whitespace-nowrap"
      >
        <RotateCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
        {retrying ? 'Trying again…' : 'Try again'}
      </button>
    </div>
  );
};
