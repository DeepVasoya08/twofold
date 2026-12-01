import {
  accountSubscriptions,
  applySubscription,
  findSubscription,
  grantUpfront,
  recordPayment,
} from './billing-db';
import type { SubscriptionRecord } from './billing-db';
import type { Env } from './env';
import {
  LIVE_STATUSES,
  cancelSubscription,
  fetchSubscriptionPayments,
  razorpaySetup,
} from './razorpay';
import type { RazorpaySetup, RazorpaySubscription } from './razorpay';

/**
 * Applies Razorpay's view of one of our subscriptions, but only if it is the subscription we
 * created, on the plan we created it with. Anything else is left alone and logged without
 * ids or amounts. Returns whether it was applied.
 */
export async function applyChecked(
  db: D1Database,
  record: SubscriptionRecord,
  entity: RazorpaySubscription,
  now: number,
): Promise<boolean> {
  if (entity.id !== record.id || entity.plan_id !== record.providerPlanId) {
    console.error('Billing: subscription does not match our record; not applied');
    return false;
  }
  await applySubscription(db, record, entity, now);
  return true;
}

/** Whether a subscription can still charge (or is being retried). */
export function isLive(record: SubscriptionRecord): boolean {
  return LIVE_STATUSES.includes(record.status);
}

/**
 * Whether Razorpay has the subscription past Checkout: its mandate is set up (and anything
 * charged at Checkout is paid). `wasLive` is our copy's state before this update, for a
 * subscription cancelled after it was set up.
 */
function isSetUp(entity: RazorpaySubscription, wasLive: boolean): boolean {
  if (entity.status === 'cancelled') return wasLive || (entity.paid_count ?? 0) > 0;
  return entity.status !== 'created' && entity.status !== 'expired';
}

/**
 * Applies Razorpay's view of a subscription (`applyChecked`), then finishes a plan change:
 * - an upgrade's bigger plan turns on only once Razorpay has its up-front charge captured,
 *   at exactly the amount we asked for, and that charge goes into payment history;
 * - the subscription it replaces is cancelled once it is set up (and, for an upgrade, paid),
 *   so the old plan can never charge again. Its paid time is kept.
 * Safe to repeat: every step checks Razorpay or our records first. Returns whether this
 * subscription is set up.
 */
export async function settle(
  db: D1Database,
  setup: RazorpaySetup,
  record: SubscriptionRecord,
  entity: RazorpaySubscription,
  now: number,
): Promise<boolean> {
  const wasLive = isLive(record);
  if (!(await applyChecked(db, record, entity, now))) return false;
  if (!isSetUp(entity, wasLive)) return false;
  if (record.upfront !== null) {
    const startsAt = record.startsAt ?? Number.POSITIVE_INFINITY;
    const upfront = (await fetchSubscriptionPayments(setup, record.id)).find(
      (payment) =>
        payment.amount === record.upfront &&
        payment.currency === 'INR' &&
        (payment.status === 'captured' || payment.status === 'refunded') &&
        payment.created_at * 1000 < startsAt,
    );
    if (!upfront) {
      console.error('Billing: upgrade set up without its up-front charge; not applied');
      return false;
    }
    await recordPayment(db, record, upfront, 'upgrade');
    await grantUpfront(db, record, now);
  }
  if (record.replaces) {
    const old = await findSubscription(db, record.replaces);
    if (old?.accountId === record.accountId && isLive(old)) {
      await applyChecked(db, old, await cancelSubscription(setup, old.id), now);
    }
  }
  return true;
}

/** Cancels each of the account's subscriptions that can still charge. */
export async function cancelLive(
  db: D1Database,
  setup: RazorpaySetup,
  accountId: string,
  now: number,
): Promise<void> {
  for (const record of await accountSubscriptions(db, accountId)) {
    if (!isLive(record)) continue;
    await applyChecked(db, record, await cancelSubscription(setup, record.id), now);
  }
}

/**
 * Before an account is deleted: stops every subscription that could still charge it.
 * Returns false if one couldn't be stopped, and then the account must not be deleted.
 */
export async function stopBillingForDeletion(
  env: Env,
  accountId: string,
  now: number,
): Promise<boolean> {
  const live = (await accountSubscriptions(env.DB, accountId)).some(isLive);
  if (!live) return true;
  const setup = razorpaySetup(env);
  if (!setup) return false;
  try {
    await cancelLive(env.DB, setup, accountId, now);
    return true;
  } catch {
    return false;
  }
}
