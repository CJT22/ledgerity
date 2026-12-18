import os from 'node:os';
import { createEmptyState } from '../../../shared/defaults';
import { buildCalendar, MAX_CALENDAR_DAYS } from '../../../shared/calendar';
import { diffDaysISO } from '../../../shared/domain';
import { buildDashboard, buildExpensesCsv, buildProjectionCsv, NotFoundError } from '../../../shared/queries';
import { buildReview } from '../../../shared/review';
import { buildSearchIndex } from '../../../shared/search';
import { imageIcon, parseIcon, parseIconImageDataUrl } from '../../../shared/icons';
import { createSeedState } from '../../../shared/seed';
import { AppState, CalendarData, DashboardData, ISODate, ReviewData, SearchEntry, Settings, SystemInfo } from '../../../shared/types';
import { schemaVersion } from '../db/connection';
import { BadRequestError } from '../lib/errors';
import { appStateSchema } from '../validation/schemas';
import { BackupService } from './backup.service';
import { iconImageId } from './icons.service';
import { ServiceContext } from './context';
import { UndoService } from './undo.service';

/** Display/behaviour preferences kept when data is reset or erased. */
const PRESERVED_SETTINGS: (keyof Settings)[] = [
  'currencyCode',
  'locale',
  'dateFormat',
  'theme',
  'cutoffDays',
  'defaultWeekendRule',
  'upcomingHorizonMonths',
  'lanAccess',
  'setupComplete',
];

function pick(settings: Settings, keys: (keyof Settings)[]): Partial<Settings> {
  const out: Partial<Settings> = {};
  for (const k of keys) (out as Record<string, unknown>)[k] = settings[k];
  return out;
}

/**
 * Gives a backup's pictures their content ids (as uploads get) and points icons at them. A
 * backup could otherwise pair an id with different content (hand-edited, or from the in-browser
 * demo, which uses random ids), and browsers that cached the id would show the wrong picture.
 */
function withContentImageIds(state: AppState): AppState {
  const remap = new Map<string, string>();
  const images = new Map<string, string>();
  for (const img of state.iconImages ?? []) {
    const parsed = parseIconImageDataUrl(img.dataUrl);
    if (!parsed) continue;
    const id = iconImageId(parsed.base64);
    remap.set(img.id, id);
    images.set(id, img.dataUrl);
  }
  const fix = <T extends { icon: string }>(item: T): T => {
    const p = parseIcon(item.icon);
    const id = p?.kind === 'image' ? remap.get(p.id) : undefined;
    return id ? { ...item, icon: imageIcon(id) } : item;
  };
  return {
    ...state,
    iconImages: [...images].map(([id, dataUrl]) => ({ id, dataUrl })),
    expenses: state.expenses.map(fix),
    incomeSources: (state.incomeSources ?? []).map(fix),
    savingsGoals: (state.savingsGoals ?? []).map(fix),
  };
}

export class DataService {
  constructor(
    private readonly ctx: ServiceContext,
    private readonly backups: BackupService,
    private readonly undo: UndoService
  ) {}

  private get m() {
    return this.ctx.models;
  }

  dashboard(): DashboardData {
    return buildDashboard(this.m.loadState(), this.ctx.today());
  }

  calendar(from: ISODate, to: ISODate): CalendarData {
    if (to < from) throw new BadRequestError('The end date must be on or after the start date');
    if (diffDaysISO(to, from) > MAX_CALENDAR_DAYS) throw new BadRequestError(`Ask for at most ${MAX_CALENDAR_DAYS} days at a time`);
    return buildCalendar(this.m.loadState(), from, to, this.ctx.today());
  }

  review(period: string): ReviewData {
    return buildReview(this.m.loadState(), period, this.ctx.today());
  }

  searchIndex(): SearchEntry[] {
    return buildSearchIndex(this.m.loadState());
  }

  exportJson(): string {
    const state: AppState = { ...this.m.loadState(), iconImages: this.m.iconImages.listInUse() };
    return JSON.stringify(state, null, 2);
  }

  /** Replaces all data with a JSON backup exported from this app. */
  importJson(raw: unknown): AppState {
    const parsed = appStateSchema.safeParse(raw);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      throw new BadRequestError(
        `Invalid Ledgerity backup file${first ? ` (${first.path.join('.')}: ${first.message})` : ''}`
      );
    }
    const state = withContentImageIds(parsed.data as unknown as AppState);
    // Phone access opens this computer to the network: a backup file (maybe from someone else, or
    // another computer) must never switch it on. It stays as this machine has it.
    const lanAccess = this.m.settings.get().lanAccess;
    return this.replaceAll({ ...state, settings: { ...state.settings, lanAccess } });
  }

  resetDemo(): AppState {
    const current = this.m.settings.get();
    const seed = createSeedState(this.ctx.today());
    // Network and theme are machine preferences, not demo content
    return this.replaceAll({
      ...seed,
      settings: { ...seed.settings, lanAccess: current.lanAccess, theme: current.theme, setupComplete: true },
    });
  }

  /** Erases all data, keeping display preferences. */
  clearAll(): AppState {
    return this.replaceAll(createEmptyState(pick(this.m.settings.get(), PRESERVED_SETTINGS)));
  }

  private replaceAll(state: AppState): AppState {
    // Safety copy first, unless there is nothing worth keeping (e.g. the first-run welcome)
    const current = this.m.loadState();
    const hasData =
      current.expenses.length > 0 ||
      current.payments.length > 0 ||
      current.projections.length > 0 ||
      current.incomeSources.length > 0 ||
      current.savingsGoals.length > 0;
    if (hasData) this.backups.create('pre-restore');
    this.m.replaceState(state);
    // Undoing a delete made before this would mix the old data into the new
    this.undo.clear();
    return this.m.loadState();
  }

  expensesCsv(): string {
    return buildExpensesCsv(this.m.loadState());
  }

  projectionCsv(id: string): string {
    const state = this.m.loadState();
    if (!state.projections.some((p) => p.id === id)) throw new NotFoundError('Projection');
    return buildProjectionCsv(state, id, this.ctx.today());
  }

  systemInfo(): SystemInfo {
    const { config } = this.ctx;
    const lanUrls: string[] = [];
    if (config.lanAccessActive) {
      for (const addrs of Object.values(os.networkInterfaces())) {
        for (const a of addrs ?? []) {
          if (a.family === 'IPv4' && !a.internal) lanUrls.push(`http://${a.address}:${config.port}`);
        }
      }
    }
    return {
      version: config.version,
      schemaVersion: schemaVersion(this.ctx.db),
      dataDir: config.dataDir,
      databaseFile: this.ctx.db.file,
      port: config.port,
      lanAccess: this.m.settings.get().lanAccess,
      lanAccessActive: config.lanAccessActive,
      lanUrls,
      localUrl: `http://localhost:${config.port}`,
    };
  }
}
