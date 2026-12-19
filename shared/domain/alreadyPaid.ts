import { AlreadyPaid, InstallmentPlan, ISODate, Money, Part, Payment } from '../types';
import { buildSchedule, computePlanDueKey } from './installment';
import { expand } from './recurrence';

/** A payment "Already paid" will log: everything but the id. */
export type PaymentDraft = Omit<Payment, 'id'>;

export interface AlreadyPaidResult {
  payments: PaymentDraft[];
  /** Why nothing can be marked paid, in words for the user; null when `payments` is good to log. */
  problem: string | null;
}

/** More payments than this in one go is almost surely a mistake (e.g. a daily fee from years ago). */
export const ALREADY_PAID_MAX_PAYMENTS = 500;

const ok = (payments: PaymentDraft[]): AlreadyPaidResult => ({ payments, problem: null });
const fail = (problem: string): AlreadyPaidResult => ({ payments: [], problem });

function tooMany(payments: PaymentDraft[]): AlreadyPaidResult {
  return payments.length > ALREADY_PAID_MAX_PAYMENTS
    ? fail(`That would mark ${payments.length} dates as paid. Pick a later start date or an earlier "paid up to" date.`)
    : ok(payments);
}

/**
 * The payments that settle what a part still owes, for "Already paid" when adding or editing it:
 *  - paid in full: one payment of whatever is left, on `paid.date`;
 *  - flexible balance: one payment of `paid.amount` (default: whatever is left), on `paid.date`;
 *  - recurring fee: one payment per date up to and including `paid.date` that isn't fully paid yet,
 *    each on the date it was due.
 * `payments` are the payments already logged (others are ignored).
 */
export function partAlreadyPaidPayments(part: Part, payments: Payment[], paid: AlreadyPaid): AlreadyPaidResult {
  if (part.isPlanned) return fail("A planned part hasn't been bought yet, so it can't be marked paid.");

  if (part.kind === 'recurring') {
    if (!part.recurrence) return fail('Recurring parts need a schedule.');
    const own = payments.filter((p) => p.targetType === 'recurring_occurrence' && p.targetId === part.id);
    // From the first date, like the rest of the app, so only dates it shows as due get paid
    const occurrences = expand(part.recurrence, part.recurrence.startDate, paid.date);
    const drafts: PaymentDraft[] = [];
    for (const occ of occurrences) {
      const occPaid = own
        .filter((p) => p.occurrenceDate === occ.originalDate || p.occurrenceDate === occ.effectiveDate)
        .reduce((s, p) => s + p.amount, 0);
      const left = part.price - occPaid;
      if (left > 0) {
        drafts.push({
          date: occ.effectiveDate,
          amount: left,
          targetType: 'recurring_occurrence',
          targetId: part.id,
          // The scheduled date, as Pay logs it, so a later weekend-rule change still finds it
          occurrenceDate: occ.originalDate,
        });
      }
    }
    if (drafts.length === 0) return fail('Nothing is due on or before that date.');
    return tooMany(drafts);
  }

  if (part.paymentMode === 'installment') {
    return fail("This part is paid by installment: mark its dues as paid on the installment plan.");
  }

  const paidSoFar = payments
    .filter((p) => p.targetType === 'part' && p.targetId === part.id)
    .reduce((s, p) => s + p.amount, 0);
  const left = part.price - paidSoFar;
  if (left <= 0) return fail('This part is already fully paid.');

  let amount: Money = left;
  if (part.paymentMode === 'flexible' && paid.amount != null) {
    if (paid.amount <= 0) return fail('Enter how much you already paid.');
    if (paid.amount > left) return fail("That's more than what's left to pay.");
    amount = paid.amount;
  }
  return ok([{ date: paid.date, amount, targetType: 'part', targetId: part.id }]);
}

/**
 * The payments that settle every due of an installment plan (down payment included) up to and
 * including `through` that isn't fully paid yet, each on the date it was due.
 */
export function planAlreadyPaidPayments(
  plan: InstallmentPlan,
  payments: Payment[],
  through: ISODate
): AlreadyPaidResult {
  const drafts: PaymentDraft[] = [];
  for (const due of buildSchedule(plan, payments, through).dues) {
    const left = due.amount - due.paid;
    if (due.dueDate > through || left <= 0) continue;
    drafts.push({
      date: due.dueDate,
      amount: left,
      targetType: 'plan_due',
      targetId: computePlanDueKey(plan.id, due.seq),
      occurrenceDate: due.dueDate,
    });
  }
  if (drafts.length === 0) return fail('Nothing is due on or before that date.');
  return tooMany(drafts);
}

/** The dates a set of drafts covers, for a short summary ("5 dates, Jul 1 – Nov 1"). */
export function draftsSpan(drafts: PaymentDraft[]): { count: number; total: Money; first: ISODate; last: ISODate } | null {
  if (drafts.length === 0) return null;
  const dates = drafts.map((d) => d.date).sort();
  return {
    count: drafts.length,
    total: drafts.reduce((s, d) => s + d.amount, 0),
    first: dates[0],
    last: dates[dates.length - 1],
  };
}
