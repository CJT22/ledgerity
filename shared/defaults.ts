import { AppState, Settings } from './types';

/**
 * JSON export format version (also the in-memory AppState version).
 *  - 9 (2.18.0): rolling projections (rolling, rollingMonths) and settings.mainProjectionId.
 *  - 10 (2.24.0): balance checkpoints keep the sources they were added up from (checkpoint.sources).
 */
export const EXPORT_VERSION = 10;

export const DEFAULT_SETTINGS: Settings = {
  currencyCode: 'PHP',
  locale: 'en-PH',
  dateFormat: 'MMM d, yyyy',
  theme: 'dark',
  cutoffDays: [15, 30],
  defaultWeekendRule: 'none',
  upcomingHorizonMonths: 12,
  // Off by default: no login, so other devices on the network are opt-in.
  lanAccess: false,
  setupComplete: false,
  mainProjectionId: null,
};

/** Blank workspace with default settings. */
export function createEmptyState(settings: Partial<Settings> = {}): AppState {
  return {
    version: EXPORT_VERSION,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    expenses: [],
    parts: [],
    plans: [],
    payments: [],
    projections: [],
    projectionItems: [],
    overrides: [],
    exclusions: [],
    checkpoints: [],
    advances: [],
    incomeSources: [],
    incomeSchedules: [],
    incomeOverrides: [],
    incomeEntries: [],
    incomeValuations: [],
    savingsGoals: [],
    savingsSchedules: [],
    savingsOverrides: [],
    savingsEntries: [],
  };
}
