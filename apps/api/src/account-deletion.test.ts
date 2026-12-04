import { randomBytes, toBase64Url } from '@arcafold/crypto/webcrypto';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACCOUNT_CLOSING_ERROR, SPACE_CLOSING_ERROR, SPACE_HEADER } from '@arcafold/types';
import type {
  AccountResponse,
  DeleteAccountResponse,
  MembershipResponse,
  StampResponse,
} from '@arcafold/types';

import { DELETE_WAIT_MS, eraseDueAccounts } from './account-deletion';
import type { Env } from './env';
import { createTestCounters } from './test/counters';
import type { TestCounters } from './test/counters';
import { createTestDb } from './test/d1';
import { Client, makeKeyring, newLoginKey } from './test/fixtures';
import { createTestR2 } from './test/r2';
import type { TestR2 } from './test/r2';

/**
 * Deleting an account (docs/security.md#deleting-an-account): it waits 7 days, read-only and
 * recoverable, then the hourly check erases it and everything it owns. Sam deletes; Kim
 * shares with Sam and is shared with.
 */

const START = Date.UTC(2027, 0, 10);
const HOUR = 60 * 60 * 1000;

let env: Env;
let sqlite: DatabaseSync;
let counters: TestCounters;
let r2: TestR2;
let sam: Client;
let kim: Client;
let samKey: Uint8Array;
let samToken: string;
let samPrivate: string;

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

function using(client: Client, token: string): Client {
  client.headers = { [SPACE_HEADER]: token };
  return client;
}

async function upload(c: Client): Promise<string> {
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

/** Sam shares the main library with Kim, who may add photos. Returns Kim's token. */
async function shareWithKim(): Promise<string> {
  const token = newId();
  const member = { id: newId(), token, meta: toBase64Url(randomBytes(300)), access: 'edit' };
  expect((await using(sam, samToken).request('POST', '/space/members', member)).status).toBe(201);
  return token;
}

function deleteSam(extra: object = {}): Promise<Response> {
  return using(sam, samToken).request('DELETE', '/account', {
    loginKey: toBase64Url(samKey),
    spaces: [samToken, samPrivate],
    ...extra,
  });
}

const count = (table: string) =>
  (sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(START);
  const db = createTestDb();
  sqlite = db.sqlite;
  counters = createTestCounters();
  const storage = createTestR2();
  r2 = storage.r2;
  env = {
    DB: db.db,
    BLOBS: storage.bucket,
    COUNTERS: counters.namespace,
    OWNER_LINK_KEY: toBase64Url(randomBytes(32)),
  };
  samKey = newLoginKey();
  sam = await signUp('sam@example.com', samKey);
  kim = await signUp('kim@example.com');
  samToken = newId();
  samPrivate = newId();
  await upload(using(sam, samToken));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('deleting an account', () => {
  it('waits 7 days, read-only: it can look and download, and nothing else', async () => {
    const res = await deleteSam();
    expect(res.status).toBe(200);
    const { deleteAt } = await res.json<DeleteAccountResponse>();
    expect(deleteAt).toBe(START + DELETE_WAIT_MS);
    const me = await (await sam.request('GET', '/account')).json<AccountResponse>();
    expect(me.deleteAt).toBe(deleteAt);

    // Signing in still works, and so does reading.
    const login = await new Client(env).request('POST', '/auth/login', {
      email: 'sam@example.com',
      loginKey: toBase64Url(samKey),
    });
    expect(login.status).toBe(200);
    expect((await using(sam, samToken).request('GET', '/space/photos')).status).toBe(200);

    // Nothing changes: no uploads, no new name, no plan.
    const add = await using(sam, samToken).request('POST', '/space/photos', {
      id: newId(),
      meta: toBase64Url(randomBytes(300)),
      thumbSize: 100,
      fullSize: 1000,
    });
    expect(add.status).toBe(403);
    expect(await add.json()).toMatchObject({ code: ACCOUNT_CLOSING_ERROR });
    expect((await sam.request('PATCH', '/account', { name: 'Other' })).status).toBe(403);
    expect((await deleteSam()).status).toBe(403);
  });

  it('can be recovered, and then everything works again', async () => {
    await deleteSam();
    const res = await sam.request('POST', '/account/recover', {});
    expect(res.status).toBe(200);
    expect((await res.json<AccountResponse>()).deleteAt).toBeNull();
    expect(count('closing_spaces')).toBe(0);
    await upload(using(sam, samToken));
    await eraseDueAccounts(env, START + DELETE_WAIT_MS + HOUR);
    expect(count('accounts')).toBe(2);
  });

  it('is erased by the hourly check once the 7 days are up, private space included', async () => {
    await upload(using(sam, samPrivate));
    await deleteSam();
    await eraseDueAccounts(env, START + DELETE_WAIT_MS - HOUR);
    expect(count('accounts')).toBe(2);

    await eraseDueAccounts(env, START + DELETE_WAIT_MS);
    expect(count('accounts')).toBe(1);
    expect(count('photos')).toBe(0);
    expect(count('space_owners')).toBe(0);
    expect(count('closing_spaces')).toBe(0);
    expect(r2.objects.size).toBe(0);
    const login = await new Client(env).request('POST', '/auth/login', {
      email: 'sam@example.com',
      loginKey: toBase64Url(samKey),
    });
    expect(login.status).toBe(401);
  });

  it('stops members adding to what is about to go, and tells them when', async () => {
    const kimToken = await shareWithKim();
    await upload(using(kim, kimToken));
    const kimId = accountId('kim@example.com');
    expect(counters.stored(kimId)).toBe(1100);
    await deleteSam();

    const stamp = await (await kim.request('GET', '/space/stamp')).json<StampResponse>();
    expect(stamp.closesAt).toBe(START + DELETE_WAIT_MS);
    const membership = await (
      await kim.request('GET', '/space/membership')
    ).json<MembershipResponse>();
    expect(membership).toEqual({ access: 'edit', closesAt: START + DELETE_WAIT_MS });
    const add = await kim.request('POST', '/space/photos', {
      id: newId(),
      meta: toBase64Url(randomBytes(300)),
      thumbSize: 100,
      fullSize: 1000,
    });
    expect(add.status).toBe(403);
    expect(await add.json()).toMatchObject({ code: SPACE_CLOSING_ERROR });

    // Erased: Kim gets back the storage of what Kim had added.
    await eraseDueAccounts(env, START + DELETE_WAIT_MS);
    expect(counters.stored(kimId)).toBe(0);
    // Kim is no longer a member there, as after being removed.
    expect((await kim.request('GET', '/space/membership')).status).toBe(400);
  });

  it('hands what it added to someone else’s library to that library’s owner', async () => {
    const kimSpace = newId();
    await upload(using(kim, kimSpace));
    const samMember = newId();
    const member = {
      id: newId(),
      token: samMember,
      meta: toBase64Url(randomBytes(300)),
      access: 'edit',
    };
    expect((await kim.request('POST', '/space/members', member)).status).toBe(201);
    const samsPhoto = await upload(using(sam, samMember));
    expect(count('photos')).toBe(3);
    const kimId = accountId('kim@example.com');
    expect(counters.stored(kimId)).toBe(1100);

    await deleteSam({ joined: [samMember] });
    await eraseDueAccounts(env, START + DELETE_WAIT_MS);
    // Kim's library keeps both photos, Sam's among them, and now pays for both.
    expect(count('photos')).toBe(2);
    expect(count('members')).toBe(0);
    expect(counters.stored(kimId)).toBe(2200);

    // Deleting it gives its storage back to Kim, as with Kim's own photos.
    const gone = await using(kim, kimSpace).request('DELETE', `/space/photos/${samsPhoto}`, {});
    expect(gone.status).toBe(204);
    expect(counters.stored(kimId)).toBe(1100);
  });

  it('says so in the membership of a library that isn’t closing', async () => {
    const kimToken = await shareWithKim();
    const membership = await (
      await using(kim, kimToken).request('GET', '/space/membership')
    ).json<MembershipResponse>();
    expect(membership).toEqual({ access: 'edit' });
  });
});
