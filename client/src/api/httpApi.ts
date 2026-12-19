import {
  AffordabilityParams,
  AffordabilityResult,
  AppState,
  BackupInfo,
  BalanceCheckpoint,
  CalendarData,
  DashboardData,
  Expense,
  ExpenseDetailPayload,
  ExpenseSummary,
  IncomeEntry,
  IncomeSchedule,
  IncomeScheduleOverride,
  IncomeSource,
  IncomeSourceDetailPayload,
  IncomeSourceSummary,
  IncomeValuation,
  InstallmentAdvance,
  InstallmentPlan,
  ISODate,
  LinkedExclusion,
  Money,
  OccurrenceOverride,
  Part,
  WithAlreadyPaid,
  Payment,
  PlanCharge,
  Projection,
  ProjectionComparison,
  ProjectionItem,
  ProjectionResult,
  ReviewData,
  SavingsEntry,
  SavingsGoal,
  SavingsGoalDetailPayload,
  SavingsGoalSummary,
  SavingsPurchaseInput,
  SavingsSchedule,
  SavingsScheduleOverride,
  SearchEntry,
  Settings,
  SystemInfo,
  UndoHandle,
} from '@shared/types';
import { ApiClient, SavingsGoalCreate } from './client';
import { ApiError, SERVER_STATUS_EVENT, ServerStatusDetail } from './errors';

const BASE = '/api/v1';
/** Response header with the token that undoes a delete (server/src/controllers). */
const UNDO_HEADER = 'X-Ledgerity-Undo';

let lastOnline = true;
function reportStatus(online: boolean) {
  if (online === lastOnline) return;
  lastOnline = online;
  window.dispatchEvent(
    new CustomEvent<ServerStatusDetail>(SERVER_STATUS_EVENT, { detail: { online } })
  );
}

/**
 * JSON body encoder. `undefined` becomes `null` so that clearing a field in a PATCH
 * (e.g. `{ notes: undefined }`) actually clears it on the server instead of being dropped.
 */
const encode = (body: unknown) => JSON.stringify(body, (_k, v) => (v === undefined ? null : v));

const enc = encodeURIComponent;

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  responseType: 'json' | 'text' = 'json',
  onHeaders?: (headers: Headers) => void
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        Accept: responseType === 'json' ? 'application/json' : '*/*',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(method !== 'GET' ? { 'X-Ledgerity-Client': '1' } : {}),
      },
      body: body !== undefined ? encode(body) : undefined,
    });
  } catch {
    reportStatus(false);
    throw new ApiError("Can't reach the Ledgerity server. Is it still running?", 0);
  }
  reportStatus(true);
  onHeaders?.(res.headers);

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let issues: ApiError['issues'];
    try {
      const data = await res.json();
      if (data?.error) message = String(data.error);
      issues = data?.issues;
    } catch {
      // non-JSON error body
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      // Vite dev proxy answers like this when the API process is down
      reportStatus(false);
      throw new ApiError("Can't reach the Ledgerity server. Is it still running?", 0);
    }
    throw new ApiError(message, res.status, issues);
  }
  if (res.status === 204) return undefined as T;
  if (responseType === 'text') {
    const text = await res.text();
    return text.replace(/^﻿/, '') as T;
  }
  return (await res.json()) as T;
}

const get = <T>(path: string) => request<T>('GET', path);
const post = <T>(path: string, body: unknown = {}) => request<T>('POST', path, body);
const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, body);
const put = <T>(path: string, body: unknown) => request<T>('PUT', path, body);
/** A delete that can be undone: resolves to the undo handle the server sent, if any. */
const del = async (path: string): Promise<UndoHandle | null> => {
  let undo: UndoHandle | null = null;
  await request<unknown>('DELETE', path, undefined, 'json', (h) => {
    const token = h.get(UNDO_HEADER);
    if (token) undo = { token };
  });
  return undo;
};
/** A delete that can't be undone (resetting a date to its schedule). */
const delPlain = async (path: string): Promise<void> => {
  await request<void>('DELETE', path);
};

/** Talks to the local Node/SQLite server. Mirrors the REST routes in server/src/routes. */
class HttpApiClient implements ApiClient {
  readonly isPersistent = true;

  getDashboard = () => get<DashboardData>('/dashboard');
  getCalendar = (from: ISODate, to: ISODate) => get<CalendarData>(`/calendar?from=${enc(from)}&to=${enc(to)}`);
  getReview = (period: string) => get<ReviewData>(`/review/${enc(period)}`);
  getSearchIndex = () => get<SearchEntry[]>('/search-index');
  undo = async (token: string) => {
    await post<void>('/undo', { token });
  };

  getSettings = () => get<Settings>('/settings');
  updateSettings = (p: Partial<Settings>) => patch<Settings>('/settings', p);


  getExpenses = () => get<ExpenseSummary[]>('/expenses');
  getExpense = (id: string) => get<ExpenseDetailPayload>(`/expenses/${enc(id)}`);
  createExpense = (data: Omit<Expense, 'id'>) => post<Expense>('/expenses', data);
  updateExpense = (id: string, p: Partial<Expense>) => patch<Expense>(`/expenses/${enc(id)}`, p);
  deleteExpense = (id: string) => del(`/expenses/${enc(id)}`);

  createPart = (data: WithAlreadyPaid<Omit<Part, 'id'>>) => post<Part>('/parts', data);
  updatePart = (id: string, p: WithAlreadyPaid<Partial<Part>>) => patch<Part>(`/parts/${enc(id)}`, p);
  deletePart = (id: string) => del(`/parts/${enc(id)}`);

  createInstallmentPlan = (data: WithAlreadyPaid<Omit<InstallmentPlan, 'id' | 'charges'>>) =>
    post<InstallmentPlan>('/plans', data);
  updateInstallmentPlan = (id: string, p: WithAlreadyPaid<Partial<InstallmentPlan>>) =>
    patch<InstallmentPlan>(`/plans/${enc(id)}`, stripReadOnly(p));
  deleteInstallmentPlan = (id: string) => del(`/plans/${enc(id)}`);
  addPlanCharge = (planId: string, charge: Omit<PlanCharge, 'id'>) =>
    post<InstallmentPlan>(`/plans/${enc(planId)}/charges`, charge);
  deletePlanCharge = (planId: string, chargeId: string) => del(`/plans/${enc(planId)}/charges/${enc(chargeId)}`);

  logPayment = (data: Omit<Payment, 'id'>) => post<Payment>('/payments', data);
  updatePayment = (id: string, p: Partial<Payment>) => patch<Payment>(`/payments/${enc(id)}`, p);
  deletePayment = (id: string) => del(`/payments/${enc(id)}`);

  getIncomeSources = () => get<IncomeSourceSummary[]>('/income');
  getIncomeSource = (id: string) => get<IncomeSourceDetailPayload>(`/income/sources/${enc(id)}`);
  createIncomeSource = (data: Omit<IncomeSource, 'id'>) => post<IncomeSource>('/income/sources', data);
  updateIncomeSource = (id: string, p: Partial<IncomeSource>) =>
    patch<IncomeSource>(`/income/sources/${enc(id)}`, stripReadOnly(p));
  deleteIncomeSource = (id: string) => del(`/income/sources/${enc(id)}`);
  createIncomeSchedule = (data: Omit<IncomeSchedule, 'id'>) => post<IncomeSchedule>('/income/schedules', data);
  updateIncomeSchedule = (id: string, p: Partial<IncomeSchedule>) => {
    // A schedule cannot move to another source
    const { sourceId: _sourceId, ...rest } = stripReadOnly(p);
    return patch<IncomeSchedule>(`/income/schedules/${enc(id)}`, rest);
  };
  deleteIncomeSchedule = (id: string) => del(`/income/schedules/${enc(id)}`);
  upsertIncomeOverride = (o: IncomeScheduleOverride) => put<IncomeScheduleOverride>('/income/overrides', o);
  deleteIncomeOverride = (scheduleId: string, originalDate: ISODate) =>
    delPlain(`/income/overrides/${enc(scheduleId)}/${enc(originalDate)}`);
  createIncomeEntry = (data: Omit<IncomeEntry, 'id'>) => post<IncomeEntry>('/income/entries', data);
  updateIncomeEntry = (id: string, p: Partial<IncomeEntry>) => {
    const { sourceId: _sourceId, ...rest } = stripReadOnly(p);
    return patch<IncomeEntry>(`/income/entries/${enc(id)}`, rest);
  };
  deleteIncomeEntry = (id: string) => del(`/income/entries/${enc(id)}`);
  createIncomeValuation = (data: Omit<IncomeValuation, 'id'>) =>
    post<IncomeValuation>('/income/valuations', data);
  updateIncomeValuation = (id: string, p: Partial<IncomeValuation>) => {
    const { sourceId: _sourceId, ...rest } = stripReadOnly(p);
    return patch<IncomeValuation>(`/income/valuations/${enc(id)}`, rest);
  };
  deleteIncomeValuation = (id: string) => del(`/income/valuations/${enc(id)}`);

  getSavingsGoals = () => get<SavingsGoalSummary[]>('/savings');
  getSavingsGoal = (id: string) => get<SavingsGoalDetailPayload>(`/savings/goals/${enc(id)}`);
  createSavingsGoal = (data: SavingsGoalCreate) => post<SavingsGoal>('/savings/goals', data);
  updateSavingsGoal = (id: string, p: Partial<SavingsGoal>) =>
    patch<SavingsGoal>(`/savings/goals/${enc(id)}`, stripReadOnly(p));
  deleteSavingsGoal = (id: string) => del(`/savings/goals/${enc(id)}`);
  closeSavingsGoal = (id: string, date: ISODate) => post<SavingsGoal>(`/savings/goals/${enc(id)}/close`, { date });
  reopenSavingsGoal = (id: string) => post<SavingsGoal>(`/savings/goals/${enc(id)}/reopen`);
  purchaseWithSavings = (id: string, input: SavingsPurchaseInput) =>
    post<SavingsGoal>(`/savings/goals/${enc(id)}/purchase`, input);
  createSavingsSchedule = (data: Omit<SavingsSchedule, 'id'>) => post<SavingsSchedule>('/savings/schedules', data);
  updateSavingsSchedule = (id: string, p: Partial<SavingsSchedule>) => {
    const { goalId: _goalId, ...rest } = stripReadOnly(p);
    return patch<SavingsSchedule>(`/savings/schedules/${enc(id)}`, rest);
  };
  deleteSavingsSchedule = (id: string) => del(`/savings/schedules/${enc(id)}`);
  upsertSavingsOverride = (o: SavingsScheduleOverride) => put<SavingsScheduleOverride>('/savings/overrides', o);
  deleteSavingsOverride = (scheduleId: string, originalDate: ISODate) =>
    delPlain(`/savings/overrides/${enc(scheduleId)}/${enc(originalDate)}`);
  createSavingsEntry = (data: Omit<SavingsEntry, 'id'>) => post<SavingsEntry>('/savings/entries', data);
  updateSavingsEntry = (id: string, p: Partial<SavingsEntry>) => {
    const { goalId: _goalId, ...rest } = stripReadOnly(p);
    return patch<SavingsEntry>(`/savings/entries/${enc(id)}`, rest);
  };
  deleteSavingsEntry = (id: string) => del(`/savings/entries/${enc(id)}`);

  getProjections = () => get<ProjectionResult[]>('/projections');
  getProjection = (id: string) => get<Projection>(`/projections/${enc(id)}`);
  runProjection = (id: string) => get<ProjectionResult>(`/projections/${enc(id)}/run`);
  createProjection = (data: Omit<Projection, 'id'>) => post<Projection>('/projections', data);
  updateProjection = (id: string, p: Partial<Projection>) =>
    patch<Projection>(`/projections/${enc(id)}`, stripReadOnly(p));
  deleteProjection = (id: string) => del(`/projections/${enc(id)}`);
  duplicateProjection = (id: string, newName?: string) =>
    post<Projection>(`/projections/${enc(id)}/duplicate`, { name: newName });
  compareProjections = (ids: string[]) =>
    get<ProjectionComparison>(`/projections/compare?ids=${ids.map(enc).join(',')}`);

  checkAffordability = (params: AffordabilityParams) => post<AffordabilityResult>('/affordability', params);

  createProjectionItem = (data: Omit<ProjectionItem, 'id'>) =>
    post<ProjectionItem>('/projection-items', data);
  updateProjectionItem = (id: string, p: Partial<ProjectionItem>) =>
    patch<ProjectionItem>(`/projection-items/${enc(id)}`, stripReadOnly(p));
  deleteProjectionItem = (id: string) => del(`/projection-items/${enc(id)}`);

  upsertOverride = (o: OccurrenceOverride) => put<OccurrenceOverride>('/overrides', o);
  deleteOverride = (itemId: string, originalDate: ISODate) =>
    delPlain(`/overrides/${enc(itemId)}/${enc(originalDate)}`);

  toggleExclusion = async (e: LinkedExclusion) =>
    (await post<{ excluded: boolean }>('/exclusions/toggle', e)).excluded;

  createAdvance = (data: Omit<InstallmentAdvance, 'id'>) => post<InstallmentAdvance>('/advances', data);
  updateAdvance = (id: string, p: Partial<InstallmentAdvance>) => {
    // The projection an advance belongs to cannot change
    const { projectionId: _projectionId, ...rest } = stripReadOnly(p);
    return patch<InstallmentAdvance>(`/advances/${enc(id)}`, rest);
  };
  deleteAdvance = (id: string) => del(`/advances/${enc(id)}`);

  createCheckpoint = (data: Omit<BalanceCheckpoint, 'id'>) =>
    post<BalanceCheckpoint>('/checkpoints', data);
  deleteCheckpoint = (id: string) => del(`/checkpoints/${enc(id)}`);

  uploadIconImage = (dataUrl: string) => post<{ id: string }>('/icons', { dataUrl });
  iconImageUrl = (id: string) => `${BASE}/icons/${enc(id)}`;

  exportBackup = () => request<string>('GET', '/export/backup.json', undefined, 'text');
  importBackup = (json: string) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      return Promise.reject(new ApiError('That file is not valid JSON.', 400));
    }
    return post<AppState>('/import/backup.json', parsed);
  };
  exportExpensesCsv = () => request<string>('GET', '/export/expenses.csv', undefined, 'text');
  exportProjectionCsv = (id: string) =>
    request<string>('GET', `/export/projections/${enc(id)}/csv`, undefined, 'text');
  resetDemoData = () => post<AppState>('/system/reset-demo');
  clearAllData = () => post<AppState>('/system/clear');

  listBackups = () => get<BackupInfo[]>('/backups');
  createBackup = () => post<BackupInfo>('/backups');
  restoreBackup = (fileName: string) => post<void>(`/backups/${enc(fileName)}/restore`);
  backupDownloadUrl = (fileName: string) => `${BASE}/backups/${enc(fileName)}/download`;
  getSystemInfo = () => get<SystemInfo>('/system/info');
}

/** Pages sometimes pass whole objects as patches; drop fields the server owns. */
function stripReadOnly<T extends object>(p: T): T {
  const { id: _id, ...rest } = p as T & { id?: unknown };
  return rest as T;
}

export const httpApi: ApiClient = new HttpApiClient();
