import { PLAN_PRICES_INR, PLAN_STORAGE } from '@arcafold/types';
import type { PaidPlanId, PlanChange, PlanPeriod } from '@arcafold/types';

/**
 * What choosing a plan does, given the plan the account has now. Pure, so every edge case is
 * tested on its own (plan-change.test.ts). See docs/billing.md, "Changing plans".
 */

/** The plan that sets the account's limit now, and what its subscription will do. */
export interface CurrentPlan {
  /** The subscription paying for it. */
  sourceId: string;
  plan: PaidPlanId;
  period: PlanPeriod;
  /** The end of the time paid for (ms). In grace after a failed renewal, this is past. */
  paidUntil: number;
  /** Whether its subscription will charge again at `paidUntil`. */
  renews: boolean;
}

export type ChangeRefusal =
  /** Already on this plan and period, and it renews. */
  | 'same'
  /** The current plan renews within the hour: a change now could cross its renewal charge. */
  | 'renewing';

/** No change is offered this close to a renewal (see `ChangeRefusal`). */
export const RENEWAL_FREEZE_MS = 60 * 60 * 1000;

/** Razorpay's smallest charge: ₹1. */
export const MIN_CHARGE = 100;

/** One period after `from` (ms), by the calendar in UTC: a month or a year later. */
export function addPeriod(from: number, period: PlanPeriod, times = 1): number {
  const date = new Date(from);
  if (period === 'monthly') date.setUTCMonth(date.getUTCMonth() + times);
  else date.setUTCFullYear(date.getUTCFullYear() + times);
  return date.getTime();
}

/**
 * What an upgrade charges now: the new plan for the rest of the current period, less the
 * unused part of the current one. Each is its price spread evenly over its own period, in
 * paise, rounded down (in the buyer's favour), and never under Razorpay's ₹1.
 */
export function upgradeCharge(
  current: CurrentPlan,
  plan: PaidPlanId,
  period: PlanPeriod,
  now: number,
): number {
  const currentLength = current.paidUntil - addPeriod(current.paidUntil, current.period, -1);
  const remaining = Math.min(Math.max(current.paidUntil - now, 0), currentLength);
  const newLength = addPeriod(now, period) - now;
  const newCost = (PLAN_PRICES_INR[plan][period] * remaining) / newLength;
  const credit = (PLAN_PRICES_INR[current.plan][current.period] * remaining) / currentLength;
  return Math.max(MIN_CHARGE, Math.floor(newCost - credit));
}

/**
 * What choosing `plan` for `period` does, or why it can't be chosen now.
 * - No plan: a new plan, charged at once.
 * - A bigger plan: starts now, paying the difference until the current period ends, then
 *   renews at its own price from then.
 * - A smaller plan, or the same plan with another period: starts when the paid time ends.
 * - The same plan, cancelled: carries on from when the paid time ends.
 * A plan whose paid time is (nearly) over and won't renew counts as no plan. One that
 * renews within the hour can't be changed until it has.
 */
export function planChange(
  current: CurrentPlan | null,
  plan: PaidPlanId,
  period: PlanPeriod,
  now: number,
): PlanChange | ChangeRefusal {
  const price = PLAN_PRICES_INR[plan][period];
  const fresh: PlanChange = { kind: 'new', plan, period, startsAt: null, upfront: null, price };
  if (!current) return fresh;
  const remaining = current.paidUntil - now;
  if (remaining < RENEWAL_FREEZE_MS) return current.renews ? 'renewing' : fresh;
  if (plan === current.plan && period === current.period) {
    return current.renews ? 'same' : { ...fresh, kind: 'resume', startsAt: current.paidUntil };
  }
  if (PLAN_STORAGE[plan] > PLAN_STORAGE[current.plan]) {
    return {
      ...fresh,
      kind: 'upgrade',
      startsAt: current.paidUntil,
      upfront: upgradeCharge(current, plan, period, now),
    };
  }
  return { ...fresh, kind: 'switch', startsAt: current.paidUntil };
}
