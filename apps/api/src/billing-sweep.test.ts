import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';

import { PLAN_STORAGE } from '@arcafold/types';

import { OVER_LIMIT_MS, billingStatus } from './billing-db';
import { gigabytes, mailDate, rupees, uploadsDeletedMail } from './billing-mail';
import { runBillingSweep } from './billing-sweep';
import type { Env } from './env';
import { createTestCounters } from './test/counters';
import type { TestCounters } from './test/counters';
import { createTestDb } from './test/d1';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2027, 2, 1, 6);
const GIB = PLAN_STORAGE.free;
const ACCOUNT = 'acct_1';
const EMAIL = 'sam@example.com';
const SECRET = 'test-email-secret-that-is-long-enough-1234';

interface SentMail {
  to: string;
  subject: string;
  text: string;
}

class TestMailbox {
  sent: SentMail[] = [];
  failing = false;

  send(message: SentMail): Promise<{ messageId: string }> {
    if (this.failing) return Promise.reject(new Error('down'));
    this.sent.push(message);
    return Promise.resolve({ messageId: String(this.sent.length) });
  }

  subjects(): string[] {
    return this.sent.map((mail) => mail.subject);
  }
}

let env: Env;
let sqlite: DatabaseSync;
let counters: TestCounters;
let mailbox: TestMailbox;

beforeEach(() => {
  const db = createTestDb();
  sqlite = db.sqlite;
  counters = createTestCounters();
  mailbox = new TestMailbox();
  env = {
    DB: db.db,
    BLOBS: {} as R2Bucket,
    COUNTERS: counters.namespace,
    EMAIL: mailbox as unknown as SendEmail,
    EMAIL_CODE_SECRET: SECRET,
  };
  sqlite
    .prepare(
      `INSERT INTO accounts (id, email, name, keyring, created_at, email_verified)
       VALUES (?, ?, 'Sam', '{}', 0, 1)`,
    )
    .run(ACCOUNT, EMAIL);
});

/** A subscription and the plan time it paid for. */
function plan(options: {
  id?: string;
  plan?: 'plus' | 'pro' | 'max';
  status?: string;
  paidUntil: number;
  graceUntil?: number | null;
  startsAt?: number | null;
}) {
  const id = options.id ?? 'sub_A';
  const name = options.plan ?? 'plus';
  const status = options.status ?? 'active';
  sqlite
    .prepare(
      `INSERT INTO billing_subscriptions
         (id, account_id, plan, period, provider_plan_id, amount, status, created_at, updated_at,
          starts_at)
       VALUES (?, ?, ?, 'monthly', 'plan_X', 11900, ?, 0, 0, ?)`,
    )
    .run(id, ACCOUNT, name, status, options.startsAt ?? null);
  if (status === 'authenticated' && options.startsAt) return;
  sqlite
    .prepare(
      `INSERT INTO billing (source_id, account_id, plan, storage_bytes, paid_until, grace_until,
         updated_at) VALUES (?, ?, ?, ?, ?, ?, 0)`,
    )
    .run(id, ACCOUNT, name, PLAN_STORAGE[name], options.paidUntil, options.graceUntil ?? null);
}

function payment(id: string, options: { at?: number; status?: string; kind?: string } = {}) {
  sqlite
    .prepare(
      `INSERT INTO billing_payments (id, account_id, subscription_id, plan, period, amount,
         currency, status, at, invoice_number, kind)
       VALUES (?, ?, 'sub_A', 'pro', 'monthly', 17032, 'INR', ?, ?, ?, ?)`,
    )
    .run(
      id,
      ACCOUNT,
      options.status ?? 'paid',
      options.at ?? NOW - HOUR,
      options.status === 'failed' ? null : `ARC-2027-0000${id.slice(-1)}`,
      options.kind ?? 'plan',
    );
}

describe('billing mail formatting', () => {
  it('writes rupees, dates in India’s time and sizes like the app', () => {
    expect(rupees(11_900)).toBe('₹119');
    expect(rupees(17_032)).toBe('₹170.32');
    expect(rupees(2_473_900)).toBe('₹24,739');
    // 20:00 UTC on 1 March is already 2 March in India.
    expect(mailDate(Date.UTC(2027, 2, 1, 20))).toBe('2 Mar 2027');
    expect(gigabytes(3.42 * GIB)).toBe('3.4 GB');
    expect(gigabytes(48 * GIB)).toBe('48 GB');
  });
});

describe('the email after deleting', () => {
  it('says how much went, and whether uploads work again', () => {
    const under = uploadsDeletedMail(EMAIL, 12, 3 * GIB, GIB / 2);
    expect(under.subject).toBe('We deleted your newest Arcafold uploads');
    expect(under.text).toContain('your 12 photos uploaded most recently (3.0 GB)');
    expect(under.text).toContain('you can upload again');
    const still = uploadsDeletedMail(EMAIL, 1, GIB, 2 * GIB);
    expect(still.text).toContain('your 1 photo uploaded most recently');
    expect(still.text).toContain('still stores 2.0 GB');
  });
});

describe('receipts', () => {
  it('sends one receipt per paid payment, however often the check runs', async () => {
    plan({ paidUntil: NOW + 20 * DAY });
    payment('pay_1', { kind: 'upgrade' });
    await runBillingSweep(env, NOW);
    await runBillingSweep(env, NOW + HOUR);
    expect(mailbox.subjects()).toEqual(['Payment received: ₹170.32']);
    const [mail] = mailbox.sent;
    expect(mail?.to).toBe(EMAIL);
    expect(mail?.text).toContain('the upgrade to Arcafold Pro for the rest of your billing period');
    expect(mail?.text).toContain('Invoice: ARC-2027-00001');
  });

  it('sends none for failed or old payments', async () => {
    plan({ paidUntil: NOW + 20 * DAY });
    payment('pay_1', { status: 'failed' });
    payment('pay_2', { at: NOW - 5 * DAY });
    await runBillingSweep(env, NOW);
    expect(mailbox.sent).toEqual([]);
  });

  it('tries again next hour when the email can’t be sent', async () => {
    plan({ paidUntil: NOW + 20 * DAY });
    payment('pay_1');
    mailbox.failing = true;
    await runBillingSweep(env, NOW);
    mailbox.failing = false;
    await runBillingSweep(env, NOW + HOUR);
    expect(mailbox.subjects()).toEqual(['Payment received: ₹170.32']);
  });
});

describe('renewals that fail', () => {
  it('says once that the plan keeps working until its grace ends', async () => {
    plan({ status: 'pending', paidUntil: NOW - DAY, graceUntil: NOW + 6 * DAY });
    await runBillingSweep(env, NOW);
    await runBillingSweep(env, NOW + HOUR);
    expect(mailbox.subjects()).toEqual(['We couldn’t renew your Arcafold Plus plan']);
    expect(mailbox.sent[0]?.text).toContain(`until ${mailDate(NOW + 6 * DAY)}`);
  });
});

describe('a plan about to end', () => {
  it('warns a week ahead when the account is over 1 GB and nothing takes over', async () => {
    plan({ status: 'cancelled', paidUntil: NOW + 5 * DAY });
    counters.setStored(ACCOUNT, 30 * GIB);
    await runBillingSweep(env, NOW);
    await runBillingSweep(env, NOW + HOUR);
    expect(mailbox.subjects()).toEqual([
      `Your Arcafold Plus plan ends on ${mailDate(NOW + 5 * DAY)}`,
    ]);
    expect(mailbox.sent[0]?.text).toContain('You’re using 30 GB');
    expect(mailbox.sent[0]?.text).toContain(mailDate(NOW + 5 * DAY + OVER_LIMIT_MS));
  });

  it('stays quiet under 1 GB, for a plan that renews, or one with a plan set up after it', async () => {
    plan({ status: 'cancelled', paidUntil: NOW + 5 * DAY });
    counters.setStored(ACCOUNT, GIB / 2);
    await runBillingSweep(env, NOW);
    counters.setStored(ACCOUNT, 30 * GIB);
    plan({ id: 'sub_B', status: 'authenticated', paidUntil: 0, startsAt: NOW + 5 * DAY });
    await runBillingSweep(env, NOW + HOUR);
    sqlite.prepare('DELETE FROM billing_subscriptions WHERE id = ?').run('sub_B');
    sqlite.prepare(`UPDATE billing_subscriptions SET status = 'active'`).run();
    await runBillingSweep(env, NOW + 2 * HOUR);
    expect(mailbox.sent).toEqual([]);
  });
});

describe('after a plan ends over the limit', () => {
  const ended = NOW - 3 * HOUR;

  it('starts the three-month clock, says so once, and shows it in the status', async () => {
    plan({ status: 'cancelled', paidUntil: ended });
    counters.setStored(ACCOUNT, 12 * GIB);
    await runBillingSweep(env, NOW);
    await runBillingSweep(env, NOW + HOUR);
    expect(mailbox.subjects()).toEqual(['Your Arcafold Plus plan has ended']);
    expect(mailbox.sent[0]?.text).toContain(`on ${mailDate(ended + OVER_LIMIT_MS)}`);
    const status = await billingStatus(env.DB, ACCOUNT, NOW);
    expect(status.plan).toBe('free');
    expect(status.overLimit).toEqual({ since: ended, deleteFrom: ended + OVER_LIMIT_MS });
  });

  it('counts a total still held in the database from before the counters', async () => {
    plan({ status: 'cancelled', paidUntil: ended });
    counters.setStored(ACCOUNT, GIB / 2);
    sqlite.prepare('UPDATE accounts SET stored_bytes = ?').run(GIB);
    await runBillingSweep(env, NOW);
    expect((await billingStatus(env.DB, ACCOUNT, NOW)).overLimit).not.toBeNull();
  });

  it('leaves an account under 1 GB alone', async () => {
    plan({ status: 'cancelled', paidUntil: ended });
    counters.setStored(ACCOUNT, GIB);
    await runBillingSweep(env, NOW);
    expect(mailbox.sent).toEqual([]);
    expect((await billingStatus(env.DB, ACCOUNT, NOW)).overLimit).toBeNull();
  });

  it('waits a little after the end, and while a plan set up to take over is live', async () => {
    plan({ status: 'cancelled', paidUntil: NOW - HOUR });
    counters.setStored(ACCOUNT, 12 * GIB);
    await runBillingSweep(env, NOW);
    plan({ id: 'sub_B', status: 'authenticated', paidUntil: 0, startsAt: NOW - HOUR });
    await runBillingSweep(env, NOW + 2 * HOUR);
    expect(mailbox.sent).toEqual([]);
    expect((await billingStatus(env.DB, ACCOUNT, NOW)).overLimit).toBeNull();
  });

  it('warns two months, one month and a week before, once each', async () => {
    plan({ status: 'cancelled', paidUntil: ended });
    counters.setStored(ACCOUNT, 12 * GIB);
    const deleteFrom = ended + OVER_LIMIT_MS;
    for (const at of [
      NOW,
      NOW + 31 * DAY,
      NOW + 32 * DAY,
      NOW + 61 * DAY,
      NOW + 84 * DAY,
      NOW + 85 * DAY,
    ]) {
      await runBillingSweep(env, at);
    }
    expect(mailbox.subjects()).toEqual([
      'Your Arcafold Plus plan has ended',
      '2 months until your newest Arcafold uploads are deleted',
      '1 month until your newest Arcafold uploads are deleted',
      '6 days until your newest Arcafold uploads are deleted',
    ]);
    expect(mailbox.sent.at(-1)?.text).toContain(mailDate(deleteFrom));
  });

  it('sends only the latest warning after a gap', async () => {
    plan({ status: 'cancelled', paidUntil: ended });
    counters.setStored(ACCOUNT, 12 * GIB);
    await runBillingSweep(env, NOW);
    await runBillingSweep(env, NOW + 70 * DAY);
    expect(mailbox.subjects().slice(1)).toEqual([
      '20 days until your newest Arcafold uploads are deleted',
    ]);
  });

  it('stops the clock once the account is under 1 GB, or pays again', async () => {
    plan({ status: 'cancelled', paidUntil: ended });
    counters.setStored(ACCOUNT, 12 * GIB);
    await runBillingSweep(env, NOW);
    counters.setStored(ACCOUNT, GIB - 1);
    await runBillingSweep(env, NOW + HOUR);
    expect((await billingStatus(env.DB, ACCOUNT, NOW)).overLimit).toBeNull();

    sqlite
      .prepare('INSERT INTO billing_over_limit (account_id, since) VALUES (?, ?)')
      .run(ACCOUNT, ended);
    counters.setStored(ACCOUNT, 12 * GIB);
    plan({ id: 'sub_B', plan: 'pro', paidUntil: NOW + 30 * DAY });
    await runBillingSweep(env, NOW + 2 * HOUR);
    expect(sqlite.prepare('SELECT * FROM billing_over_limit').all()).toEqual([]);
    expect(mailbox.subjects()).toEqual(['Your Arcafold Plus plan has ended']);
  });

  it('keeps the clock without email until email is set up', async () => {
    env = { DB: env.DB, BLOBS: env.BLOBS, COUNTERS: env.COUNTERS };
    plan({ status: 'cancelled', paidUntil: ended });
    counters.setStored(ACCOUNT, 12 * GIB);
    payment('pay_1', { at: NOW - HOUR });
    await runBillingSweep(env, NOW);
    expect(mailbox.sent).toEqual([]);
    expect((await billingStatus(env.DB, ACCOUNT, NOW)).overLimit).not.toBeNull();
  });
});
