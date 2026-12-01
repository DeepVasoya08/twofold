import { Hono } from 'hono';
import type { Context } from 'hono';

import { PLAN_PRICES_INR, isSubscribable } from '@arcafold/types';
import type {
  BillingStatus,
  ConfirmResponse,
  PlanChange,
  SubscribeResponse,
} from '@arcafold/types';

import { applyChecked, cancelLive, isLive, settle } from '../billing';
import {
  accountSubscriptions,
  billingStatus,
  currentPlan,
  customerRef,
  findSubscription,
  insertSubscription,
  listPayments,
  lockSubscribe,
  scheduledSubscriptions,
  unlockSubscribe,
} from '../billing-db';
import type { SubscriptionRecord } from '../billing-db';
import { planChange } from '../plan-change';
import type { ChangeRefusal } from '../plan-change';
import {
  RazorpayError,
  cancelSubscription,
  createSubscription,
  fetchSubscription,
  razorpaySetup,
} from '../razorpay';
import { messages, readBody } from '../respond';
import {
  confirmSubscriptionSchema,
  emptySchema,
  planChangeQuerySchema,
  subscribeSchema,
} from '../schemas';
import type { AppEnv } from '../session';

/**
 * The signed-in account's plan, mounted at /account/billing (account routes, never space
 * routes, so they answer the same in every space). The browser never says what was paid:
 * every change to a plan comes from Razorpay, through its signed notifications or a fetch
 * the server makes itself. See docs/billing.md.
 */
export const billing = new Hono<AppEnv>();

/** An unpaid subscription for the same plan is handed back for this long, not remade. */
const REUSE_MS = 60 * 60 * 1000;

async function statusOf(c: Context<AppEnv>): Promise<BillingStatus> {
  const status = await billingStatus(c.env.DB, c.get('account').id, Date.now());
  return { ...status, available: razorpaySetup(c.env) !== null };
}

function unreachable(c: Context<AppEnv>, error: unknown): Response {
  if (error instanceof RazorpayError) {
    console.error('Billing: Razorpay request failed', error.status ?? 'network');
    return c.json({ error: messages.paymentsUnreachable }, 502);
  }
  throw error;
}

billing.get('/', async (c) => c.json(await statusOf(c)));

billing.get('/payments', async (c) =>
  c.json({ payments: await listPayments(c.env.DB, c.get('account').id) }),
);

/**
 * What choosing a plan would do now (see plan-change.ts), for the browser to show before it
 * opens Checkout. Worked out again on subscribe, so this only informs.
 */
billing.get('/change', async (c) => {
  if (!razorpaySetup(c.env)) return c.json({ error: messages.plansUnavailable }, 503);
  const query = planChangeQuerySchema.safeParse(c.req.query());
  if (!query.success || !isSubscribable(query.data.plan, query.data.period)) {
    return c.json({ error: messages.badRequest }, 400);
  }
  const now = Date.now();
  const current = await currentPlan(c.env.DB, c.get('account').id, now);
  const change = planChange(current, query.data.plan, query.data.period, now);
  if (typeof change === 'string') return refuseChange(c, change);
  return c.json<PlanChange>(change);
});

function refuseChange(c: Context<AppEnv>, refusal: ChangeRefusal): Response {
  return c.json({ error: refusal === 'same' ? messages.planSame : messages.planRenewing }, 409);
}

/**
 * Starts a subscription for Razorpay Checkout: a first plan, or a change to the current one
 * (an upgrade, a switch, or keeping a cancelled plan). One at a time per account. Unpaid
 * subscriptions are asked about first: one paid since in another tab is applied, a fresh
 * one for the same first plan is handed back, and the rest are cancelled, so only one
 * Checkout can ever be paid. A change also replaces any change already set up for later.
 */
billing.post('/subscribe', async (c) => {
  const setup = razorpaySetup(c.env);
  if (!setup) return c.json({ error: messages.plansUnavailable }, 503);
  const body = await readBody(c, subscribeSchema);
  if (!body || !isSubscribable(body.plan, body.period)) {
    return c.json({ error: messages.badRequest }, 400);
  }
  const providerPlanId = setup.planIds.get(`${body.plan}:${body.period}`);
  if (!providerPlanId) return c.json({ error: messages.plansUnavailable }, 503);
  const db = c.env.DB;
  const accountId = c.get('account').id;
  const now = Date.now();
  const ref = await customerRef(db, accountId);
  if (!(await lockSubscribe(db, accountId, now))) {
    return c.json({ error: messages.billingBusy }, 409);
  }
  try {
    // An unpaid subscription may have been paid since; ask Razorpay before anything else.
    const unpaid = (await accountSubscriptions(db, accountId)).filter(
      (record) => record.status === 'created',
    );
    const stillUnpaid: SubscriptionRecord[] = [];
    for (const record of unpaid) {
      const entity = await fetchSubscription(setup, record.id);
      if (await settle(db, setup, record, entity, now)) {
        return c.json({ error: messages.planExists }, 409);
      }
      if (entity.status === 'created') stillUnpaid.push(record);
    }
    const current = await currentPlan(db, accountId, now);
    const change = planChange(current, body.plan, body.period, now);
    if (typeof change === 'string') return refuseChange(c, change);
    if (change.kind === 'new') {
      // A live subscription with no paid time left (bought in another tab, not yet charged).
      const live = (await accountSubscriptions(db, accountId)).filter(
        (record) => isLive(record) && record.id !== current?.sourceId,
      );
      if (live.some((record) => record.startsAt === null)) {
        return c.json({ error: messages.planExists }, 409);
      }
    }
    let reuse: string | null = null;
    for (const record of stillUnpaid) {
      const same =
        change.kind === 'new' &&
        record.startsAt === null &&
        record.plan === body.plan &&
        record.period === body.period &&
        record.providerPlanId === providerPlanId &&
        now - record.createdAt < REUSE_MS;
      if (same && reuse === null) {
        reuse = record.id;
      } else {
        await applyChecked(db, record, await cancelSubscription(setup, record.id), now);
      }
    }
    if (reuse !== null) {
      return c.json<SubscribeResponse>({ subscriptionId: reuse, keyId: setup.keyId });
    }
    // A change replaces one already set up for later (a switch, or keeping the plan).
    if (change.kind !== 'new') {
      for (const record of await scheduledSubscriptions(db, accountId, now)) {
        await applyChecked(db, record, await cancelSubscription(setup, record.id), now);
      }
    }
    const start =
      change.startsAt === null ? null : { startsAt: change.startsAt, upfront: change.upfront };
    const entity = await createSubscription(setup, providerPlanId, body.period, ref, start);
    if (entity.plan_id !== providerPlanId) throw new RazorpayError(null);
    await insertSubscription(
      db,
      {
        id: entity.id,
        accountId,
        plan: body.plan,
        period: body.period,
        providerPlanId,
        amount: PLAN_PRICES_INR[body.plan][body.period],
        status: entity.status,
        createdAt: now,
        startsAt: change.startsAt,
        upfront: change.upfront,
        replaces: current?.sourceId ?? null,
      },
      now,
    );
    return c.json<SubscribeResponse>({ subscriptionId: entity.id, keyId: setup.keyId }, 201);
  } catch (error) {
    return unreachable(c, error);
  } finally {
    await unlockSubscribe(db, accountId);
  }
});

/**
 * Called while Checkout is open elsewhere, so the new plan shows at once. The server fetches
 * the subscription from Razorpay itself; the notification would do the same a moment later.
 */
billing.post('/confirm', async (c) => {
  const setup = razorpaySetup(c.env);
  if (!setup) return c.json({ error: messages.plansUnavailable }, 503);
  const body = await readBody(c, confirmSubscriptionSchema);
  if (!body) return c.json({ error: messages.badRequest }, 400);
  const record = await findSubscription(c.env.DB, body.subscriptionId);
  if (record?.accountId !== c.get('account').id) {
    return c.json({ error: messages.badRequest }, 404);
  }
  let confirmed: boolean;
  try {
    const entity = await fetchSubscription(setup, record.id);
    confirmed = await settle(c.env.DB, setup, record, entity, Date.now());
  } catch (error) {
    return unreachable(c, error);
  }
  return c.json<ConfirmResponse>({ ...(await statusOf(c)), confirmed });
});

/**
 * Undoes a change set up for later (a switch, or keeping a cancelled plan): it never
 * starts. The current plan is left as it is, running to the end of its paid time.
 */
billing.post('/scheduled/cancel', async (c) => {
  const setup = razorpaySetup(c.env);
  if (!setup) return c.json({ error: messages.plansUnavailable }, 503);
  if (!(await readBody(c, emptySchema))) return c.json({ error: messages.badRequest }, 400);
  const db = c.env.DB;
  const now = Date.now();
  const scheduled = await scheduledSubscriptions(db, c.get('account').id, now);
  if (scheduled.length === 0) return c.json({ error: messages.noScheduledPlan }, 409);
  try {
    for (const record of scheduled) {
      await applyChecked(db, record, await cancelSubscription(setup, record.id), now);
    }
  } catch (error) {
    return unreachable(c, error);
  }
  return c.json(await statusOf(c));
});

/**
 * Stops the plan from renewing. Razorpay stops charging at once; the time already paid for
 * is kept, so the plan runs to the end of its period. Nothing is deleted.
 */
billing.post('/cancel', async (c) => {
  const setup = razorpaySetup(c.env);
  if (!setup) return c.json({ error: messages.plansUnavailable }, 503);
  if (!(await readBody(c, emptySchema))) return c.json({ error: messages.badRequest }, 400);
  try {
    await cancelLive(c.env.DB, setup, c.get('account').id, Date.now());
  } catch (error) {
    return unreachable(c, error);
  }
  return c.json(await statusOf(c));
});
