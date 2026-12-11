import { AdvancePays, InstallmentAdvance, ISODate, Money, Payment, PlanScheduleResult } from '../types';
import { diffDaysISO } from './date';
import { computePlanDueKey } from './installment';

/**
 * An installment recorded in Expenses as clearly paid ahead of schedule counts toward a planned
 * advance date when it was paid within this many days of it (so paying a few days off the
 * planned date does not double-count the payment).
 */
export const ADVANCE_MATCH_WINDOW_DAYS = 15;

export interface AdvanceDueShare {
  seq: number;
  dueDate: ISODate;
  /** Unpaid amount of the installment, moved to the advance date. */
  amount: Money;
}

export interface AdvanceDateClaim {
  advanceId: string;
  /** Position of this date in the advance's `dates`. */
  dateIndex: number;
  date: ISODate;
  /** Whether this date takes the plan's last unpaid installments or the next ones. */
  pays: AdvancePays;
  /** Installments asked for on this date. */
  requested: number;
  /** Installments already recorded as paid in Expenses that fulfil part of this date. */
  recorded: number;
  /** Unpaid installments this date covers, in installment order. */
  dues: AdvanceDueShare[];
}

export interface AdvanceAllocation {
  claims: AdvanceDateClaim[];
  /** Installment numbers taken off their own due date because they are paid in advance. */
  claimedSeqs: Set<number>;
}

/**
 * Decides which installments each advance payment date covers.
 *
 * Rules (dates are processed in order; ties keep the advances' saved order):
 *  1. Only installments (not the down payment) that are still unpaid and due AFTER the advance
 *     date can be paid in advance on that date.
 *  2. A 'last' advance (the default) takes the LAST such installments: the earlier dues keep their
 *     own dates, so the regular monthly payments carry on and the plan just finishes sooner.
 *     A 'next' advance takes the EARLIEST such installments: those dues move to the advance date
 *     and the later ones keep theirs, so the plan still ends on its usual date.
 *  3. Installments already recorded as paid in Expenses before their due date fulfil part of a
 *     planned date, so a real payment is never counted twice:
 *       - paid exactly on the planned date (what "Record as paid" does), or
 *       - paid clearly ahead of schedule (before the previous installment was even due) within
 *         {@link ADVANCE_MATCH_WINDOW_DAYS} days of the planned date.
 *     Each payment fulfils the nearest planned date that still needs one.
 */
export function allocateAdvances(
  sched: PlanScheduleResult,
  advances: InstallmentAdvance[],
  planPayments: Payment[],
  isExcluded: (seq: number, dueDate: ISODate) => boolean = () => false
): AdvanceAllocation {
  const planId = sched.plan.id;
  const installments = sched.dues
    .filter((d) => d.kind === 'installment')
    .sort((a, b) => a.seq - b.seq);

  const claims: AdvanceDateClaim[] = [];
  for (const adv of advances) {
    if (adv.planId !== planId) continue;
    adv.dates.forEach((d, dateIndex) => {
      const requested = Math.max(0, Math.floor(d.count));
      if (requested > 0) {
        claims.push({
          advanceId: adv.id,
          dateIndex,
          date: d.date,
          pays: adv.pays ?? 'last',
          requested,
          recorded: 0,
          dues: [],
        });
      }
    });
  }
  // Stable sort keeps the advances' saved order for the same date
  claims.sort((a, b) => a.date.localeCompare(b.date));

  // 3. Installments already paid before their due date in Expenses
  const earlyPaid: { seq: number; payDate: ISODate; aheadOfSchedule: boolean }[] = [];
  for (let i = 0; i < installments.length; i++) {
    const due = installments[i];
    if (due.amount <= 0 || due.paid < due.amount) continue;
    const key = computePlanDueKey(planId, due.seq);
    const payDates = planPayments
      .filter(
        (p) =>
          p.targetType === 'plan_due' &&
          (p.targetId === key || (p.targetId === planId && p.occurrenceDate === due.dueDate))
      )
      .map((p) => p.date)
      .sort();
    const lastPay = payDates[payDates.length - 1];
    if (lastPay && lastPay < due.dueDate) {
      const aheadOfSchedule = i > 0 && lastPay < installments[i - 1].dueDate;
      earlyPaid.push({ seq: due.seq, payDate: lastPay, aheadOfSchedule });
    }
  }
  earlyPaid.sort((a, b) => a.payDate.localeCompare(b.payDate));
  for (const ep of earlyPaid) {
    let best: AdvanceDateClaim | null = null;
    let bestDist = Infinity;
    for (const c of claims) {
      if (c.recorded >= c.requested) continue;
      const dist = Math.abs(diffDaysISO(ep.payDate, c.date));
      const allowed = dist === 0 || (ep.aheadOfSchedule && dist <= ADVANCE_MATCH_WINDOW_DAYS);
      if (allowed && dist < bestDist) {
        best = c;
        bestDist = dist;
      }
    }
    if (best) best.recorded++;
  }

  // 1 & 2. Cover the latest (or, for 'next', the earliest) unpaid installments after the date
  const claimedSeqs = new Set<number>();
  for (const c of claims) {
    let need = c.requested - c.recorded;
    const order = c.pays === 'next' ? installments : [...installments].reverse();
    for (const due of order) {
      if (need <= 0) break;
      const remaining = Math.max(0, due.amount - due.paid);
      if (remaining <= 0 || due.dueDate <= c.date) continue;
      if (claimedSeqs.has(due.seq) || isExcluded(due.seq, due.dueDate)) continue;
      claimedSeqs.add(due.seq);
      c.dues.push({ seq: due.seq, dueDate: due.dueDate, amount: remaining });
      need--;
    }
    c.dues.sort((x, y) => x.seq - y.seq);
  }

  return { claims, claimedSeqs };
}
