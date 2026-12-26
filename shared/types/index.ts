import type { IconImage } from '../icons';

export type { IconImage } from '../icons';
export type Money = number; // integer minor units (cents)
export type ISODate = string; // 'YYYY-MM-DD'
export type WeekendRule = 'none' | 'previous_business_day' | 'next_business_day';

export interface RecurrenceRule {
  /**
   * 'biweekly' is legacy: it is no longer offered in the UI and is read as weekly with
   * interval × 2 (see normalizeRecurrence). 'custom' uses the hand-picked `dates` list.
   */
  freq: 'once' | 'daily' | 'weekly' | 'biweekly' | 'semi_monthly' | 'monthly' | 'yearly' | 'custom';
  interval: number; // every N
  startDate: ISODate;
  endDate?: ISODate | null;
  count?: number | null;
  byMonthDays?: number[]; // e.g., [15, 30]; -1 = last day of month
  byWeekday?: number[]; // 0=Sun..6=Sat
  /** Only for freq 'custom': the exact dates, sorted ascending. startDate mirrors the first. */
  dates?: ISODate[];
  weekendRule: WeekendRule;
}

export interface Settings {
  currencyCode: string;
  locale: string;
  dateFormat: string;
  theme: 'light' | 'dark';
  cutoffDays: number[]; // default [15, 30]
  defaultWeekendRule: WeekendRule; // default 'none'
  upcomingHorizonMonths: number; // default 12
  /** Allow other devices on the same network (e.g. your phone) to open the app. Requires restart. */
  lanAccess: boolean;
  /** False until the first-run welcome screen has been completed. */
  setupComplete: boolean;
  /**
   * The projection the Dashboard follows. null (or a projection that no longer exists) means
   * the first projection that isn't a scenario.
   */
  mainProjectionId: string | null;
}

export interface Expense {
  id: string;
  name: string;
  description?: string;
  /** See shared/icons.ts: a line icon, initials, an uploaded picture or an emoji. */
  icon: string;
  color: string;
  archived: boolean;
  notes?: string;
  /** Optional: counts what is paid on this expense as a cost of an income source. */
  incomeSourceId?: string | null;
}

export type PartKind = 'one_time' | 'recurring';
export type PaymentMode = 'full' | 'installment' | 'flexible' | null;

export interface Part {
  id: string;
  expenseId: string;
  name: string;
  notes?: string;
  kind: PartKind;
  isPlanned: boolean;
  price: Money; // cash price, or amount per occurrence if recurring
  paymentMode: PaymentMode;
  recurrence?: RecurrenceRule;
}

/**
 * "Already paid" when adding or editing a part or plan: logs the payments with it.
 * A one-time part is paid on `date`; a recurring fee's or plan's dues are paid up to and including it.
 */
export interface AlreadyPaid {
  date: ISODate;
  /** Flexible balances only: how much was paid (default: everything still owed). */
  amount?: Money | null;
}

/** A part or plan create/edit request that can log "Already paid" payments with it. */
export type WithAlreadyPaid<T> = T & { alreadyPaid?: AlreadyPaid | null };

export type InterestMode = 'none' | 'fixed_amount' | 'add_on_rate' | 'from_installment_amount';
export type PlanFrequency = 'monthly' | 'semi_monthly' | 'biweekly' | 'weekly';

export interface PlanCharge {
  id: string;
  date: ISODate;
  amount: Money;
  reason: string;
}

export interface InstallmentPlan {
  id: string;
  expenseId: string;
  name: string;
  partAllocations: { partId: string; amount: Money }[];
  principal: Money;
  downPayment: Money;
  downPaymentDate?: ISODate;
  interestMode: InterestMode;
  interestValue: number; // cents for fixed_amount; monthly % for add_on_rate
  installmentAmount?: Money; // entered when mode = from_installment_amount
  fees: Money;
  feesSpread: 'first_due' | 'all_dues';
  termCount: number;
  frequency: PlanFrequency;
  firstDueDate: ISODate;
  weekendRule: WeekendRule;
  notes?: string;
  charges: PlanCharge[];
}

export type DueStatus = 'upcoming' | 'due_today' | 'overdue' | 'partial' | 'paid';

export interface PlanDue {
  planId: string;
  seq: number;
  dueDate: ISODate;
  amount: Money;
  kind: 'down_payment' | 'installment';
  paid: Money;
  status: DueStatus;
  /** When it was paid in full (the payment that completed it). Absent until then. */
  paidOn?: ISODate;
}

export type PaymentTargetType = 'part' | 'plan_due' | 'plan_charge' | 'recurring_occurrence';

export interface Payment {
  id: string;
  date: ISODate;
  amount: Money;
  note?: string;
  targetType: PaymentTargetType;
  targetId: string;
  occurrenceDate?: ISODate;
  /** Paid with money from this savings goal (not from your spendable cash). */
  savingsGoalId?: string | null;
}

export interface Projection {
  id: string;
  name: string;
  startDate: ISODate;
  endDate: ISODate;
  parentProjectionId?: string | null;
  includeExpenseDues: boolean;
  /** Include scheduled income, costs and logged entries from the Income page. */
  includeIncome: boolean;
  /** Include money moved into and out of savings goals from the Savings page. */
  includeSavings: boolean;
  /** Where the starting money comes from. Their amounts add up to the starting balance. */
  startSources: StartSource[];
  startNote?: string;
  endNote?: string;
  /**
   * A rolling projection always runs to `rollingMonths` months after today: its stored endDate is
   * ignored (see effectiveProjection). Added in export version 9; older projections are fixed.
   */
  rolling?: boolean;
  rollingMonths?: number | null;
}

/**
 * Where a projection stands against today:
 *  - rolling: always reaches ahead, never ends
 *  - ended: its end date has passed
 *  - ending_soon: it ends within the next 14 days
 *  - ok: it runs well past today
 */
export type ProjectionEndState = 'rolling' | 'ended' | 'ending_soon' | 'ok';

export interface StartSource {
  label: string;
  amount: Money;
}

export type ProjectionItemType = 'add' | 'minus';

export interface ProjectionItem {
  id: string;
  projectionId: string;
  type: ProjectionItemType;
  name: string;
  amount: Money;
  note?: string;
  recurrence: RecurrenceRule;
}

export interface OccurrenceOverride {
  itemId: string;
  originalDate: ISODate;
  skipped?: boolean;
  movedToDate?: ISODate;
  plannedAmount?: Money;
  note?: string;
}

/** One planned early payment: `count` installments paid on `date`. */
export interface AdvancePaymentDate {
  date: ISODate;
  count: number;
}

/**
 * Which installments an advance payment covers:
 *  - 'last': the plan's last unpaid ones, so regular payments keep their dates and the plan ends sooner;
 *  - 'next': the earliest unpaid ones due after the payment date, so those dues just move earlier.
 */
export type AdvancePays = 'last' | 'next';

/** Paying installments of an Expenses plan in advance, inside one projection only. */
export interface InstallmentAdvance {
  id: string;
  projectionId: string;
  planId: string;
  dates: AdvancePaymentDate[];
  /** Defaults to 'last' (advances saved before 2.12.0). */
  pays?: AdvancePays;
  note?: string;
}

export type LinkedSourceType =
  | 'plan_due'
  | 'plan_charge'
  | 'recurring_part'
  | 'income_schedule'
  | 'income_entry'
  | 'savings_schedule'
  | 'savings_entry';

export interface LinkedExclusion {
  projectionId: string;
  sourceType: LinkedSourceType;
  sourceId: string;
  occurrenceDate: ISODate;
}

/** One place the money in a checkpoint was kept (cash, a bank, an e-wallet). */
export interface CheckpointSource {
  name?: string;
  amount: Money;
}

export interface BalanceCheckpoint {
  id: string;
  projectionId: string;
  date: ISODate;
  actualBalance: Money;
  note?: string;
  /**
   * The amounts that add up to actualBalance, when it was entered from more than one place.
   * Added in export version 10; older checkpoints have none.
   */
  sources?: CheckpointSource[];
}

// ---- Income ---------------------------------------------------------------

export type IncomeSourceKind = 'job' | 'business' | 'investment' | 'other';

/** Where money comes from: a job, a business or venture, an investment, or anything else. */
export interface IncomeSource {
  id: string;
  name: string;
  kind: IncomeSourceKind;
  description?: string;
  /** See shared/icons.ts: a line icon, initials, an uploaded picture or an emoji. */
  icon: string;
  color: string;
  archived: boolean;
  notes?: string;
}

/**
 * Money moving because of a source:
 *  - income: money you earn (pay, sales, dividends, interest paid out)
 *  - cost: money you spend on it (setup/capital, running costs, tax)
 *  - contribution: money you put into an investment (it still belongs to you)
 *  - withdrawal: money you take back out of an investment
 */
export type IncomeFlowType = 'income' | 'cost' | 'contribution' | 'withdrawal';
export type IncomeCostCategory = 'setup' | 'operating' | 'tax' | 'other';

/** Money that comes in or goes out on a schedule. Past dates count automatically. */
export interface IncomeSchedule {
  id: string;
  sourceId: string;
  name: string;
  type: Exclude<IncomeFlowType, 'withdrawal'>;
  amount: Money;
  /** Costs only. */
  category?: IncomeCostCategory;
  recurrence: RecurrenceRule;
  note?: string;
}

/** A change to one date of a schedule: a different amount, a different day, or missed. */
export interface IncomeScheduleOverride {
  scheduleId: string;
  originalDate: ISODate;
  skipped?: boolean;
  movedToDate?: ISODate;
  amount?: Money;
  note?: string;
}

/** A one-off amount logged on a source. */
export interface IncomeEntry {
  id: string;
  sourceId: string;
  type: IncomeFlowType;
  date: ISODate;
  amount: Money;
  name: string;
  /** Costs only. */
  category?: IncomeCostCategory;
  note?: string;
}

/** What an investment was worth on a date (from your bank, broker or app). */
export interface IncomeValuation {
  id: string;
  sourceId: string;
  date: ISODate;
  value: Money;
  note?: string;
}

/** One dated amount on an income source, from a schedule, a logged entry or a linked expense. */
export interface IncomeFlow {
  key: string;
  origin: 'schedule' | 'entry' | 'expense';
  type: IncomeFlowType;
  date: ISODate;
  amount: Money;
  name: string;
  category?: IncomeCostCategory;
  note?: string;
  /** True when dated after today (an expected amount, not yet happened). */
  upcoming: boolean;
  /** Schedule dates marked as missed: shown, but counted as zero. */
  skipped?: boolean;
  /** Schedule dates changed by hand (amount, day or missed). */
  edited?: boolean;
  scheduleId?: string;
  originalDate?: ISODate;
  /** The day the schedule itself puts this date on (before a change for that date). */
  scheduledDate?: ISODate;
  /** Note written for this date only (not the schedule's own note). */
  dateNote?: string;
  /** Planned amount of a schedule date (before a change for that date). */
  plannedAmount?: Money;
  entryId?: string;
  expenseId?: string;
}

export interface IncomeSeriesPoint {
  date: ISODate;
  /** Cumulative income (and withdrawals, for investments) up to this date. */
  income: Money;
  costs: Money;
  net: Money;
  /** Investments: money put in minus money taken out, cumulative. */
  invested?: Money;
  /** Investments: estimated value (last value update, plus contributions since). */
  value?: Money | null;
  /** Dated after today: an estimate from schedules. */
  projected: boolean;
}

export type IncomeStanding = 'profit' | 'recovering' | 'no_activity';

export interface IncomeSourceSummary {
  source: IncomeSource;
  earnedSoFar: Money;
  costsSoFar: Money;
  /** earnedSoFar − costsSoFar (investments: the gain, see below). */
  netSoFar: Money;
  /** Costs by category so far, linked expenses under 'expenses'. */
  costBreakdown: Record<IncomeCostCategory | 'expenses', Money>;
  standing: IncomeStanding;
  /** First date the running total turned (and stayed) positive after being negative. */
  breakEvenDate: ISODate | null;
  /** Not yet in profit: estimated date it will be, from schedules (within the horizon). */
  projectedBreakEvenDate: ISODate | null;
  /** Investments */
  contributedSoFar: Money;
  withdrawnSoFar: Money;
  currentValue: Money | null;
  lastValuation: IncomeValuation | null;
  /** currentValue + withdrawn + earned − contributed − costs */
  gain: Money | null;
  /** gain / contributed, e.g. 0.12 for +12% */
  returnRate: number | null;
  nextIncomeDate: ISODate | null;
  nextIncomeAmount: Money;
  /** Expected income in the next 30 days. */
  expectedNext30Days: Money;
  /** Expected income and costs from today to the end of the horizon. */
  upcomingIncome: Money;
  upcomingCosts: Money;
  /** Still owed on linked expenses (already counted in projections through Expenses). */
  linkedExpensesRemaining: Money;
  linkedExpenseCount: number;
  scheduleCount: number;
  series: IncomeSeriesPoint[];
}

export interface IncomeSourceDetailPayload {
  source: IncomeSource;
  schedules: IncomeSchedule[];
  overrides: IncomeScheduleOverride[];
  entries: IncomeEntry[];
  valuations: IncomeValuation[];
  linkedExpenses: { id: string; name: string; icon: string; color: string; paidSoFar: Money; remaining: Money }[];
  /** Past and upcoming flows, oldest first. */
  flows: IncomeFlow[];
  summary: IncomeSourceSummary;
}

// ---- Savings --------------------------------------------------------------

/**
 * A savings goal:
 *  - target: saving up to an amount (a custom amount, or the price of planned parts of an expense)
 *  - open: ongoing savings with no end amount (e.g. an emergency fund)
 */
export type SavingsGoalKind = 'target' | 'open';
/** Where a target goal's amount comes from. */
export type SavingsTargetSource = 'custom' | 'parts';
/**
 * How a goal ended:
 *  - reached: the full target was saved
 *  - bought_early: bought before the target was saved
 *  - financed: bought on an installment plan before the target was saved
 *  - closed: stopped without reaching it (or an ongoing goal that was closed)
 */
export type SavingsGoalOutcome = 'reached' | 'bought_early' | 'financed' | 'closed';

export interface SavingsGoal {
  id: string;
  name: string;
  kind: SavingsGoalKind;
  /** See shared/icons.ts: a line icon, initials, an uploaded picture or an emoji. */
  icon: string;
  color: string;
  targetSource: SavingsTargetSource;
  /** Custom target; for a finished goal, the target it had when it finished. */
  targetAmount: Money;
  targetDate?: ISODate | null;
  /** Optional: the expense this goal saves for, and which of its planned parts. */
  expenseId?: string | null;
  partIds: string[];
  completedAt?: ISODate | null;
  outcome?: SavingsGoalOutcome | null;
  notes?: string;
}

/** Money moved into a goal automatically on set dates. Past dates count automatically. */
export interface SavingsSchedule {
  id: string;
  goalId: string;
  name: string;
  amount: Money;
  recurrence: RecurrenceRule;
  note?: string;
}

/** A change to one date of a savings schedule. */
export interface SavingsScheduleOverride {
  scheduleId: string;
  originalDate: ISODate;
  skipped?: boolean;
  movedToDate?: ISODate;
  amount?: Money;
  note?: string;
}

/**
 *  - deposit: money put into savings (leaves your spendable balance)
 *  - withdrawal: money taken back to your spendable balance
 *  - spend: paid for something straight from savings (spendable balance unchanged)
 */
export type SavingsEntryType = 'deposit' | 'withdrawal' | 'spend';

export interface SavingsEntry {
  id: string;
  goalId: string;
  type: SavingsEntryType;
  date: ISODate;
  amount: Money;
  name: string;
  note?: string;
}

/** One dated amount of a goal, from a schedule, a logged entry or an expense payment. */
export interface SavingsFlow {
  key: string;
  origin: 'schedule' | 'entry' | 'payment';
  type: SavingsEntryType;
  date: ISODate;
  amount: Money;
  name: string;
  note?: string;
  upcoming: boolean;
  skipped?: boolean;
  edited?: boolean;
  /** Scheduled amount was cut short because the target was reached. */
  capped?: boolean;
  scheduleId?: string;
  originalDate?: ISODate;
  /** The day the schedule itself puts this date on (before a change for that date). */
  scheduledDate?: ISODate;
  /** Note written for this date only (not the schedule's own note). */
  dateNote?: string;
  plannedAmount?: Money;
  entryId?: string;
  paymentId?: string;
  expenseId?: string;
  /** Saved balance right after this flow. */
  balanceAfter: Money;
}

export type SavingsGoalStatus = 'active' | 'reached' | 'completed';

export interface SavingsMilestone {
  percent: 25 | 50 | 75 | 100;
  amount: Money;
  /** When it was (or is expected to be) reached. */
  date: ISODate | null;
  projected: boolean;
}

export interface SavingsSeriesPoint {
  date: ISODate;
  saved: Money;
  projected: boolean;
}

export interface SavingsGoalSummary {
  goal: SavingsGoal;
  status: SavingsGoalStatus;
  /** null for ongoing goals. */
  target: Money | null;
  /** Saved as of today; for a finished goal, what it held when it finished (before paying). */
  saved: Money;
  /** What the goal holds today (for a finished goal: what's left over). */
  balance: Money;
  /** saved / target (null for ongoing goals). */
  progress: number | null;
  remaining: Money | null;
  depositedSoFar: Money;
  withdrawnSoFar: Money;
  spentSoFar: Money;
  /** Net change this calendar month. */
  thisMonth: Money;
  /** Average net saved per month over the last 12 months (or since the first deposit). */
  averagePerMonth: Money;
  /** Scheduled deposits per month over the next 12 months. */
  scheduledPerMonth: Money;
  /** First date the target was reached (on or before today). */
  reachedDate: ISODate | null;
  /** Not reached yet: when the schedules get there (within 10 years). */
  projectedReachDate: ISODate | null;
  targetDateStatus: 'on_track' | 'behind' | 'missed' | null;
  /** To reach the target by the target date from today: per month. */
  neededPerMonth: Money | null;
  nextDepositDate: ISODate | null;
  nextDepositAmount: Money;
  milestones: SavingsMilestone[];
  expense: { id: string; name: string; icon: string; color: string } | null;
  linkedParts: { id: string; name: string; price: Money; isPlanned: boolean }[];
  scheduleCount: number;
  series: SavingsSeriesPoint[];
}

export interface SavingsGoalDetailPayload {
  goal: SavingsGoal;
  schedules: SavingsSchedule[];
  overrides: SavingsScheduleOverride[];
  entries: SavingsEntry[];
  /** Past and upcoming flows, oldest first. */
  flows: SavingsFlow[];
  summary: SavingsGoalSummary;
}

/** "Mark as bought": pay for a goal's parts with its savings. */
export interface SavingsPurchaseInput {
  /** Buys all of the goal's parts that are still planned. */
  date: ISODate;
  mode: 'full' | 'plan';
  /** mode 'plan': the installment plan to create; its down payment is paid from savings. */
  plan?: Omit<InstallmentPlan, 'id' | 'charges' | 'expenseId'>;
}

// Computed domain result types

export interface RecurrenceOccurrence {
  originalDate: ISODate;
  effectiveDate: ISODate;
}

export interface PlanScheduleResult {
  plan: InstallmentPlan;
  dues: PlanDue[];
  remainingPrincipal: Money;
  totalInterest: Money;
  totalFees: Money;
  totalCharges: Money;
  totalPayable: Money;
  totalPaid: Money;
  totalRemaining: Money;
  regularInstallmentAmount: Money;
  paidCount: number;
  overdueCount: number;
  nextDue: PlanDue | null;
  partFinancingShares: Record<string, Money>;
}

export type ExpenseStatus = 'planned' | 'active' | 'fully_paid';

export interface PartSummary {
  part: Part;
  paid: Money;
  remaining: Money;
  plannedAmount: Money;
  shareOfInterest: Money;
  totalCost: Money;
  nextDueDate: ISODate | null;
  /**
   * Recurring parts: the next due's scheduled date (before any weekend shift). Payments are logged
   * against it, so they still match if the weekend rule changes later.
   */
  nextDueOccurrenceDate?: ISODate | null;
  nextDueAmount: Money;
  overdueCount: number;
  upcomingOccurrencesCount: number;
}

export interface ExpenseCumulativePoint {
  date: ISODate;
  paidCumulative: Money | null;
  projectedCumulative: Money | null;
  label: string;
}

export interface ExpenseSummary {
  expense: Expense;
  status: ExpenseStatus;
  paidSoFar: Money;
  remainingCommitted: Money;
  plannedEstimated: Money;
  trueTotal: Money;
  costOfFinancing: Money;
  /** Part of costOfFinancing not yet paid (included in remainingCommitted). */
  financingRemaining: Money;
  nextDueDate: ISODate | null;
  nextDueAmount: Money;
  nextDueLabel: string | null;
  overdueCount: number;
  partSummaries: PartSummary[];
  planSchedules: PlanScheduleResult[];
  cumulativeSeries: ExpenseCumulativePoint[];
}

export interface ExpenseDetailPayload {
  expense: Expense;
  parts: Part[];
  plans: InstallmentPlan[];
  payments: Payment[];
  summary: ExpenseSummary;
  /** Savings goals saving for this expense. */
  savingsGoals: SavingsGoalSummary[];
}

export type ProjectionRowSource =
  | 'item'
  | 'linked_plan_due'
  | 'linked_plan_charge'
  | 'linked_recurring_part'
  | 'linked_plan_advance'
  | 'linked_income'
  | 'linked_savings'
  | 'checkpoint';

export interface ProjectionRow {
  rowKey: string;
  source: ProjectionRowSource;
  itemId?: string;
  originalDate: ISODate;
  /** Series rows: the day the series itself puts this date on (before a change for that date). */
  scheduledDate?: ISODate;
  effectiveDate: ISODate;
  type: ProjectionItemType | 'adjustment';
  name: string;
  plannedAmount: Money;
  effectiveAmount: Money;
  skipped: boolean;
  excluded: boolean;
  /** Own items only: this date was changed by hand (moved, amount changed or skipped). */
  edited?: boolean;
  /** Linked dues only: fully paid on the Expenses page. */
  paid?: boolean;
  isLinkedFromExpense: boolean;
  linkedExpenseId?: string;
  linkedExpenseName?: string;
  linkedSourceType?: LinkedSourceType;
  /** Rows from the Income page: which income source they belong to. */
  linkedIncomeSourceId?: string;
  linkedIncomeSourceName?: string;
  /** Rows from the Savings page: which goal they belong to. */
  linkedSavingsGoalId?: string;
  linkedSavingsGoalName?: string;
  linkedSourceId?: string;
  checkpointId?: string;
  /** Advance payment rows only: which advance and which of its dates this row is. */
  advanceId?: string;
  advanceDate?: ISODate;
  /** Advance payment rows only: the installments this payment covers. */
  advanceDues?: { seq: number; dueDate: ISODate; amount: Money }[];
  note?: string;
  runningTotal: Money;
  isPayday?: boolean;
}

export interface CutoffPeriodGroup {
  id: string;
  label: string;
  startDate: ISODate;
  endDate: ISODate;
  paydayDate: ISODate;
  startBalance: Money;
  endBalance: Money;
  totalIn: Money;
  totalOut: Money;
  rows: ProjectionRow[];
}

export interface ProjectionTimelinePoint {
  date: ISODate;
  total: Money;
  cutoffBandIndex: number;
  hasPayday?: boolean;
  hasBigMinus?: boolean;
  bigMinusLabel?: string;
}

export interface ProjectionSummary {
  startTotal: Money;
  endBalance: Money;
  lowestBalance: Money;
  lowestBalanceDate: ISODate;
  totalIn: Money;
  totalOut: Money;
}

export interface ProjectionResult {
  projection: Projection;
  items: ProjectionItem[];
  overrides: OccurrenceOverride[];
  exclusions: LinkedExclusion[];
  checkpoints: BalanceCheckpoint[];
  advances: InstallmentAdvance[];
  rows: ProjectionRow[];
  cutoffGroups: CutoffPeriodGroup[];
  timeline: ProjectionTimelinePoint[];
  summary: ProjectionSummary;
}

/** One planned purchase to test in "Can I afford it?". */
export interface AffordabilityPurchase {
  label: string;
  date: ISODate;
  amount: Money;
  /** The planned part being bought, so a savings goal linked to it can pay for it. */
  partId?: string | null;
}

export interface AffordabilityParams {
  projectionId: string;
  purchases: AffordabilityPurchase[];
  /** Let savings goals linked to the parts pay what they can (default true). */
  useSavings?: boolean;
}

export interface AffordabilityPurchaseResult extends AffordabilityPurchase {
  /** Paid from a savings goal (what it will hold on that date). */
  fromSavings: Money;
  /** The rest, paid from your spendable balance. */
  fromCash: Money;
  goalId?: string;
  goalName?: string;
}

export interface AffordabilityResult {
  /** First purchase date. */
  date: ISODate;
  /** Total of all purchases. */
  amount: Money;
  purchases: AffordabilityPurchaseResult[];
  /** Savings paid for linked parts (needs "use savings" and a projection that counts savings). */
  savingsCounted: boolean;
  totalFromSavings: Money;
  totalFromCash: Money;
  /** Balance at the end of the first purchase date, without and with the purchases. */
  balanceBeforeOnDate: Money;
  balanceAfterOnDate: Money;
  lowestBalanceAfter: Money;
  lowestBalanceAfterDate: ISODate;
  endBalance: Money;
  baselineEndBalance: Money;
  baselineLowestBalance: Money;
  goesNegative: boolean;
  firstNegativeDate: ISODate | null;
  verdict: 'comfortable' | 'tight' | 'negative';
  /** Daily balance of the projection as it is and with the purchases. */
  timeline: { date: ISODate; baseline: Money; withPurchases: Money }[];
}

export interface UpcomingDueItem {
  id: string;
  dueDate: ISODate;
  amount: Money;
  paid: Money;
  remaining: Money;
  status: DueStatus;
  title: string;
  subtitle: string;
  expenseId: string;
  expenseName: string;
  expenseIcon: string;
  expenseColor: string;
  targetType: PaymentTargetType;
  targetId: string;
  occurrenceDate?: ISODate;
  /** When it was paid in full (the payment that completed it). Absent until then. */
  paidOn?: ISODate;
}

export interface DashboardData {
  today: ISODate;
  totalBalance: Money;
  daysUntilNextPayday: number | null;
  nextPaydayDate: ISODate | null;
  moneyLeftThisCutoff: Money;
  currentCutoffLabel: string;
  activeProjection: ProjectionResult | null;
  totalOverdueAmount: Money;
  overdueCount: number;
  upcomingDues30Days: UpcomingDueItem[];
  overdueDues: UpcomingDueItem[];
  expenseSummaries: ExpenseSummary[];
  recentPayments: (Payment & {
    expenseId?: string;
    expenseName?: string;
    expenseIcon?: string;
    expenseColor?: string;
    targetLabel: string;
  })[];
  paydayDatesInRange: ISODate[];
  /** True when the main projection was chosen in Projections (not picked automatically). */
  mainProjectionPinned: boolean;
  /** How the main projection stands against today (null without one). */
  mainProjectionEndState: ProjectionEndState | null;
  /** Totals from the Income page (null when there are no active income sources). */
  income: DashboardIncome | null;
  /** Totals from the Savings page (null when there are no running savings goals). */
  savings: DashboardSavings | null;
  /** Income and savings dates around today, for the calendar. */
  calendarMarks: { date: ISODate; kind: 'income' | 'savings' }[];
}

export interface DashboardIncome {
  sourceCount: number;
  expectedNext30Days: Money;
  nextIncomeDate: ISODate | null;
  nextIncomeAmount: Money;
  nextIncomeName: string | null;
  nextIncomeSourceId: string | null;
  /** Earned from the 1st of this month to today. */
  earnedThisMonth: Money;
}

export interface DashboardSavings {
  goalCount: number;
  /** What running goals hold today. */
  totalSaved: Money;
  /** Net change this calendar month. */
  thisMonth: Money;
  /** The running target goal closest to its target (not yet reached). */
  closest: {
    id: string;
    name: string;
    icon: string;
    color: string;
    progress: number;
    saved: Money;
    target: Money;
  } | null;
}

export interface ProjectionComparison {
  projections: ProjectionResult[];
  baselineId: string;
  mergedTimeline: {
    date: ISODate;
    values: Record<string, Money>;
  }[];
  metrics: {
    projectionId: string;
    name: string;
    endBalance: Money;
    endBalanceDiff: Money;
    lowestBalance: Money;
    lowestBalanceDate: ISODate;
    totalIn: Money;
    totalOut: Money;
  }[];
}

export interface AppState {
  version: number;
  settings: Settings;
  expenses: Expense[];
  parts: Part[];
  plans: InstallmentPlan[];
  payments: Payment[];
  projections: Projection[];
  projectionItems: ProjectionItem[];
  overrides: OccurrenceOverride[];
  exclusions: LinkedExclusion[];
  checkpoints: BalanceCheckpoint[];
  /** Added in export version 4; older backups import with none. */
  advances: InstallmentAdvance[];
  /** Added in export version 5 (Income page); older backups import with none. */
  incomeSources: IncomeSource[];
  incomeSchedules: IncomeSchedule[];
  incomeOverrides: IncomeScheduleOverride[];
  incomeEntries: IncomeEntry[];
  incomeValuations: IncomeValuation[];
  /** Added in export version 6 (Savings page); older backups import with none. */
  savingsGoals: SavingsGoal[];
  savingsSchedules: SavingsSchedule[];
  savingsOverrides: SavingsScheduleOverride[];
  savingsEntries: SavingsEntry[];
  /**
   * Added in export version 7: uploaded icon pictures. Only backups carry them; the live
   * state leaves them out (the server serves each picture by its id).
   */
  iconImages?: IconImage[];
}

// Server / system types

export interface BackupInfo {
  fileName: string;
  kind: 'auto' | 'manual' | 'pre-restore';
  createdAt: string; // ISO datetime
  sizeBytes: number;
}

export interface SystemInfo {
  version: string;
  schemaVersion: number;
  dataDir: string;
  databaseFile: string;
  port: number;
  lanAccess: boolean;
  /** lanAccess setting at the time the server started (changes need a restart). */
  lanAccessActive: boolean;
  lanUrls: string[];
  localUrl: string;
}

// ---- Calendar -------------------------------------------------------------

export type CalendarEventKind = 'due' | 'payday' | 'income' | 'cost' | 'savings' | 'projection';

/** One dated thing on the Calendar page. */
export interface CalendarEvent {
  key: string;
  date: ISODate;
  kind: CalendarEventKind;
  title: string;
  subtitle?: string;
  amount: Money;
  /** in: money comes to you; out: money leaves; none: neither (e.g. paid from savings). */
  direction: 'in' | 'out' | 'none';
  /** Dues: their status; other kinds: 'skipped' for a missed or skipped date. */
  status?: DueStatus | 'skipped';
  /** Dues paid in full: the day the last of it was paid, to tell late or early payments apart. */
  paidOn?: ISODate;
  icon?: string;
  color?: string;
  /** Where tapping it goes (a route such as /expenses/exp_1). */
  link?: string;
  /** Dues that still have something to pay: what "Log payment" needs. */
  due?: UpcomingDueItem;
}

export interface CalendarData {
  from: ISODate;
  to: ISODate;
  today: ISODate;
  /** Name of the projection whose own items are included (null without one). */
  projectionName: string | null;
  projectionId: string | null;
  events: CalendarEvent[];
}

// ---- Monthly review -------------------------------------------------------

export interface ReviewTotals {
  /** Income earned. */
  earned: Money;
  /** Paid in cash: expense payments and income-source costs. */
  spent: Money;
  /** Put into savings and investments, minus what was taken back out. */
  setAside: Money;
  /** earned − spent − setAside */
  leftOver: Money;
  /** Paid straight from savings (not from cash): shown, not counted in spent. */
  paidFromSavings: Money;
}

export interface ReviewMonth extends ReviewTotals {
  period: string; // 'YYYY-MM'
  label: string;
  /** Month not over yet (or still to come). */
  partial: boolean;
  future: boolean;
}

/** Something that happened on a day, for the month chart's tooltip. */
export interface ReviewDayItem {
  name: string;
  /** paidFromSavings: paid straight from savings, not counted as spent cash. */
  bucket: 'earned' | 'spent' | 'setAside' | 'paidFromSavings';
  /** Signed for setAside (money taken back out is negative); positive otherwise. */
  amount: Money;
}

export interface ReviewDay {
  date: ISODate;
  /** Day of the month, 1–31. */
  day: number;
  /** Running totals from the 1st through this day; null for days after today. */
  earned: Money | null;
  spent: Money | null;
  setAside: Money | null;
  /** The month before's running totals through the same day (its last day when it's shorter, and on this month's last day). */
  prevEarned: Money;
  prevSpent: Money;
  prevSetAside: Money;
  /** What happened that day, largest first. */
  items: ReviewDayItem[];
}

export interface ReviewData {
  /** 'YYYY-MM' (a month) or 'YYYY' (a year). */
  period: string;
  kind: 'month' | 'year';
  label: string;
  from: ISODate;
  to: ISODate;
  today: ISODate;
  /** The period includes today, so it only counts up to today. */
  partial: boolean;
  /** The period starts after today: nothing has happened yet. */
  future: boolean;
  totals: ReviewTotals;
  previous: ReviewTotals & { period: string; label: string };
  expenses: { id: string; name: string; icon: string; color: string; cash: Money; fromSavings: Money; count: number }[];
  income: { id: string; name: string; icon: string; color: string; kind: IncomeSourceKind; earned: Money; costs: Money; setAside: Money }[];
  savings: { id: string; name: string; icon: string; color: string; deposited: Money; withdrawn: Money; spent: Money }[];
  /** Year view: one entry per month. */
  months: ReviewMonth[];
  /** Month view: one entry per day of the month, with running totals. */
  days: ReviewDay[];
  /** Earliest dated activity anywhere (null with no data), to limit going back. */
  firstActivityDate: ISODate | null;
}

// ---- Search ---------------------------------------------------------------

export type SearchEntryKind =
  | 'expense'
  | 'part'
  | 'plan'
  | 'income'
  | 'income_schedule'
  | 'goal'
  | 'savings_schedule'
  | 'projection'
  | 'projection_item';

export interface SearchEntry {
  key: string;
  kind: SearchEntryKind;
  title: string;
  subtitle: string;
  /** Route to open, e.g. /expenses/exp_1. */
  to: string;
  icon?: string;
  color?: string;
  archived?: boolean;
}

// ---- Undo -----------------------------------------------------------------

/** Returned by a delete that can be undone for a few minutes. */
export interface UndoHandle {
  token: string;
}
