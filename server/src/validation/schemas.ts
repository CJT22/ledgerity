/**
 * Request-body validation (zod). Optional fields accept `null` (the HTTP client sends null
 * for "cleared" fields); the models store null and read it back as "absent".
 */
import { z } from 'zod';
import { DEFAULT_SETTINGS } from '../../../shared/defaults';
import { CHECKPOINT_MAX_SOURCES, CHECKPOINT_SOURCE_NAME_MAX } from '../../../shared/domain/projection';
import { ICON_IMAGE_ID_RE, isValidIcon, parseIconImageDataUrl } from '../../../shared/icons';

/** A real calendar date: JS would silently turn 2026-02-31 into March 3, so check it round-trips. */
const isRealDate = (s: string): boolean => {
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected a date like 2026-11-24')
  .refine(isRealDate, 'Invalid date');
/** A locale the runtime can format numbers and dates with (a bad one would break every page). */
const isValidLocale = (s: string): boolean => {
  try {
    new Intl.NumberFormat(s);
    return true;
  } catch {
    return false;
  }
};
const money = z.number().int('Amounts must be whole centavos');
const nonNegMoney = money.nonnegative();
const id = z.string().min(1).max(200);
const text = (max = 500) => z.string().max(max);
const optText = (max = 2000) => z.string().max(max).nullish();
/** A line icon (i:name), initials (t:AB), an uploaded picture (img:id) or an emoji. See shared/icons.ts. */
const icon = z.string().min(1).max(64).refine(isValidIcon, 'Choose a valid icon');
const iconImageDataUrl = z
  .string()
  .refine((s) => parseIconImageDataUrl(s) !== null, 'Use a PNG, WebP or JPEG picture under 200 KB');
const weekendRule = z.enum(['none', 'previous_business_day', 'next_business_day']);

export const recurrenceRuleSchema = z
  .object({
    // 'biweekly' is still accepted (older exports / clients) but is stored as weekly × 2 below.
    freq: z.enum(['once', 'daily', 'weekly', 'biweekly', 'semi_monthly', 'monthly', 'yearly', 'custom']),
    interval: z.number().int().min(1).max(120),
    startDate: isoDate,
    endDate: isoDate.nullish(),
    count: z.number().int().min(1).max(10000).nullish(),
    byMonthDays: z.array(z.number().int().min(-1).max(31)).max(31).nullish(),
    byWeekday: z.array(z.number().int().min(0).max(6)).max(7).nullish(),
    dates: z.array(isoDate).max(1000).nullish(),
    weekendRule,
  })
  .refine((r) => !r.endDate || r.endDate >= r.startDate, {
    message: 'End date must be on or after the start date',
    path: ['endDate'],
  })
  .refine((r) => r.freq !== 'custom' || (r.dates?.length ?? 0) > 0, {
    message: 'Pick at least one date',
    path: ['dates'],
  })
  .transform((r) => {
    if (r.freq === 'biweekly') {
      return { ...r, freq: 'weekly' as const, interval: Math.min(120, r.interval * 2), byWeekday: undefined };
    }
    if (r.freq === 'custom') {
      const dates = Array.from(new Set(r.dates ?? [])).sort();
      return {
        ...r,
        interval: 1,
        dates,
        startDate: dates[0],
        endDate: null,
        count: null,
        byMonthDays: undefined,
        byWeekday: undefined,
      };
    }
    // `dates` only belongs to custom rules.
    return { ...r, dates: undefined };
  });

const settingsBase = z.object({
  currencyCode: z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code'),
  locale: text(35).refine(isValidLocale, 'Unknown locale'),
  dateFormat: text(40),
  theme: z.enum(['light', 'dark']),
  cutoffDays: z.array(z.number().int().min(1).max(31)).min(1).max(4),
  defaultWeekendRule: weekendRule,
  upcomingHorizonMonths: z.number().int().min(1).max(120),
  lanAccess: z.boolean(),
  setupComplete: z.boolean(),
  mainProjectionId: id.nullable(),
});
// NOTE: never put .default() in a *Base schema: zod v4 applies defaults inside .partial(),
// which would silently overwrite fields on every PATCH.
export const settingsPatchSchema = settingsBase.partial();
/** Settings inside a backup file; older files (AI Studio demo) have no lanAccess. */
const settingsInBackupSchema = settingsBase.extend({
  // An unusable locale (e.g. hand-edited) falls back to the default instead of failing the import
  locale: text(35).transform((l) => (isValidLocale(l) ? l : DEFAULT_SETTINGS.locale)),
  // "system" was removed in 2.3.0; such backups open in dark mode
  theme: z.enum(['light', 'dark', 'system']).transform((t) => (t === 'light' ? 'light' : 'dark')),
  lanAccess: z.boolean().default(false),
  setupComplete: z.boolean().default(true),
  // Added in export version 9; older backups follow the first projection that isn't a scenario
  mainProjectionId: id.nullish().transform((v) => v ?? null),
});


const expenseBase = z.object({
  name: text(150).min(1),
  description: optText(),
  icon,
  color: text(32),
  archived: z.boolean(),
  notes: optText(5000),
  incomeSourceId: id.nullish(),
});
export const expenseCreateSchema = expenseBase.extend({ archived: z.boolean().default(false) });
export const expensePatchSchema = expenseBase.partial();

const partBase = z.object({
  expenseId: id,
  name: text(150).min(1),
  notes: optText(5000),
  kind: z.enum(['one_time', 'recurring']),
  isPlanned: z.boolean(),
  price: nonNegMoney,
  paymentMode: z.enum(['full', 'installment', 'flexible']).nullable(),
  recurrence: recurrenceRuleSchema.nullish(),
});
/** "Already paid" when adding or editing a part or plan: logs its payments in the same save. */
const alreadyPaidSchema = z
  .object({ date: isoDate, amount: money.positive('Enter how much you already paid').nullish() })
  .nullish();

export const partCreateSchema = partBase
  .extend({ alreadyPaid: alreadyPaidSchema })
  .refine((p) => p.kind !== 'recurring' || !!p.recurrence, {
    message: 'Recurring parts need a recurrence rule',
    path: ['recurrence'],
  });
export const partPatchSchema = partBase.omit({ expenseId: true }).partial().extend({ alreadyPaid: alreadyPaidSchema });

const chargeSchema = z.object({
  id,
  date: isoDate,
  amount: nonNegMoney,
  reason: text(200).min(1),
});
export const chargeCreateSchema = chargeSchema.omit({ id: true });

const planBase = z.object({
  expenseId: id,
  name: text(150).min(1),
  partAllocations: z.array(z.object({ partId: id, amount: nonNegMoney })).max(200),
  principal: nonNegMoney,
  downPayment: nonNegMoney,
  downPaymentDate: isoDate.nullish(),
  interestMode: z.enum(['none', 'fixed_amount', 'add_on_rate', 'from_installment_amount']),
  interestValue: z.number().min(0),
  installmentAmount: nonNegMoney.nullish(),
  fees: nonNegMoney,
  feesSpread: z.enum(['first_due', 'all_dues']),
  termCount: z.number().int().min(1).max(600),
  frequency: z.enum(['monthly', 'semi_monthly', 'biweekly', 'weekly']),
  firstDueDate: isoDate,
  weekendRule,
  notes: optText(5000),
});
export const planCreateSchema = planBase.extend({ alreadyPaid: alreadyPaidSchema });
export const planPatchSchema = planBase
  .omit({ expenseId: true })
  .extend({ charges: z.array(chargeSchema).max(500) })
  .partial()
  .extend({ alreadyPaid: alreadyPaidSchema });

const paymentBase = z.object({
  date: isoDate,
  amount: money.positive('Payment amount must be greater than zero'),
  note: optText(),
  targetType: z.enum(['part', 'plan_due', 'plan_charge', 'recurring_occurrence']),
  targetId: id,
  occurrenceDate: isoDate.nullish(),
  savingsGoalId: id.nullish(),
});
export const paymentCreateSchema = paymentBase;
export const paymentPatchSchema = paymentBase.partial();

const startSourceSchema = z.object({ label: text(100).trim().min(1, 'Name each source'), amount: money });
const projectionBase = z.object({
  name: text(150).min(1),
  startDate: isoDate,
  endDate: isoDate,
  parentProjectionId: id.nullish(),
  includeExpenseDues: z.boolean(),
  includeIncome: z.boolean(),
  includeSavings: z.boolean(),
  startSources: z.array(startSourceSchema).max(100),
  startNote: optText(),
  endNote: optText(),
  rolling: z.boolean(),
  rollingMonths: z.number().int().min(1, 'Show at least 1 month').max(60, 'Show at most 60 months').nullish(),
});
const dateOrder = (p: { startDate?: string; endDate?: string }) =>
  !p.startDate || !p.endDate || p.endDate >= p.startDate;
const dateOrderMsg = { message: 'End date must be on or after the start date', path: ['endDate'] };
// New projections include the Income page unless told otherwise
export const projectionCreateSchema = projectionBase
  .extend({
    includeIncome: z.boolean().default(true),
    includeSavings: z.boolean().default(true),
    rolling: z.boolean().default(false),
  })
  .refine(dateOrder, dateOrderMsg);
export const projectionPatchSchema = projectionBase.partial().refine(dateOrder, dateOrderMsg);
export const duplicateSchema = z.object({ name: optText(150) });

const itemBase = z.object({
  projectionId: id,
  type: z.enum(['add', 'minus']),
  name: text(150).min(1),
  amount: nonNegMoney,
  note: optText(),
  recurrence: recurrenceRuleSchema,
});
export const itemCreateSchema = itemBase;
export const itemPatchSchema = itemBase.omit({ projectionId: true }).partial();

export const overrideSchema = z.object({
  itemId: id,
  originalDate: isoDate,
  skipped: z.boolean().nullish(),
  movedToDate: isoDate.nullish(),
  plannedAmount: nonNegMoney.nullish(),
  note: optText(),
  // Legacy "done" tracking (exports made before 2.0.0). Folded into the planned amount/date.
  status: z.enum(['planned', 'done']).optional(),
  actualAmount: nonNegMoney.nullish(),
  actualDate: isoDate.nullish(),
}).transform(({ status, actualAmount, actualDate, ...ov }) =>
  status === 'done'
    ? {
        ...ov,
        plannedAmount: actualAmount ?? ov.plannedAmount,
        movedToDate: actualDate ?? ov.movedToDate,
      }
    : ov
);

export const exclusionSchema = z.object({
  projectionId: id,
  sourceType: z.enum([
    'plan_due',
    'plan_charge',
    'recurring_part',
    'income_schedule',
    'income_entry',
    'savings_schedule',
    'savings_entry',
  ]),
  sourceId: id,
  occurrenceDate: isoDate,
});

const advanceDateSchema = z.object({
  date: isoDate,
  count: z.number().int().min(1, 'Pay at least 1 installment').max(1000),
});
const advanceBase = z.object({
  projectionId: id,
  planId: id,
  dates: z.array(advanceDateSchema).min(1, 'Add at least one payment date').max(100),
  // Added in export version 8; older advances pay the last installments
  pays: z.enum(['last', 'next']).optional(),
  note: optText(),
});
export const advanceCreateSchema = advanceBase;
export const advancePatchSchema = advanceBase.omit({ projectionId: true }).partial();

// ---- Income -------------------------------------------------------------

const costCategory = z.enum(['setup', 'operating', 'tax', 'other']);

const incomeSourceBase = z.object({
  name: text(150).min(1),
  kind: z.enum(['job', 'business', 'investment', 'other']),
  description: optText(),
  icon,
  color: text(32),
  archived: z.boolean(),
  notes: optText(5000),
});
export const incomeSourceCreateSchema = incomeSourceBase.extend({ archived: z.boolean().default(false) });
export const incomeSourcePatchSchema = incomeSourceBase.partial();

const incomeScheduleBase = z.object({
  sourceId: id,
  name: text(150).min(1),
  type: z.enum(['income', 'cost', 'contribution']),
  amount: nonNegMoney,
  category: costCategory.nullish(),
  recurrence: recurrenceRuleSchema,
  note: optText(),
});
export const incomeScheduleCreateSchema = incomeScheduleBase;
export const incomeSchedulePatchSchema = incomeScheduleBase.omit({ sourceId: true }).partial();

export const incomeOverrideSchema = z.object({
  scheduleId: id,
  originalDate: isoDate,
  skipped: z.boolean().nullish(),
  movedToDate: isoDate.nullish(),
  amount: nonNegMoney.nullish(),
  note: optText(),
});

const incomeEntryBase = z.object({
  sourceId: id,
  type: z.enum(['income', 'cost', 'contribution', 'withdrawal']),
  date: isoDate,
  amount: money.positive('Amount must be greater than zero'),
  name: text(150).min(1),
  category: costCategory.nullish(),
  note: optText(),
});
export const incomeEntryCreateSchema = incomeEntryBase;
export const incomeEntryPatchSchema = incomeEntryBase.omit({ sourceId: true }).partial();

const incomeValuationBase = z.object({
  sourceId: id,
  date: isoDate,
  value: money,
  note: optText(),
});
export const incomeValuationCreateSchema = incomeValuationBase;
export const incomeValuationPatchSchema = incomeValuationBase.omit({ sourceId: true }).partial();

const checkpointSourceSchema = z.object({
  // A blank name is the same as none
  name: z
    .string()
    .trim()
    .max(CHECKPOINT_SOURCE_NAME_MAX)
    .nullish()
    .transform((v) => v || undefined),
  amount: money,
});

export const checkpointCreateSchema = z.object({
  projectionId: id,
  date: isoDate,
  actualBalance: money,
  note: optText(),
  // Added in export version 10; older checkpoints have none
  // null when entered as one amount (the HTTP client sends null for absent fields)
  sources: z.array(checkpointSourceSchema).max(CHECKPOINT_MAX_SOURCES).nullish(),
});

// ---- Savings ------------------------------------------------------------

const savingsGoalBase = z.object({
  name: text(150).min(1),
  kind: z.enum(['target', 'open']),
  icon,
  color: text(32),
  targetSource: z.enum(['custom', 'parts']),
  targetAmount: nonNegMoney,
  targetDate: isoDate.nullish(),
  expenseId: id.nullish(),
  partIds: z.array(id).max(200),
  completedAt: isoDate.nullish(),
  outcome: z.enum(['reached', 'bought_early', 'financed', 'closed']).nullish(),
  notes: optText(5000),
});
export const savingsGoalCreateSchema = savingsGoalBase.extend({
  targetSource: z.enum(['custom', 'parts']).default('custom'),
  targetAmount: nonNegMoney.default(0),
  partIds: z.array(id).max(200).default([]),
  /** Optional starting balance, logged as a deposit today. */
  startingAmount: nonNegMoney.nullish(),
});
export const savingsGoalPatchSchema = savingsGoalBase.partial();

const savingsScheduleBase = z.object({
  goalId: id,
  name: text(150).min(1),
  amount: nonNegMoney,
  recurrence: recurrenceRuleSchema,
  note: optText(),
});
export const savingsScheduleCreateSchema = savingsScheduleBase;
export const savingsSchedulePatchSchema = savingsScheduleBase.omit({ goalId: true }).partial();

export const savingsOverrideSchema = z.object({
  scheduleId: id,
  originalDate: isoDate,
  skipped: z.boolean().nullish(),
  movedToDate: isoDate.nullish(),
  amount: nonNegMoney.nullish(),
  note: optText(),
});

const savingsEntryBase = z.object({
  goalId: id,
  type: z.enum(['deposit', 'withdrawal', 'spend']),
  date: isoDate,
  amount: money.positive('Amount must be greater than zero'),
  name: text(150).min(1),
  note: optText(),
});
export const savingsEntryCreateSchema = savingsEntryBase;
export const savingsEntryPatchSchema = savingsEntryBase.omit({ goalId: true }).partial();

export const savingsCloseSchema = z.object({ date: isoDate });

export const savingsPurchaseSchema = z
  .object({
    date: isoDate,
    mode: z.enum(['full', 'plan']),
    plan: planBase.omit({ expenseId: true }).nullish(),
  })
  .refine((p) => p.mode !== 'plan' || !!p.plan, { message: 'Fill in the installment plan', path: ['plan'] });

const purchaseSchema = z.object({
  label: text(200).min(1),
  date: isoDate,
  amount: nonNegMoney,
  partId: id.nullish(),
});
/** Accepts a list of purchases, or (older clients) a single date + amount. */
export const affordabilitySchema = z
  .object({
    projectionId: id,
    purchases: z.array(purchaseSchema).min(1).max(100).optional(),
    useSavings: z.boolean().optional(),
    date: isoDate.optional(),
    amount: nonNegMoney.optional(),
    label: optText(200),
  })
  .refine((p) => p.purchases || (p.date && p.amount !== undefined), {
    message: 'Add at least one purchase',
    path: ['purchases'],
  })
  .transform((p) => ({
    projectionId: p.projectionId,
    useSavings: p.useSavings,
    purchases:
      p.purchases ?? [{ label: p.label || 'Planned purchase', date: p.date!, amount: p.amount!, partId: null }],
  }));

export const calendarQuerySchema = z.object({ from: isoDate, to: isoDate });
export const reviewQuerySchema = z.object({
  period: z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/, 'Use a month like 2026-12 or a year like 2026'),
});
export const undoSchema = z.object({ token: z.string().min(1).max(100) });

export const iconUploadSchema = z.object({ dataUrl: iconImageDataUrl });

const iconImageSchema = z.object({ id: z.string().regex(ICON_IMAGE_ID_RE), dataUrl: iconImageDataUrl });

/** Full backup file (JSON export). */
export const appStateSchema = z.object({
  version: z.number().int().default(2),
  settings: settingsInBackupSchema,
  expenses: z.array(expenseBase.extend({ id })),
  parts: z.array(partBase.extend({ id })),
  plans: z.array(planBase.extend({ id, charges: z.array(chargeSchema).default([]) })),
  payments: z.array(paymentBase.extend({ id })),
  // includeIncome added in export version 5: older projections keep their balances
  // includeSavings added in export version 6: older projections keep their balances
  // rolling added in export version 9: older projections keep their fixed dates
  projections: z.array(
    projectionBase.extend({
      id,
      includeIncome: z.boolean().default(false),
      includeSavings: z.boolean().default(false),
      rolling: z.boolean().default(false),
    })
  ),
  projectionItems: z.array(itemBase.extend({ id })),
  overrides: z.array(overrideSchema).default([]),
  exclusions: z.array(exclusionSchema).default([]),
  checkpoints: z.array(checkpointCreateSchema.extend({ id })).default([]),
  // Added in export version 4
  advances: z.array(advanceBase.extend({ id })).default([]),
  // Added in export version 5 (Income page)
  incomeSources: z.array(incomeSourceBase.extend({ id })).default([]),
  incomeSchedules: z.array(incomeScheduleBase.extend({ id })).default([]),
  incomeOverrides: z.array(incomeOverrideSchema).default([]),
  incomeEntries: z.array(incomeEntryBase.extend({ id })).default([]),
  incomeValuations: z.array(incomeValuationBase.extend({ id })).default([]),
  // Added in export version 6 (Savings page)
  savingsGoals: z.array(savingsGoalBase.extend({ id })).default([]),
  savingsSchedules: z.array(savingsScheduleBase.extend({ id })).default([]),
  savingsOverrides: z.array(savingsOverrideSchema).default([]),
  savingsEntries: z.array(savingsEntryBase.extend({ id })).default([]),
  // Added in export version 7 (uploaded icon pictures)
  iconImages: z.array(iconImageSchema).max(5000).default([]),
});
