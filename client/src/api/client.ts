import {
  AffordabilityParams,
  AffordabilityResult,
  AppState,
  BackupInfo,
  BalanceCheckpoint,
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
  Payment,
  PlanCharge,
  Projection,
  ProjectionComparison,
  ProjectionItem,
  ProjectionResult,
  SavingsEntry,
  SavingsGoal,
  SavingsGoalDetailPayload,
  SavingsGoalSummary,
  SavingsPurchaseInput,
  SavingsSchedule,
  SavingsScheduleOverride,
  Settings,
  SystemInfo,
} from '@shared/types';

/** A new goal, with an optional starting balance (logged as a deposit today). */
export type SavingsGoalCreate = Omit<SavingsGoal, 'id'> & { startingAmount?: Money };

export interface ApiClient {
  getDashboard(): Promise<DashboardData>;

  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;


  getExpenses(): Promise<ExpenseSummary[]>;
  getExpense(id: string): Promise<ExpenseDetailPayload>;
  createExpense(data: Omit<Expense, 'id'>): Promise<Expense>;
  updateExpense(id: string, patch: Partial<Expense>): Promise<Expense>;
  deleteExpense(id: string): Promise<void>;

  createPart(data: Omit<Part, 'id'>): Promise<Part>;
  updatePart(id: string, patch: Partial<Part>): Promise<Part>;
  deletePart(id: string): Promise<void>;

  createInstallmentPlan(data: Omit<InstallmentPlan, 'id' | 'charges'>): Promise<InstallmentPlan>;
  updateInstallmentPlan(id: string, patch: Partial<InstallmentPlan>): Promise<InstallmentPlan>;
  deleteInstallmentPlan(id: string): Promise<void>;
  addPlanCharge(planId: string, charge: Omit<PlanCharge, 'id'>): Promise<InstallmentPlan>;
  deletePlanCharge(planId: string, chargeId: string): Promise<InstallmentPlan>;

  logPayment(data: Omit<Payment, 'id'>): Promise<Payment>;
  updatePayment(id: string, patch: Partial<Payment>): Promise<Payment>;
  deletePayment(id: string): Promise<void>;

  getIncomeSources(): Promise<IncomeSourceSummary[]>;
  getIncomeSource(id: string): Promise<IncomeSourceDetailPayload>;
  createIncomeSource(data: Omit<IncomeSource, 'id'>): Promise<IncomeSource>;
  updateIncomeSource(id: string, patch: Partial<IncomeSource>): Promise<IncomeSource>;
  deleteIncomeSource(id: string): Promise<void>;
  createIncomeSchedule(data: Omit<IncomeSchedule, 'id'>): Promise<IncomeSchedule>;
  updateIncomeSchedule(id: string, patch: Partial<IncomeSchedule>): Promise<IncomeSchedule>;
  deleteIncomeSchedule(id: string): Promise<void>;
  upsertIncomeOverride(override: IncomeScheduleOverride): Promise<IncomeScheduleOverride>;
  deleteIncomeOverride(scheduleId: string, originalDate: ISODate): Promise<void>;
  createIncomeEntry(data: Omit<IncomeEntry, 'id'>): Promise<IncomeEntry>;
  updateIncomeEntry(id: string, patch: Partial<IncomeEntry>): Promise<IncomeEntry>;
  deleteIncomeEntry(id: string): Promise<void>;
  createIncomeValuation(data: Omit<IncomeValuation, 'id'>): Promise<IncomeValuation>;
  updateIncomeValuation(id: string, patch: Partial<IncomeValuation>): Promise<IncomeValuation>;
  deleteIncomeValuation(id: string): Promise<void>;

  getSavingsGoals(): Promise<SavingsGoalSummary[]>;
  getSavingsGoal(id: string): Promise<SavingsGoalDetailPayload>;
  createSavingsGoal(data: SavingsGoalCreate): Promise<SavingsGoal>;
  updateSavingsGoal(id: string, patch: Partial<SavingsGoal>): Promise<SavingsGoal>;
  deleteSavingsGoal(id: string): Promise<void>;
  closeSavingsGoal(id: string, date: ISODate): Promise<SavingsGoal>;
  reopenSavingsGoal(id: string): Promise<SavingsGoal>;
  purchaseWithSavings(id: string, input: SavingsPurchaseInput): Promise<SavingsGoal>;
  createSavingsSchedule(data: Omit<SavingsSchedule, 'id'>): Promise<SavingsSchedule>;
  updateSavingsSchedule(id: string, patch: Partial<SavingsSchedule>): Promise<SavingsSchedule>;
  deleteSavingsSchedule(id: string): Promise<void>;
  upsertSavingsOverride(override: SavingsScheduleOverride): Promise<SavingsScheduleOverride>;
  deleteSavingsOverride(scheduleId: string, originalDate: ISODate): Promise<void>;
  createSavingsEntry(data: Omit<SavingsEntry, 'id'>): Promise<SavingsEntry>;
  updateSavingsEntry(id: string, patch: Partial<SavingsEntry>): Promise<SavingsEntry>;
  deleteSavingsEntry(id: string): Promise<void>;

  getProjections(): Promise<ProjectionResult[]>;
  getProjection(id: string): Promise<Projection>;
  runProjection(id: string): Promise<ProjectionResult>;
  createProjection(data: Omit<Projection, 'id'>): Promise<Projection>;
  updateProjection(id: string, patch: Partial<Projection>): Promise<Projection>;
  deleteProjection(id: string): Promise<void>;
  duplicateProjection(id: string, newName?: string): Promise<Projection>;
  compareProjections(ids: string[]): Promise<ProjectionComparison>;

  checkAffordability(params: AffordabilityParams): Promise<AffordabilityResult>;

  createProjectionItem(data: Omit<ProjectionItem, 'id'>): Promise<ProjectionItem>;
  updateProjectionItem(id: string, patch: Partial<ProjectionItem>): Promise<ProjectionItem>;
  deleteProjectionItem(id: string): Promise<void>;

  upsertOverride(override: OccurrenceOverride): Promise<OccurrenceOverride>;
  deleteOverride(itemId: string, originalDate: ISODate): Promise<void>;

  toggleExclusion(exclusion: LinkedExclusion): Promise<boolean>;

  createAdvance(data: Omit<InstallmentAdvance, 'id'>): Promise<InstallmentAdvance>;
  updateAdvance(id: string, patch: Partial<InstallmentAdvance>): Promise<InstallmentAdvance>;
  deleteAdvance(id: string): Promise<void>;

  createCheckpoint(data: Omit<BalanceCheckpoint, 'id'>): Promise<BalanceCheckpoint>;
  deleteCheckpoint(id: string): Promise<void>;

  exportBackup(): Promise<string>;
  importBackup(jsonString: string): Promise<AppState>;
  exportExpensesCsv(): Promise<string>;
  exportProjectionCsv(projectionId: string): Promise<string>;
  resetDemoData(): Promise<AppState>;
  /** Erase everything, keeping display preferences. */
  clearAllData(): Promise<AppState>;

  /** Stores an uploaded icon picture (a small PNG/WebP/JPEG data URL); use it as `img:<id>`. */
  uploadIconImage(dataUrl: string): Promise<{ id: string }>;
  /** Where an uploaded icon picture loads from, or null if there is no such picture. */
  iconImageUrl(id: string): string | null;

  /** True when backed by the real server (SQLite); false for the in-browser demo. */
  readonly isPersistent: boolean;
  listBackups(): Promise<BackupInfo[]>;
  createBackup(): Promise<BackupInfo>;
  restoreBackup(fileName: string): Promise<void>;
  backupDownloadUrl(fileName: string): string | null;
  getSystemInfo(): Promise<SystemInfo | null>;
}
