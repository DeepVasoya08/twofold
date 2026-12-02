import { randomBytes, toBase64Url } from '@arcafold/crypto/webcrypto';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PLAN_STORAGE, SPACE_HEADER } from '@arcafold/types';

import { PLANS_LINK, storageFullMail, storageNearlyFullMail, welcomeMail } from './billing-mail';
import { runBillingSweep } from './billing-sweep';
import type { Env } from './env';
import { storageNoticeFor } from './storage-notices';
import { createTestCounters } from './test/counters';
import type { TestCounters } from './test/counters';
import { createTestDb } from './test/d1';
import { Client, makeKeyring, newLoginKey } from './test/fixtures';
import { createTestR2 } from './test/r2';

/** Storage emails for accounts on Free (docs/billing.md, "Offering more storage"). */

const SECRET = 'test-email-secret-that-is-long-enough-1234';
const EMAIL = 'sam@example.com';
const GIB = PLAN_STORAGE.free;
const DAY = 24 * 60 * 60 * 1000;
const START = Date.UTC(2027, 0, 10);
const SIZE = 1100;

interface SentMail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

class TestMailbox {
  sent: SentMail[] = [];
  send(message: SentMail): Promise<{ messageId: string }> {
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
let sam: Client;
let samId: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(START);
  const db = createTestDb();
  sqlite = db.sqlite;
  counters = createTestCounters();
  mailbox = new TestMailbox();
  // Signed up with email off, so no code step; email is switched on afterwards.
  env = { DB: db.db, BLOBS: createTestR2().bucket, COUNTERS: counters.namespace };
  sam = new Client(env);
  const keyring = await makeKeyring([newLoginKey(), newLoginKey(), newLoginKey()]);
  await sam.request('POST', '/auth/signup', { email: EMAIL, name: 'Sam', keyring });
  sam.headers = { [SPACE_HEADER]: toBase64Url(randomBytes(16)) };
  samId = (sqlite.prepare('SELECT id FROM accounts').get() as { id: string }).id;
  sqlite.prepare('UPDATE accounts SET email_verified = 1').run();
  env.EMAIL = mailbox as unknown as SendEmail;
  env.EMAIL_CODE_SECRET = SECRET;
});

afterEach(() => {
  vi.useRealTimers();
});

/** Starts an upload of SIZE bytes; returns the status the server answers with. */
async function upload(): Promise<number> {
  const photo = {
    id: toBase64Url(randomBytes(16)),
    meta: toBase64Url(randomBytes(300)),
    thumbSize: 100,
    fullSize: SIZE - 100,
  };
  return (await sam.request('POST', '/space/photos', photo)).status;
}

describe('storage emails', () => {
  it('pick the moment: passing 80% on Free, or turned away when 90% full', () => {
    const at = (share: number) => Math.ceil(GIB * share);
    expect(storageNoticeFor(GIB, 10, { ok: true, stored: at(0.8) })).toBe('nearly-full');
    expect(storageNoticeFor(GIB, 10, { ok: true, stored: at(0.85) })).toBeNull();
    expect(storageNoticeFor(GIB, 10, { ok: true, stored: at(0.5) })).toBeNull();
    expect(storageNoticeFor(GIB, 10, { ok: false, stored: at(0.95) })).toBe('full');
    // A big upload turned away at half full isn't a full account.
    expect(storageNoticeFor(GIB, at(0.6), { ok: false, stored: at(0.5) })).toBeNull();
    // A paid plan finds more room on Plans, not by email.
    expect(storageNoticeFor(PLAN_STORAGE.plus, 10, { ok: false, stored: GIB * 50 })).toBeNull();
  });

  it('say once when an upload takes Free past 80%', async () => {
    counters.setStored(samId, Math.round(GIB * 0.8) - SIZE / 2);
    expect(await upload()).toBe(201);
    expect(await upload()).toBe(201);
    expect(mailbox.subjects()).toEqual(['You’ve used 80% of your Arcafold storage']);
    expect(mailbox.sent[0]?.to).toBe(EMAIL);
  });

  it('say once when photos are turned away, and remind a week later if still full', async () => {
    counters.setStored(samId, GIB - 10);
    expect(await upload()).toBe(413);
    expect(await upload()).toBe(413);
    expect(mailbox.subjects()).toEqual(['Your Arcafold storage is full']);

    await runBillingSweep(env, START + 6 * DAY);
    expect(mailbox.sent).toHaveLength(1);
    await runBillingSweep(env, START + 7 * DAY);
    await runBillingSweep(env, START + 8 * DAY);
    expect(mailbox.subjects()).toEqual([
      'Your Arcafold storage is full',
      'Your Arcafold storage is still full',
    ]);
  });

  it('skip the reminder once there’s room again', async () => {
    counters.setStored(samId, GIB - 10);
    expect(await upload()).toBe(413);
    counters.setStored(samId, Math.round(GIB * 0.3));
    await runBillingSweep(env, START + 8 * DAY);
    await runBillingSweep(env, START + 20 * DAY);
    expect(mailbox.subjects()).toEqual(['Your Arcafold storage is full']);
  });

  it('send nothing while email is off', async () => {
    delete env.EMAIL;
    counters.setStored(samId, GIB - 10);
    expect(await upload()).toBe(413);
    expect(sqlite.prepare('SELECT * FROM billing_notices').all()).toEqual([]);
  });

  it('point to Plans with a button, and never carry a sign-in link', () => {
    for (const mail of [
      welcomeMail(EMAIL, 'Sam'),
      storageNearlyFullMail(EMAIL, Math.round(GIB * 0.82)),
      storageFullMail(EMAIL, false),
    ]) {
      expect(mail.text).toContain(PLANS_LINK);
      expect(mail.html).toContain(`href="${PLANS_LINK}"`);
      expect(mail.text).not.toMatch(/token|unlock\?|login\?/i);
      expect(mail.text).toContain('₹119 a month');
    }
    expect(welcomeMail(EMAIL, 'Sam').text).toMatch(/^Hi Sam, your account is ready/);
    expect(welcomeMail(EMAIL, ' ').text).toMatch(/^Your account is ready/);
    expect(storageNearlyFullMail(EMAIL, Math.round(GIB * 0.82)).text).toContain(
      'using 0.8 GB of the Free plan’s 1 GB',
    );
  });
});
