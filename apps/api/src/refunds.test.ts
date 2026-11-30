import {
  fromBase64Url,
  openRefundKey,
  randomBytes,
  refundTagger,
  sha256,
  toBase64Url,
} from '@arcafold/crypto/webcrypto';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';

import { KEY_SIZES, SPACE_HEADER } from '@arcafold/types';
import type { AccountResponse, ClaimRefundsResponse, StampResponse } from '@arcafold/types';

import type { Env } from './env';
import { PENDING_TTL_MS, REFUND_SCAN } from './routes/space';
import { createTestCounters } from './test/counters';
import type { TestCounters } from './test/counters';
import { createTestDb } from './test/d1';
import { Client, makeKeyring, newLoginKey } from './test/fixtures';
import { createTestR2 } from './test/r2';

/**
 * Who gets a deleted photo's storage back (docs/security.md#who-gets-storage-back): Sam owns
 * the space, and Kim and Lee are each given it to edit, all with accounts of their own.
 */
let env: Env;
let sqlite: DatabaseSync;
let counters: TestCounters;
let sam: Client;
let kim: Client;
let lee: Client;
let samToken: string;
const emails = new Map<Client, string>();
const loginKeys = new Map<Client, Uint8Array>();
const memberIds = new Map<Client, string>();

const newId = () => toBase64Url(randomBytes(16));
const newMeta = () => toBase64Url(randomBytes(300));
/** Every photo here is a 100-byte preview and a 1000-byte file. */
const SIZE = 1100;

async function signUp(email: string): Promise<Client> {
  const client = new Client(env);
  const loginKey = newLoginKey();
  const keyring = await makeKeyring([loginKey, newLoginKey(), newLoginKey()]);
  await client.request('POST', '/auth/signup', { email, name: 'Someone', keyring });
  emails.set(client, email);
  loginKeys.set(client, loginKey);
  return client;
}

function useSpace(c: Client, token: string): void {
  c.headers = { [SPACE_HEADER]: token };
}

/** Gives `c` its own token to the space, to edit the whole library unless `extra` says. */
async function share(c: Client, extra: object = { access: 'edit' }): Promise<void> {
  const token = toBase64Url(randomBytes(16));
  const id = newId();
  const member = { id, token, meta: newMeta(), ...extra };
  expect((await sam.request('POST', '/space/members', member)).status).toBe(201);
  memberIds.set(c, id);
  useSpace(c, token);
}

/** The bytes the account `c` is signed in to holds. */
function stored(c: Client): number {
  const row = sqlite.prepare('SELECT id FROM accounts WHERE email = ?').get(emails.get(c) ?? '');
  return counters.stored((row as { id: string }).id);
}

/** Uploads a photo through `c`, leaving it unfinished if `finish` is false. */
async function upload(c: Client, { finish = true, id = newId() } = {}) {
  const photo = { id, meta: newMeta(), thumbSize: 100, fullSize: 1000 };
  expect((await c.request('POST', '/space/photos', photo)).status).toBe(201);
  if (!finish) return photo;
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
  return photo;
}

async function remove(c: Client, id: string): Promise<void> {
  expect((await c.request('DELETE', `/space/photos/${id}`, {})).status).toBe(204);
}

async function claim(c: Client, after?: string): Promise<ClaimRefundsResponse> {
  const res = await c.request('POST', '/space/refunds', after === undefined ? {} : { after });
  expect(res.status).toBe(200);
  return res.json<ClaimRefundsResponse>();
}

const refunds = () => sqlite.prepare('SELECT id, size FROM refunds ORDER BY id').all();

const tagOf = (id: string) =>
  (
    sqlite.prepare('SELECT refund_tag FROM photos WHERE id = ?').get(id) as {
      refund_tag: string | null;
    }
  ).refund_tag;

/**
 * Changes Sam's keyring as a new main password or recovery key does, moving the space from
 * `from` to `to` (Sam's library to a new token, by default). Sam's requests go on with the
 * token they had; returns the new one.
 */
async function moveLibrary(from = samToken, to = newId()): Promise<string> {
  const account = await (await sam.request('GET', '/account')).json<AccountResponse>();
  const slot = () => toBase64Url(randomBytes(KEY_SIZES.slot));
  const res = await sam.request('PUT', '/account/keyring', {
    loginKey: toBase64Url(loginKeys.get(sam) ?? new Uint8Array()),
    version: account.version,
    keyring: { ...account.keyring, slots: [slot(), slot(), account.keyring.slots[2]] },
    move: { from, to },
  });
  expect(res.status).toBe(200);
  return to;
}

beforeEach(async () => {
  const db = createTestDb();
  sqlite = db.sqlite;
  counters = createTestCounters();
  emails.clear();
  loginKeys.clear();
  env = { DB: db.db, BLOBS: createTestR2().bucket, COUNTERS: counters.namespace };
  sam = await signUp('sam@example.com');
  kim = await signUp('kim@example.com');
  lee = await signUp('lee@example.com');
  samToken = toBase64Url(randomBytes(16));
  useSpace(sam, samToken);
  memberIds.clear();
  await share(kim);
  await share(lee);
});

describe('a deleted photo’s storage', () => {
  it('goes straight back to whoever uploaded it when they delete it', async () => {
    const mine = await upload(sam);
    const theirs = await upload(kim);
    expect([stored(sam), stored(kim)]).toEqual([SIZE, SIZE]);
    await remove(sam, mine.id);
    await remove(kim, theirs.id);
    expect([stored(sam), stored(kim)]).toEqual([0, 0]);
    expect(refunds()).toEqual([]);
  });

  it('waits for the member who uploaded it when the owner deletes it, and goes to them once', async () => {
    const photo = await upload(kim);
    // Sam has storage of their own, which the deleted photo's must not come out of.
    await upload(sam);
    await remove(sam, photo.id);
    expect([stored(sam), stored(kim)]).toEqual([SIZE, SIZE]);
    expect(refunds()).toEqual([{ id: photo.id, size: SIZE }]);
    // Nobody else's claim takes it.
    expect(await claim(sam)).toEqual({ next: null });
    expect(await claim(lee)).toEqual({ next: null });
    expect([stored(sam), stored(lee)]).toEqual([SIZE, 0]);
    expect(refunds()).toHaveLength(1);
    expect(await claim(kim)).toEqual({ next: null });
    expect(stored(kim)).toBe(0);
    expect(refunds()).toEqual([]);
  });

  it('waits for the owner when a member deletes the owner’s photo', async () => {
    const photo = await upload(sam);
    await upload(kim);
    await remove(kim, photo.id);
    expect([stored(sam), stored(kim)]).toEqual([SIZE, SIZE]);
    await claim(kim);
    expect(stored(kim)).toBe(SIZE);
    await claim(sam);
    expect(stored(sam)).toBe(0);
  });

  it('waits for another member who uploaded it when a member deletes it', async () => {
    const photo = await upload(lee);
    await upload(kim);
    await remove(kim, photo.id);
    await claim(kim);
    await claim(sam);
    expect([stored(kim), stored(sam), stored(lee)]).toEqual([SIZE, 0, SIZE]);
    await claim(lee);
    expect(stored(lee)).toBe(0);
  });

  it('waits for someone given one album to add to it', async () => {
    const album = newId();
    expect(
      (await sam.request('POST', '/space/albums', { id: album, meta: newMeta() })).status,
    ).toBe(201);
    const shared = await sam.request('PUT', `/space/albums/${album}/shared`, { meta: newMeta() });
    expect(shared.status).toBe(204);
    await share(lee, { access: 'edit', album });
    const photo = await upload(lee);
    await remove(sam, photo.id);
    expect(stored(lee)).toBe(SIZE);
    await claim(lee);
    expect(stored(lee)).toBe(0);
  });

  it('still goes back to a member who may only view now', async () => {
    const photo = await upload(kim);
    const res = await sam.request('PUT', `/space/members/${memberIds.get(kim) ?? ''}`, {
      access: 'view',
    });
    expect(res.status).toBe(204);
    await remove(sam, photo.id);
    await claim(kim);
    expect(stored(kim)).toBe(0);
  });

  it('is the owner’s for a phone’s backup, before and after the owner seals it again', async () => {
    const uploadToken = toBase64Url(randomBytes(16));
    const added = await sam.request('POST', '/space/upload-tokens', {
      id: newId(),
      token: uploadToken,
    });
    expect(added.status).toBe(201);
    // The phone backing up is Sam's own session, with the upload-only token.
    const phone = new Client(env);
    phone.cookie = sam.cookie;
    useSpace(phone, uploadToken);
    const [first, second, third] = [await upload(phone), await upload(phone), await upload(phone)];
    expect(stored(sam)).toBe(3 * SIZE);
    expect(tagOf(first.id)).toBeNull();

    // A member deleting one before Sam's device seals it again: it waits for Sam.
    await remove(kim, first.id);
    await claim(kim);
    expect(stored(kim)).toBe(0);
    await claim(sam);
    expect(stored(sam)).toBe(2 * SIZE);

    // Sealing one again tags it as Sam's; a member sealing one again doesn't tag it.
    expect(
      (await sam.request('PUT', `/space/photos/${second.id}`, { meta: newMeta() })).status,
    ).toBe(204);
    expect(tagOf(second.id)).not.toBeNull();
    expect(
      (await kim.request('PUT', `/space/photos/${third.id}`, { meta: newMeta() })).status,
    ).toBe(204);
    expect(tagOf(third.id)).toBeNull();
    // Both are still Sam's.
    await remove(kim, second.id);
    await remove(kim, third.id);
    await claim(kim);
    await claim(lee);
    expect([stored(kim), stored(lee)]).toEqual([0, 0]);
    await claim(sam);
    expect(stored(sam)).toBe(0);
  });

  it('of an upload someone abandoned waits for them when another upload clears it', async () => {
    const theirs = await upload(kim, { finish: false });
    const mine = await upload(sam, { finish: false });
    sqlite
      .prepare('UPDATE photos SET pending_since = ? WHERE id IN (?, ?)')
      .run(Date.now() - PENDING_TTL_MS - 1, theirs.id, mine.id);
    // Sam's next upload clears both: Sam's own comes straight back, Kim's waits for Kim.
    await upload(sam);
    expect(
      sqlite.prepare('SELECT id FROM photos WHERE id IN (?, ?)').all(theirs.id, mine.id),
    ).toEqual([]);
    expect(stored(sam)).toBe(SIZE);
    expect(refunds()).toEqual([{ id: theirs.id, size: SIZE }]);
    await claim(kim);
    expect(stored(kim)).toBe(0);
  });

  it('adds up when a photo started again under the same id is deleted again', async () => {
    const first = await upload(kim);
    await remove(sam, first.id);
    await upload(kim, { id: first.id });
    await remove(sam, first.id);
    expect(refunds()).toEqual([{ id: first.id, size: 2 * SIZE }]);
    expect(stored(kim)).toBe(2 * SIZE);
    await claim(kim);
    expect(stored(kim)).toBe(0);
    expect(refunds()).toEqual([]);
  });

  it('goes back once, however many claims run at once', async () => {
    const photos = [await upload(kim), await upload(kim), await upload(kim)];
    await remove(sam, photos[0]?.id ?? '');
    await remove(sam, photos[1]?.id ?? '');
    await Promise.all(Array.from({ length: 5 }, () => claim(kim)));
    expect(stored(kim)).toBe(SIZE);
    expect(refunds()).toEqual([]);
  });

  it('goes back once when the uploader and someone else delete it at once', async () => {
    await upload(kim);
    const photo = await upload(kim);
    await Promise.all([
      kim.request('DELETE', `/space/photos/${photo.id}`, {}),
      sam.request('DELETE', `/space/photos/${photo.id}`, {}),
    ]);
    await claim(kim);
    expect(stored(kim)).toBe(SIZE);
    expect(refunds()).toEqual([]);
  });

  it('is found however many refunds the space has, a page at a time', async () => {
    // Others' refunds that sort before Kim's.
    const insert = sqlite.prepare('INSERT INTO refunds (space, id, tag, size) VALUES (?, ?, ?, ?)');
    const space = toBase64Url(await sha256(fromBase64Url(samToken) ?? new Uint8Array()));
    for (let index = 0; index < REFUND_SCAN; index += 1) {
      insert.run(space, `-${newId().slice(1)}`, toBase64Url(randomBytes(32)), SIZE);
    }
    await upload(kim);
    const photo = await upload(kim, { id: `z${newId().slice(1)}` });
    await remove(sam, photo.id);
    const first = await claim(kim);
    expect(first.next).not.toBeNull();
    expect(stored(kim)).toBe(2 * SIZE);
    expect(await claim(kim, first.next ?? '')).toEqual({ next: null });
    expect(stored(kim)).toBe(SIZE);
  });

  it('keeps nothing that says who uploaded which photo', async () => {
    await upload(sam);
    await upload(sam);
    await upload(kim);
    const tags = (
      sqlite.prepare('SELECT refund_tag FROM photos').all() as {
        refund_tag: string | null;
      }[]
    ).map((row) => row.refund_tag);
    // Every photo has a tag of its own, even two from the same uploader.
    expect(new Set(tags).size).toBe(3);
    expect(tags).not.toContain(null);
    // And none is what the database keeps of anyone's token.
    const kept = [
      ...(sqlite.prepare('SELECT DISTINCT space FROM photos').all() as { space: string }[]).map(
        (row) => row.space,
      ),
      ...(sqlite.prepare('SELECT token_hash FROM members').all() as { token_hash: string }[]).map(
        (row) => row.token_hash,
      ),
    ];
    expect(kept).toHaveLength(3);
    for (const tag of tags) expect(kept).not.toContain(tag);
  });

  it('comes back without changing anything anyone sees', async () => {
    const photo = await upload(kim);
    await remove(sam, photo.id);
    const stamp = async () =>
      (await (await sam.request('GET', '/space/stamp')).json<StampResponse>()).stamp;
    const before = await stamp();
    await claim(kim);
    expect(stored(kim)).toBe(0);
    expect(await stamp()).toBe(before);
  });

  it('is claimed with no more than an empty body or a cursor', async () => {
    for (const body of [{ after: 'x' }, { after: newId(), more: true }, { refunds: [] }]) {
      expect((await kim.request('POST', '/space/refunds', body)).status).toBe(400);
    }
  });
});

describe('after a new password or recovery key moves the library', () => {
  it('still goes straight back to the owner, for photos from before the move and after', async () => {
    const before = await upload(sam);
    useSpace(sam, await moveLibrary());
    const after = await upload(sam);
    expect(stored(sam)).toBe(2 * SIZE);
    await remove(sam, before.id);
    await remove(sam, after.id);
    expect(stored(sam)).toBe(0);
    expect(refunds()).toEqual([]);
  });

  it('still waits for the owner when a member deletes the owner’s photo, before or after', async () => {
    const [deletedBefore, deletedAfter] = [await upload(sam), await upload(sam)];
    await remove(kim, deletedBefore.id);
    useSpace(sam, await moveLibrary());
    await remove(kim, deletedAfter.id);
    await claim(kim);
    expect(stored(kim)).toBe(0);
    expect(refunds()).toHaveLength(2);
    await claim(sam);
    expect(stored(sam)).toBe(0);
    expect(refunds()).toEqual([]);
  });

  it('still waits for a member when the owner deletes what the member uploaded', async () => {
    const theirs = await upload(kim);
    useSpace(sam, await moveLibrary());
    await remove(sam, theirs.id);
    await claim(sam);
    expect(refunds()).toHaveLength(1);
    await claim(kim);
    expect(stored(kim)).toBe(0);
    expect(refunds()).toEqual([]);
  });

  it('keeps tagging the owner’s uploads as the first token did, through every move', async () => {
    const tagFor = await refundTagger(fromBase64Url(samToken) ?? new Uint8Array());
    const photos = [await upload(sam)];
    let token = samToken;
    for (let move = 0; move < 2; move += 1) {
      token = await moveLibrary(token);
      useSpace(sam, token);
      photos.push(await upload(sam));
    }
    for (const photo of photos) expect(tagOf(photo.id)).toBe(await tagFor(photo.id));
    for (const photo of photos) await remove(sam, photo.id);
    expect(stored(sam)).toBe(0);
    expect(refunds()).toEqual([]);
  });

  it('takes a phone’s backup as the owner’s when sealed again after the move', async () => {
    for (const taggedBefore of [true, false]) {
      const uploadToken = toBase64Url(randomBytes(16));
      const added = await sam.request('POST', '/space/upload-tokens', {
        id: newId(),
        token: uploadToken,
      });
      expect(added.status).toBe(201);
      const phone = new Client(env);
      phone.cookie = sam.cookie;
      useSpace(phone, uploadToken);
      const kept = taggedBefore ? [await upload(sam)] : [];
      const backedUp = await upload(phone);
      const before = samToken;
      samToken = await moveLibrary();
      useSpace(sam, samToken);
      const sealed = await sam.request('PUT', `/space/photos/${backedUp.id}`, { meta: newMeta() });
      expect(sealed.status).toBe(204);
      // With something tagged when it moved, the library kept its first token as the key;
      // with nothing, the new token is the key from then on.
      const key = taggedBefore ? before : samToken;
      const tagFor = await refundTagger(fromBase64Url(key) ?? new Uint8Array());
      expect(tagOf(backedUp.id)).toBe(await tagFor(backedUp.id));
      await remove(kim, backedUp.id);
      await claim(sam);
      expect(stored(sam)).toBe(kept.length * SIZE);
      for (const photo of kept) await remove(sam, photo.id);
      expect(stored(sam)).toBe(0);
    }
  });

  it('is left alone by a change that names two fresh tokens, as when the library stays put', async () => {
    const photo = await upload(sam);
    await moveLibrary(newId(), newId());
    // Which leaves no key behind, so it can't be told from a move that way.
    expect(sqlite.prepare('SELECT space FROM refund_keys').all()).toEqual([]);
    await remove(sam, photo.id);
    expect(stored(sam)).toBe(0);
    expect(refunds()).toEqual([]);
  });

  it('keeps the first token only sealed, for the library’s current token to open', async () => {
    await upload(sam);
    const token = await moveLibrary();
    const rows = sqlite.prepare('SELECT space, sealed FROM refund_keys').all() as {
      space: string;
      sealed: string;
    }[];
    const tag = toBase64Url(await sha256(fromBase64Url(token) ?? new Uint8Array()));
    expect(rows.map((row) => row.space)).toEqual([tag]);
    const sealed = rows[0]?.sealed ?? '';
    expect(sealed).not.toContain(samToken);
    const first = fromBase64Url(samToken) ?? new Uint8Array();
    expect(await openRefundKey(fromBase64Url(token) ?? new Uint8Array(), sealed)).toEqual(first);
    expect(await openRefundKey(first, sealed)).toBeNull();
  });
});

describe('wiping a space', () => {
  it('gives the owner back their photos and refunds, and keeps no refunds', async () => {
    await upload(sam);
    await upload(kim);
    const samsDeletedByKim = await upload(sam);
    await remove(kim, samsDeletedByKim.id);
    const kimsDeletedBySam = await upload(kim);
    await remove(sam, kimsDeletedBySam.id);
    // Sam also has a photo in another space, which must stay counted.
    const other = new Client(env);
    other.cookie = sam.cookie;
    useSpace(other, toBase64Url(randomBytes(16)));
    await upload(other);
    expect(stored(sam)).toBe(3 * SIZE);

    expect((await sam.request('DELETE', '/space', {})).status).toBe(204);
    expect(stored(sam)).toBe(SIZE);
    expect(refunds()).toEqual([]);
    // What Kim uploaded can't go back to Kim, who can't reach the space anymore.
    expect(stored(kim)).toBe(2 * SIZE);
  });

  it('after a move, gives the owner back what was theirs from before it, and forgets its key', async () => {
    await upload(sam);
    const samsDeletedByKim = await upload(sam);
    await remove(kim, samsDeletedByKim.id);
    useSpace(sam, await moveLibrary());
    await upload(sam);
    expect(stored(sam)).toBe(3 * SIZE);

    expect((await sam.request('DELETE', '/space', {})).status).toBe(204);
    expect(stored(sam)).toBe(0);
    expect(refunds()).toEqual([]);
    expect(sqlite.prepare('SELECT space FROM refund_keys').all()).toEqual([]);
  });
});
