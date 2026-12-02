import { openOwnerLink, ownerLinkKey, randomBytes, toBase64Url } from '@arcafold/crypto/webcrypto';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEY_SIZES, PLAN_STORAGE, SPACE_HEADER } from '@arcafold/types';
import type { AccountResponse } from '@arcafold/types';

import { OVER_LIMIT_MS } from './billing-db';
import { runBillingSweep } from './billing-sweep';
import type { Env } from './env';
import { deleteNewestUploads, newestUntil } from './over-limit-delete';
import type { OwnUpload } from './owner-links';
import { createTestCounters } from './test/counters';
import type { TestCounters } from './test/counters';
import { createTestDb } from './test/d1';
import { Client, makeKeyring, newLoginKey } from './test/fixtures';
import { createTestR2 } from './test/r2';
import type { TestR2 } from './test/r2';

/**
 * Owner links (docs/security.md#owner-links) and deleting an account's newest uploads with
 * them (docs/billing.md, "After a plan ends"). Sam owns a library and shares it with Kim.
 */

const LINK_KEY = toBase64Url(randomBytes(32));
const DAY = 24 * 60 * 60 * 1000;
const SIZE = 1100;
const START = Date.UTC(2027, 0, 10);

let env: Env;
let sqlite: DatabaseSync;
let counters: TestCounters;
let r2: TestR2;
let sam: Client;
let kim: Client;
let samToken: string;
let clock = START;
let samLoginKey: Uint8Array;

const newId = () => toBase64Url(randomBytes(16));

async function signUp(email: string, loginKey = newLoginKey()): Promise<Client> {
  const client = new Client(env);
  const keyring = await makeKeyring([loginKey, newLoginKey(), newLoginKey()]);
  await client.request('POST', '/auth/signup', { email, name: 'Someone', keyring });
  return client;
}

function accountId(email: string): string {
  const row = sqlite.prepare('SELECT id FROM accounts WHERE email = ?').get(email) as {
    id: string;
  };
  return row.id;
}

/** Uploads a finished photo through `c`, a minute after the last one. */
async function upload(c: Client): Promise<string> {
  clock += 60_000;
  vi.setSystemTime(clock);
  const id = newId();
  const photo = { id, meta: toBase64Url(randomBytes(300)), thumbSize: 100, fullSize: 1000 };
  expect((await c.request('POST', '/space/photos', photo)).status).toBe(201);
  for (const [part, size] of [
    ['thumb', 100],
    ['full', 1000],
  ] as const) {
    const res = await c.send('PUT', `/space/photos/${id}/${part}`, randomBytes(size), {
      'content-type': 'application/octet-stream',
      'content-length': String(size),
    });
    expect(res.status).toBe(200);
  }
  return id;
}

const photoIds = () =>
  (sqlite.prepare('SELECT id FROM photos ORDER BY id').all() as { id: string }[]).map(
    (row) => row.id,
  );

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  clock = START;
  vi.setSystemTime(clock);
  const db = createTestDb();
  sqlite = db.sqlite;
  counters = createTestCounters();
  const storage = createTestR2();
  r2 = storage.r2;
  env = {
    DB: db.db,
    BLOBS: storage.bucket,
    COUNTERS: counters.namespace,
    OWNER_LINK_KEY: LINK_KEY,
  };
  samLoginKey = newLoginKey();
  sam = await signUp('sam@example.com', samLoginKey);
  kim = await signUp('kim@example.com');
  samToken = newId();
  sam.headers = { [SPACE_HEADER]: samToken };
});

afterEach(() => {
  vi.useRealTimers();
});

async function shareWithKim(): Promise<void> {
  const token = newId();
  const member = { id: newId(), token, meta: toBase64Url(randomBytes(300)), access: 'edit' };
  expect((await sam.request('POST', '/space/members', member)).status).toBe(201);
  kim.headers = { [SPACE_HEADER]: token };
}

describe('owner links', () => {
  it('link a space to its owner, sealed, the first time its own token is used', async () => {
    await upload(sam);
    const rows = sqlite.prepare('SELECT space, sealed FROM space_owners').all() as {
      space: string;
      sealed: string;
    }[];
    expect(rows).toHaveLength(1);
    const sealed = rows[0]?.sealed ?? '';
    const samId = accountId('sam@example.com');
    expect(sealed).not.toContain(samId);
    const key = await ownerLinkKey(LINK_KEY);
    if (!key) throw new Error('no key');
    expect(await openOwnerLink(key, 'space owner', sealed)).toBe(samId);
  });

  it('seal each photo’s uploader: the owner’s for Sam’s, Kim’s for Kim’s', async () => {
    await shareWithKim();
    await upload(sam);
    await upload(kim);
    const key = await ownerLinkKey(LINK_KEY);
    if (!key) throw new Error('no key');
    const rows = sqlite.prepare('SELECT blob, uploader FROM photos').all() as {
      blob: string;
      uploader: string;
    }[];
    const uploaders = await Promise.all(
      rows.map(async (row) => {
        const opened = await openOwnerLink(key, `photo:${row.blob}`, row.uploader);
        return (JSON.parse(opened ?? '{}') as { a?: string }).a;
      }),
    );
    expect(uploaders.sort()).toEqual(
      [accountId('sam@example.com'), accountId('kim@example.com')].sort(),
    );
    // A member's token never links the space to the member.
    expect(sqlite.prepare('SELECT * FROM space_owners').all()).toHaveLength(1);
  });

  it('are left out without a key', async () => {
    delete env.OWNER_LINK_KEY;
    await upload(sam);
    expect(sqlite.prepare('SELECT * FROM space_owners').all()).toEqual([]);
    expect(sqlite.prepare('SELECT uploader FROM photos').all()).toEqual([{ uploader: null }]);
  });

  it('go when the space is wiped', async () => {
    await upload(sam);
    expect((await sam.request('DELETE', '/space', {})).status).toBe(204);
    expect(sqlite.prepare('SELECT * FROM space_owners').all()).toEqual([]);
  });
});

describe('deleting the newest uploads', () => {
  it('chooses newest first until the excess is covered', () => {
    const upload = (id: string, uploadedAt: number, size = 10): OwnUpload => ({
      space: 's',
      id,
      blob: id,
      size,
      refundTag: null,
      uploadedAt,
    });
    const all = [upload('a', 1), upload('b', 3), upload('c', 2)];
    expect(newestUntil(all, 15).map((u) => u.id)).toEqual(['b', 'c']);
    expect(newestUntil(all, 10).map((u) => u.id)).toEqual(['b']);
    expect(newestUntil(all, 0)).toEqual([]);
    expect(newestUntil(all, 1000).map((u) => u.id)).toEqual(['b', 'c', 'a']);
  });

  it('takes only the account’s own uploads in its own spaces, and gives the storage back', async () => {
    await shareWithKim();
    const first = await upload(sam);
    const kims = await upload(kim);
    const second = await upload(sam);
    const third = await upload(sam);
    const samId = accountId('sam@example.com');
    const before = counters.stored(samId);
    const deleted = await deleteNewestUploads(env, samId, SIZE + 1);
    expect(deleted).toEqual({ photos: 2, bytes: 2 * SIZE });
    expect(photoIds()).toEqual([first, kims].sort());
    expect(photoIds()).not.toContain(second);
    expect(photoIds()).not.toContain(third);
    expect(counters.stored(samId)).toBe(before - 2 * SIZE);
    // Their files are gone too.
    const blobs = (sqlite.prepare('SELECT blob FROM photos').all() as { blob: string }[]).map(
      (row) => row.blob,
    );
    expect([...r2.objects.keys()].every((key) => blobs.some((blob) => key.includes(blob)))).toBe(
      true,
    );
  });

  it('never takes what the account added to someone else’s library', async () => {
    await shareWithKim();
    await upload(kim);
    const kimId = accountId('kim@example.com');
    expect(await deleteNewestUploads(env, kimId, SIZE)).toEqual({ photos: 0, bytes: 0 });
    expect(photoIds()).toHaveLength(1);
  });

  it('still finds the photos after a new main password moves the library', async () => {
    await upload(sam);
    const account = await (await sam.request('GET', '/account')).json<AccountResponse>();
    const slot = () => toBase64Url(randomBytes(KEY_SIZES.slot));
    const to = newId();
    const res = await sam.request('PUT', '/account/keyring', {
      loginKey: toBase64Url(samLoginKey),
      version: account.version,
      keyring: { ...account.keyring, slots: [slot(), slot(), account.keyring.slots[2]] },
      move: { from: samToken, to },
    });
    expect(res.status).toBe(200);
    expect(sqlite.prepare('SELECT * FROM space_owners').all()).toHaveLength(1);
    const samId = accountId('sam@example.com');
    expect(await deleteNewestUploads(env, samId, SIZE)).toEqual({ photos: 1, bytes: SIZE });
  });

  it('can’t take photos from before owner links', async () => {
    delete env.OWNER_LINK_KEY;
    await upload(sam);
    env.OWNER_LINK_KEY = LINK_KEY;
    const samId = accountId('sam@example.com');
    expect(await deleteNewestUploads(env, samId, SIZE)).toEqual({ photos: 0, bytes: 0 });
  });

  it('runs from the hourly check once the three months are up, at most once a day', async () => {
    const old = await upload(sam);
    const newest = await upload(sam);
    const samId = accountId('sam@example.com');
    const free = PLAN_STORAGE.free;
    // Stands in for a gigabyte of earlier uploads, so the account is just over Free.
    counters.setStored(samId, free + 10);
    const since = clock - OVER_LIMIT_MS + DAY;
    sqlite
      .prepare('INSERT INTO billing_over_limit (account_id, since) VALUES (?, ?)')
      .run(samId, since);
    await runBillingSweep(env, clock);
    expect(photoIds()).toHaveLength(2);
    await runBillingSweep(env, since + OVER_LIMIT_MS);
    expect(photoIds()).toEqual([old]);
    expect(photoIds()).not.toContain(newest);
    expect(counters.stored(samId)).toBe(free + 10 - SIZE);
    // Under the limit now, so the clock stops at the next check.
    await runBillingSweep(env, since + OVER_LIMIT_MS + 60 * 60 * 1000);
    expect(sqlite.prepare('SELECT * FROM billing_over_limit').all()).toEqual([]);
  });
});
