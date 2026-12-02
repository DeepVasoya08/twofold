import type { PaidPlanId, PaymentKind, PlanPeriod } from '@arcafold/types';
import { PLAN_STORAGE } from '@arcafold/types';

import { OVER_LIMIT_MS, currentPlan, scheduledSubscriptions } from './billing-db';
import {
  overLimitWarningMail,
  paymentReceivedMail,
  planEndedMail,
  planEndingMail,
  renewalFailedMail,
  storageFullMail,
  uploadsDeletedMail,
} from './billing-mail';
import { countersOf } from './account-counts';
import { storageLimit } from './db';
import { deleteNewestUploads } from './over-limit-delete';
import {
  FULL_FROM,
  FULL_REMINDER_MS,
  STORAGE_FULL_KEY,
  STORAGE_FULL_REMINDER_KEY,
} from './storage-notice-keys';
import type { Env } from './env';
import type { Mail } from './mail';
import { mailSetup, sendMail } from './mail';
import type { MailSetup } from './mail';

/**
 * The hourly billing check (docs/billing.md, "Emails" and "After a plan ends"), run by the
 * Worker's cron trigger. It sends each billing email once, and starts and stops the
 * over-limit clock for accounts whose last plan ended while they stored more than Free
 * allows. Everything it reads and keeps is about whole accounts, never spaces.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Days before the newest uploads go when a warning is sent. */
export const WARN_DAYS_LEFT = [60, 30, 7] as const;
/** How long before a plan that won't renew ends that the account hears about it. */
const ENDING_NOTICE_MS = 7 * DAY;
/** How long after a payment its receipt may still go out (the check runs hourly). */
const RECEIPT_WINDOW_MS = 3 * DAY;
/** How long after a plan ends it is still checked for being over the limit. */
const ENDED_WINDOW_MS = 14 * DAY;
/**
 * A plan's end is only looked at once it is this old, so a plan set up to take over then
 * (a switch, or keeping a cancelled plan) has time to charge and be heard about.
 */
const ENDED_SETTLE_MS = 2 * HOUR;

/** The account's stored bytes: its counters, plus any total not yet moved out of D1. */
export async function storedBytesOf(env: Env, accountId: string): Promise<number> {
  const [counted, row] = await Promise.all([
    countersOf(env, accountId).stored(),
    env.DB.prepare('SELECT stored_bytes FROM accounts WHERE id = ?')
      .bind(accountId)
      .first<{ stored_bytes: number }>(),
  ]);
  return counted + Math.max(row?.stored_bytes ?? 0, 0);
}

async function emailOf(env: Env, accountId: string): Promise<string | null> {
  const row = await env.DB.prepare('SELECT email FROM accounts WHERE id = ?')
    .bind(accountId)
    .first<{ email: string }>();
  return row?.email ?? null;
}

/** Records `key` for the account. Returns false if it was already there. */
export async function claimNotice(
  env: Env,
  accountId: string,
  key: string,
  now: number,
): Promise<boolean> {
  const result = await env.DB.prepare(
    'INSERT INTO billing_notices (account_id, key, sent_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
  )
    .bind(accountId, key, now)
    .run();
  return result.meta.changes > 0;
}

/**
 * Sends one billing email under `key`, once. If it can't be sent, the key is let go so the
 * next hour tries again.
 */
export async function notify(
  env: Env,
  mail: MailSetup,
  accountId: string,
  key: string,
  now: number,
  build: (to: string) => Mail,
): Promise<void> {
  const to = await emailOf(env, accountId);
  if (!to || !(await claimNotice(env, accountId, key, now))) return;
  if (!(await sendMail(mail, build(to)))) {
    await env.DB.prepare('DELETE FROM billing_notices WHERE account_id = ? AND key = ?')
      .bind(accountId, key)
      .run();
  }
}

async function sendReceipts(env: Env, mail: MailSetup, now: number): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.account_id, p.plan, p.period, p.amount, p.kind, p.invoice_number, p.at
       FROM billing_payments p
      WHERE p.status = 'paid' AND p.at > ? AND p.account_id IS NOT NULL
        AND p.invoice_number IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM billing_notices n
                         WHERE n.account_id = p.account_id AND n.key = 'receipt:' || p.id)`,
  )
    .bind(now - RECEIPT_WINDOW_MS)
    .all<{
      id: string;
      account_id: string;
      plan: PaidPlanId;
      period: PlanPeriod;
      amount: number;
      kind: PaymentKind;
      invoice_number: string;
      at: number;
    }>();
  for (const row of results) {
    await notify(env, mail, row.account_id, `receipt:${row.id}`, now, (to) =>
      paymentReceivedMail(to, {
        amount: row.amount,
        plan: row.plan,
        period: row.period,
        kind: row.kind,
        invoiceNumber: row.invoice_number,
        at: row.at,
      }),
    );
  }
}

async function sendRenewalFailures(env: Env, mail: MailSetup, now: number): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT b.source_id, b.account_id, b.paid_until FROM billing b
      WHERE b.grace_until > ?1 AND b.paid_until <= ?1
        AND NOT EXISTS (SELECT 1 FROM billing_notices n WHERE n.account_id = b.account_id
                         AND n.key = 'failed:' || b.source_id || ':' || b.paid_until)`,
  )
    .bind(now)
    .all<{ source_id: string; account_id: string; paid_until: number }>();
  for (const row of results) {
    // Only the plan that sets the account's limit: a smaller one alongside it doesn't matter.
    const current = await currentPlan(env.DB, row.account_id, now);
    if (current?.sourceId !== row.source_id || current.graceUntil === null) continue;
    const { plan, graceUntil } = current;
    await notify(
      env,
      mail,
      row.account_id,
      `failed:${row.source_id}:${String(row.paid_until)}`,
      now,
      (to) => renewalFailedMail(to, plan, graceUntil),
    );
  }
}

async function sendEndingSoon(env: Env, mail: MailSetup, now: number): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT account_id FROM billing
      WHERE paid_until > ? AND paid_until <= ? AND grace_until IS NULL`,
  )
    .bind(now, now + ENDING_NOTICE_MS)
    .all<{ account_id: string }>();
  for (const { account_id: accountId } of results) {
    const current = await currentPlan(env.DB, accountId, now);
    if (!current || current.renews || current.paidUntil > now + ENDING_NOTICE_MS) continue;
    if ((await scheduledSubscriptions(env.DB, accountId, now)).length > 0) continue;
    const key = `ending:${current.sourceId}:${String(current.paidUntil)}`;
    const used = await storedBytesOf(env, accountId);
    if (used <= PLAN_STORAGE.free) continue;
    const { plan, paidUntil } = current;
    await notify(env, mail, accountId, key, now, (to) =>
      planEndingMail(to, plan, paidUntil, used, paidUntil + OVER_LIMIT_MS),
    );
  }
}

/** Starts the clock for accounts whose last plan has just ended while over the limit. */
async function startOverLimit(env: Env, mail: MailSetup | null, now: number): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT account_id, MAX(MAX(paid_until, COALESCE(grace_until, 0))) AS ended_at
       FROM billing GROUP BY account_id
     HAVING ended_at <= ?1 AND ended_at > ?2`,
  )
    .bind(now - ENDED_SETTLE_MS, now - ENDED_WINDOW_MS)
    .all<{ account_id: string; ended_at: number }>();
  for (const { account_id: accountId, ended_at: endedAt } of results) {
    // A plan set up to take over, or still charging, means the account isn't on Free.
    const live = await env.DB.prepare(
      `SELECT 1 AS yes FROM billing_subscriptions
        WHERE account_id = ? AND status IN ('authenticated', 'active', 'pending')`,
    )
      .bind(accountId)
      .first<{ yes: number }>();
    if (live) continue;
    const used = await storedBytesOf(env, accountId);
    if (used <= PLAN_STORAGE.free) continue;
    if (!(await claimNotice(env, accountId, `ended:${String(endedAt)}`, now))) continue;
    await env.DB.prepare(
      'INSERT INTO billing_over_limit (account_id, since) VALUES (?, ?) ON CONFLICT DO NOTHING',
    )
      .bind(accountId, endedAt)
      .run();
    if (!mail) continue;
    const last = await env.DB.prepare(
      `SELECT plan FROM billing WHERE account_id = ?
        ORDER BY MAX(paid_until, COALESCE(grace_until, 0)) DESC, storage_bytes DESC LIMIT 1`,
    )
      .bind(accountId)
      .first<{ plan: PaidPlanId }>();
    const to = await emailOf(env, accountId);
    if (last && to)
      await sendMail(mail, planEndedMail(to, last.plan, used, endedAt + OVER_LIMIT_MS));
  }
}

/**
 * Stops the clock for accounts back under their limit (by deleting, or paying again), and
 * warns the rest as the date nears.
 */
async function checkOverLimit(env: Env, mail: MailSetup | null, now: number): Promise<void> {
  const { results } = await env.DB.prepare('SELECT account_id, since FROM billing_over_limit').all<{
    account_id: string;
    since: number;
  }>();
  for (const { account_id: accountId, since } of results) {
    const [used, limit] = await Promise.all([
      storedBytesOf(env, accountId),
      storageLimit(env.DB, accountId, now),
    ]);
    if (used <= limit) {
      await env.DB.prepare('DELETE FROM billing_over_limit WHERE account_id = ?')
        .bind(accountId)
        .run();
      continue;
    }
    const deleteFrom = since + OVER_LIMIT_MS;
    if (now >= deleteFrom) {
      await deleteDue(env, mail, accountId, used - limit, since, now);
      continue;
    }
    const daysLeft = Math.ceil((deleteFrom - now) / DAY);
    const stage = [...WARN_DAYS_LEFT].reverse().find((days) => daysLeft <= days);
    if (!mail || stage === undefined || daysLeft <= 0) continue;
    await notify(env, mail, accountId, `warn${String(stage)}:${String(since)}`, now, (to) =>
      overLimitWarningMail(to, daysLeft, used, deleteFrom),
    );
  }
}

/**
 * Deletes the newest uploads of an account whose three months are up, at most once a day:
 * what's left over after one run (photos without owner links, or uploads into others'
 * libraries) can't shrink by trying again within the hour.
 */
async function deleteDue(
  env: Env,
  mail: MailSetup | null,
  accountId: string,
  excess: number,
  since: number,
  now: number,
): Promise<void> {
  const day = Math.floor((now - since - OVER_LIMIT_MS) / DAY);
  if (!(await claimNotice(env, accountId, `purge:${String(since)}:${String(day)}`, now))) return;
  const deleted = await deleteNewestUploads(env, accountId, excess);
  if (deleted.photos === 0) return;
  // Not logged with the account: only that a cleanup ran.
  console.warn('Billing: deleted the newest uploads of an account over its limit');
  if (!mail) return;
  const to = await emailOf(env, accountId);
  const left = await storedBytesOf(env, accountId);
  if (to) await sendMail(mail, uploadsDeletedMail(to, deleted.photos, deleted.bytes, left));
}

/** One run of the hourly billing check. Each part stands alone, so one failing skips no other. */
/**
 * One more email a week after an account on Free was first told its storage is full, if it
 * still is (src/storage-notices.ts). Each account gets it once.
 */
async function remindFull(env: Env, mail: MailSetup, now: number): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT n.account_id FROM billing_notices n
      WHERE n.key = ?1 AND n.sent_at <= ?2
        AND NOT EXISTS (SELECT 1 FROM billing_notices r
                         WHERE r.account_id = n.account_id AND r.key = ?3)`,
  )
    .bind(STORAGE_FULL_KEY, now - FULL_REMINDER_MS, STORAGE_FULL_REMINDER_KEY)
    .all<{ account_id: string }>();
  for (const { account_id: accountId } of results) {
    const [limit, used] = await Promise.all([
      storageLimit(env.DB, accountId, now),
      storedBytesOf(env, accountId),
    ]);
    if (limit !== PLAN_STORAGE.free || used < limit * FULL_FROM) {
      // Room again, or a plan now: nothing to say, and nothing more to check.
      await claimNotice(env, accountId, STORAGE_FULL_REMINDER_KEY, now);
      continue;
    }
    await notify(env, mail, accountId, STORAGE_FULL_REMINDER_KEY, now, (to) =>
      storageFullMail(to, true),
    );
  }
}

export async function runBillingSweep(env: Env, now: number): Promise<void> {
  const mail = mailSetup(env);
  const parts: Promise<void>[] = [
    startOverLimit(env, mail, now).then(() => checkOverLimit(env, mail, now)),
  ];
  if (mail) {
    parts.push(
      sendReceipts(env, mail, now),
      sendRenewalFailures(env, mail, now),
      sendEndingSoon(env, mail, now),
      remindFull(env, mail, now),
    );
  }
  const outcomes = await Promise.allSettled(parts);
  for (const outcome of outcomes) {
    if (outcome.status === 'rejected') {
      const error: unknown = outcome.reason;
      console.error('Billing check failed', error instanceof Error ? error.name : 'unknown');
    }
  }
}
