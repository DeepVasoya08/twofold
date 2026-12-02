import { fromBase64Url, randomBytes, sha256, toBase64Url } from '@arcafold/crypto/webcrypto';
import type { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  PLAN_STORAGE,
  SPACE_HEADER,
  STORAGE_SIZES,
  THUMB_BATCH_MAX,
  readThumbBatch,
} from '@arcafold/types';
import type { AlbumList, PhotoPage, ProfilePhotoResponse, StoredPhoto } from '@arcafold/types';

import { app } from './app';
import type { Env } from './env';
import { MAX_ALBUMS, PAGE_SIZE, PENDING_TTL_MS } from './routes/space';
import { STALE_PENDING_SQL } from './space-db';
import { createTestCounters } from './test/counters';
import type { TestCounters } from './test/counters';
import { createTestDb } from './test/d1';
import type { Pace, RoundTrips } from './test/d1';
import { Client, makeKeyring, newLoginKey } from './test/fixtures';
import { createTestR2 } from './test/r2';
import type { TestR2 } from './test/r2';

let env: Env;
let counters: TestCounters;
let sqlite: DatabaseSync;
let r2: TestR2;
let client: Client;
let token: string;
let trips: RoundTrips;
let pace: Pace;

const newId = () => toBase64Url(randomBytes(16));
const newMeta = () => toBase64Url(randomBytes(300));

const samId = () =>
  (
    sqlite.prepare("SELECT id FROM accounts WHERE email = 'sam@example.com'").get() as {
      id: string;
    }
  ).id;

function useSpace(c: Client, spaceToken: string): void {
  c.headers = { [SPACE_HEADER]: spaceToken };
}

beforeEach(async () => {
  const db = createTestDb();
  const blobs = createTestR2();
  sqlite = db.sqlite;
  trips = db.trips;
  pace = db.pace;
  r2 = blobs.r2;
  counters = createTestCounters();
  env = { DB: db.db, BLOBS: blobs.bucket, COUNTERS: counters.namespace };
  client = new Client(env);
  const keyring = await makeKeyring([newLoginKey(), newLoginKey(), newLoginKey()]);
  await client.request('POST', '/auth/signup', { email: 'sam@example.com', name: 'Sam', keyring });
  token = toBase64Url(randomBytes(16));
  useSpace(client, token);
});

function putFile(c: Client, id: string, part: 'thumb' | 'full', data: Uint8Array) {
  return c.send('PUT', `/space/photos/${id}/${part}`, new Uint8Array(data), {
    'content-type': 'application/octet-stream',
    'content-length': String(data.length),
  });
}

/** Uploads a photo with random contents; the second file commits it. */
async function upload(
  c = client,
): Promise<{ photo: StoredPhoto; thumb: Uint8Array; full: Uint8Array }> {
  const thumb = randomBytes(100);
  const full = randomBytes(1000);
  const photo = { id: newId(), meta: newMeta(), thumbSize: thumb.length, fullSize: full.length };
  expect((await c.request('POST', '/space/photos', photo)).status).toBe(201);
  expect((await putFile(c, photo.id, 'thumb', thumb)).status).toBe(200);
  const last = await putFile(c, photo.id, 'full', full);
  expect(await last.json()).toEqual({ committed: true });
  return { photo, thumb, full };
}

async function listPhotos(c = client, after?: string): Promise<PhotoPage> {
  const res = await c.request('GET', `/space/photos${after ? `?after=${after}` : ''}`);
  expect(res.status).toBe(200);
  return res.json<PhotoPage>();
}

/** The R2 key of one of a photo's files: named by its row's random `blob`, not its id. */
function fileKey(photoId: string, part: 'thumb' | 'full'): string {
  const row = sqlite.prepare('SELECT blob FROM photos WHERE id = ?').get(photoId) as
    { blob: string } | undefined;
  if (!row) throw new Error('No such photo');
  return `photos/${row.blob}/${part}`;
}

describe('access', () => {
  it('needs a session', async () => {
    const stranger = new Client(env);
    useSpace(stranger, token);
    expect((await stranger.request('GET', '/space/photos')).status).toBe(401);
  });

  it('needs a well-formed space token', async () => {
    for (const bad of [
      undefined,
      'short',
      toBase64Url(randomBytes(32)),
      `${token.slice(0, 21)}!`,
    ]) {
      client.headers = bad === undefined ? {} : { [SPACE_HEADER]: bad };
      expect((await client.request('GET', '/space/photos')).status).toBe(400);
    }
  });

  it('keeps each space to itself, even for the same session', async () => {
    const { photo } = await upload();
    useSpace(client, toBase64Url(randomBytes(16)));
    expect((await listPhotos()).photos).toEqual([]);
    expect((await client.request('GET', `/space/photos/${photo.id}/full`)).status).toBe(404);
    expect(
      (await client.request('PUT', `/space/photos/${photo.id}`, { meta: newMeta() })).status,
    ).toBe(404);
    expect((await client.request('DELETE', `/space/photos/${photo.id}`, {})).status).toBe(404);
    useSpace(client, token);
    expect((await listPhotos()).photos).toEqual([photo]);
  });

  it('lets any signed-in account reach a space by its token, without recording who', async () => {
    const { photo } = await upload();
    const other = new Client(env);
    const keyring = await makeKeyring([newLoginKey(), newLoginKey(), newLoginKey()]);
    await other.request('POST', '/auth/signup', { email: 'kim@example.com', name: 'Kim', keyring });
    useSpace(other, token);
    expect((await listPhotos(other)).photos).toEqual([photo]);
  });
});

describe('what the database keeps', () => {
  it('stores no account and only a hash of the space token', async () => {
    await upload();
    const tag = toBase64Url(await sha256(fromBase64Url(token) ?? new Uint8Array()));
    const columns = sqlite
      .prepare("SELECT name FROM pragma_table_info('photos')")
      .all()
      .map((row) => row.name);
    expect(columns).not.toContain('account_id');
    const rows = sqlite.prepare('SELECT space, pending_since FROM photos').all();
    expect(rows).toEqual([{ space: tag, pending_since: null }]);
    expect(JSON.stringify(sqlite.prepare('SELECT * FROM photos').all())).not.toContain(token);
  });

  it('names R2 objects by a random name of their own, not the photo’s id or its space', async () => {
    const { photo } = await upload();
    const second = await upload();
    const keys = [...r2.objects.keys()];
    expect(keys.sort()).toEqual(
      [
        fileKey(photo.id, 'full'),
        fileKey(photo.id, 'thumb'),
        fileKey(second.photo.id, 'full'),
        fileKey(second.photo.id, 'thumb'),
      ].sort(),
    );
    const tag = toBase64Url(await sha256(fromBase64Url(token) ?? new Uint8Array()));
    for (const key of keys) {
      expect(key).toMatch(/^photos\/[A-Za-z0-9_-]{22}\/(thumb|full)$/);
      for (const named of [photo.id, second.photo.id, token, tag]) expect(key).not.toContain(named);
    }
  });
});

describe('uploading', () => {
  it('stores both files and serves them back byte for byte', async () => {
    const { photo, thumb, full } = await upload();
    const thumbRes = await client.request('GET', `/space/photos/${photo.id}/thumb`);
    expect(thumbRes.headers.get('content-type')).toBe('application/octet-stream');
    expect(thumbRes.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await thumbRes.arrayBuffer())).toEqual(thumb);
    const fullRes = await client.request('GET', `/space/photos/${photo.id}/full`);
    expect(new Uint8Array(await fullRes.arrayBuffer())).toEqual(full);
  });

  it('hides a photo until both files are in, then the second one commits it', async () => {
    const photo = { id: newId(), meta: newMeta(), thumbSize: 10, fullSize: 20 };
    await client.request('POST', '/space/photos', photo);
    expect((await listPhotos()).photos).toEqual([]);
    expect((await client.request('GET', `/space/photos/${photo.id}/thumb`)).status).toBe(404);
    const first = await putFile(client, photo.id, 'full', randomBytes(20));
    expect(await first.json()).toEqual({ committed: false });
    expect((await client.request('POST', `/space/photos/${photo.id}/commit`, {})).status).toBe(409);
    expect((await listPhotos()).photos).toEqual([]);
    const second = await putFile(client, photo.id, 'thumb', randomBytes(10));
    expect(await second.json()).toEqual({ committed: true });
    expect((await listPhotos()).photos).toEqual([photo]);
    // A commit after that is still fine, for a browser that didn't see the answer.
    expect((await client.request('POST', `/space/photos/${photo.id}/commit`, {})).status).toBe(204);
  });

  it('commits a photo whose files are uploaded at the same time', async () => {
    const photo = { id: newId(), meta: newMeta(), thumbSize: 10, fullSize: 20 };
    await client.request('POST', '/space/photos', photo);
    const answers = await Promise.all([
      putFile(client, photo.id, 'thumb', randomBytes(10)),
      putFile(client, photo.id, 'full', randomBytes(20)),
    ]);
    const committed = await Promise.all(
      answers.map((res) => res.json<{ committed: boolean }>().then((body) => body.committed)),
    );
    expect(committed).toContain(true);
    expect((await listPhotos()).photos).toEqual([photo]);
  });

  it('refuses files that differ from the declared size', async () => {
    const photo = { id: newId(), meta: newMeta(), thumbSize: 10, fullSize: 20 };
    await client.request('POST', '/space/photos', photo);
    expect((await putFile(client, photo.id, 'thumb', randomBytes(11))).status).toBe(400);
    const lying = await client.send('PUT', `/space/photos/${photo.id}/thumb`, randomBytes(11), {
      'content-type': 'application/octet-stream',
      'content-length': '10',
    });
    expect(lying.status).toBe(400);
    expect(r2.objects.size).toBe(0);
  });

  it('refuses to overwrite the files of a committed photo', async () => {
    const { photo } = await upload();
    expect((await putFile(client, photo.id, 'thumb', randomBytes(100))).status).toBe(404);
  });

  it('keeps the file an earlier try stored, for a retry whose answer was lost', async () => {
    const full = randomBytes(20);
    const photo = { id: newId(), meta: newMeta(), thumbSize: 10, fullSize: full.length };
    await client.request('POST', '/space/photos', photo);
    const first = await putFile(client, photo.id, 'full', full);
    expect(await first.json()).toEqual({ committed: false });
    const again = await putFile(client, photo.id, 'full', randomBytes(20));
    expect(await again.json()).toEqual({ committed: false });
    const thumb = await putFile(client, photo.id, 'thumb', randomBytes(10));
    expect(await thumb.json()).toEqual({ committed: true });
    const res = await client.request('GET', `/space/photos/${photo.id}/full`);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(full);
  });

  it('refuses a taken id, bad parts and oversized or malformed requests', async () => {
    const { photo } = await upload();
    expect((await client.request('POST', '/space/photos', photo)).status).toBe(409);
    const fresh = { id: newId(), meta: newMeta(), thumbSize: 10, fullSize: 20 };
    for (const bad of [
      { ...fresh, id: 'not-an-id' },
      { ...fresh, meta: '' },
      { ...fresh, meta: 'A'.repeat(4000) },
      { ...fresh, thumbSize: 2 * 1024 * 1024 },
      { ...fresh, fullSize: 0 },
      { ...fresh, fullSize: 65 * 1024 * 1024 },
      { ...fresh, extra: true },
    ]) {
      expect((await client.request('POST', '/space/photos', bad)).status).toBe(400);
    }
    await client.request('POST', '/space/photos', fresh);
    expect((await putFile(client, fresh.id, 'original' as 'full', randomBytes(20))).status).toBe(
      400,
    );
    const form = await client.send('PUT', `/space/photos/${fresh.id}/full`, 'x', {
      'content-type': 'text/plain',
    });
    expect(form.status).toBe(415);
  });

  it('cleans up abandoned uploads in the same space', async () => {
    const stale = { id: newId(), meta: newMeta(), thumbSize: 10, fullSize: 20 };
    await client.request('POST', '/space/photos', stale);
    await putFile(client, stale.id, 'thumb', randomBytes(10));
    const staleFile = fileKey(stale.id, 'thumb');
    expect(r2.objects.has(staleFile)).toBe(true);
    sqlite
      .prepare('UPDATE photos SET pending_since = ? WHERE id = ?')
      .run(Date.now() - PENDING_TTL_MS - 1, stale.id);
    await upload();
    expect(sqlite.prepare('SELECT id FROM photos WHERE id = ?').get(stale.id)).toBeUndefined();
    expect(r2.objects.has(staleFile)).toBe(false);
  });

  it('finds abandoned uploads without reading the space’s other photos', () => {
    const plan = sqlite
      .prepare(`EXPLAIN QUERY PLAN ${STALE_PENDING_SQL}`)
      .all('space', 0)
      .map((row) => String(row.detail));
    expect(plan).toEqual([
      'SEARCH photos USING INDEX photos_pending (space=? AND pending_since<?)',
    ]);
  });
});

async function getThumbs(ids: string[], c = client) {
  const res = await c.request('GET', `/space/thumbs?ids=${ids.join(',')}`);
  if (res.status !== 200) return res.status;
  return readThumbBatch(new Uint8Array(await res.arrayBuffer()), ids.length);
}

describe('a file still on its way', () => {
  /** Starts uploading one file whose body the test hands over bit by bit, like a slow line. */
  function slowPut(id: string, part: 'thumb' | 'full', size: number) {
    let feed: ReadableStreamDefaultController<Uint8Array> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        feed = controller;
      },
    });
    const headers: Record<string, string> = {
      ...client.headers,
      cookie: client.cookie ?? '',
      'content-type': 'application/octet-stream',
      'content-length': String(size),
    };
    const init = { method: 'PUT', headers, body, duplex: 'half' } as RequestInit;
    const response = app.request(`https://arcafold.test/api/space/photos/${id}/${part}`, init, env);
    if (!feed) throw new Error('The stream didn’t start');
    return { feed, response };
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
  const stored = () => counters.stored(samId());

  it('is taken back out if its photo is deleted meanwhile, so nothing is kept uncharged', async () => {
    const photo = { id: newId(), meta: newMeta(), thumbSize: 10, fullSize: 60_000 };
    expect((await client.request('POST', '/space/photos', photo)).status).toBe(201);
    const late = slowPut(photo.id, 'full', photo.fullSize);
    late.feed.enqueue(randomBytes(30_000));
    await tick();
    expect((await client.request('DELETE', `/space/photos/${photo.id}`, {})).status).toBe(204);
    expect(stored()).toBe(0);
    late.feed.enqueue(randomBytes(30_000));
    late.feed.close();
    expect((await late.response).status).toBe(404);
    expect(r2.objects.size).toBe(0);
  });

  it('is taken back out if its photo is deleted and started again under the same id', async () => {
    const photo = { id: newId(), meta: newMeta(), thumbSize: 10, fullSize: 60_000 };
    expect((await client.request('POST', '/space/photos', photo)).status).toBe(201);
    const late = slowPut(photo.id, 'full', photo.fullSize);
    late.feed.enqueue(randomBytes(30_000));
    await tick();
    expect((await client.request('DELETE', `/space/photos/${photo.id}`, {})).status).toBe(204);
    // Started again, the same id names new files, so the late one belongs to nothing.
    expect((await client.request('POST', '/space/photos', photo)).status).toBe(201);
    late.feed.enqueue(randomBytes(30_000));
    late.feed.close();
    expect((await late.response).status).toBe(404);
    expect(r2.objects.size).toBe(0);
    expect(stored()).toBe(photo.thumbSize + photo.fullSize);
  });

  it('never replaces a file its photo was committed with', async () => {
    const thumb = randomBytes(10);
    const original = randomBytes(5_000);
    const photo = {
      id: newId(),
      meta: newMeta(),
      thumbSize: thumb.length,
      fullSize: original.length,
    };
    await client.request('POST', '/space/photos', photo);
    const late = slowPut(photo.id, 'full', original.length);
    late.feed.enqueue(randomBytes(100));
    await tick();
    expect((await putFile(client, photo.id, 'thumb', thumb)).status).toBe(200);
    const full = await putFile(client, photo.id, 'full', original);
    expect(await full.json()).toEqual({ committed: true });
    late.feed.enqueue(randomBytes(original.length - 100));
    late.feed.close();
    expect(await (await late.response).json()).toEqual({ committed: false });
    const res = await client.request('GET', `/space/photos/${photo.id}/full`);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(original);
  });

  it('sees a deleted photo as gone: its row goes before its files', async () => {
    const { photo } = await upload();
    const rowsAtFileDelete: unknown[] = [];
    const remove = r2.delete.bind(r2);
    r2.delete = (keys) => {
      rowsAtFileDelete.push(sqlite.prepare('SELECT id FROM photos WHERE id = ?').get(photo.id));
      return remove(keys);
    };
    expect((await client.request('DELETE', `/space/photos/${photo.id}`, {})).status).toBe(204);
    expect(rowsAtFileDelete).toEqual([undefined]);
    expect(r2.objects.size).toBe(0);
  });
});

describe('thumbnail batches', () => {
  it('returns many thumbnails in the order asked', async () => {
    const first = await upload();
    const second = await upload();
    expect(await getThumbs([second.photo.id, first.photo.id])).toEqual([second.thumb, first.thumb]);
  });

  it('reads a full batch without holding more R2 bodies open than a Worker may', async () => {
    const photos = [];
    for (let index = 0; index < 19; index += 1) photos.push(await upload());
    expect(await getThumbs(photos.map(({ photo }) => photo.id))).toEqual(
      photos.map(({ thumb }) => thumb),
    );
    expect(r2.unread).toHaveLength(0);
  });

  it('leaves out photos that are missing, still uploading or in another space', async () => {
    const mine = await upload();
    const pending = { id: newId(), meta: newMeta(), thumbSize: 10, fullSize: 20 };
    await client.request('POST', '/space/photos', pending);
    await putFile(client, pending.id, 'thumb', randomBytes(10));
    useSpace(client, toBase64Url(randomBytes(16)));
    const elsewhere = await upload();
    useSpace(client, token);
    expect(await getThumbs([mine.photo.id, pending.id, elsewhere.photo.id, newId()])).toEqual([
      mine.thumb,
      null,
      null,
      null,
    ]);
  });

  it('refuses malformed, repeated or too many ids', async () => {
    expect(await getThumbs([])).toBe(400);
    expect(await getThumbs(['not-an-id'])).toBe(400);
    const id = newId();
    expect(await getThumbs([id, id])).toBe(400);
    expect(await getThumbs(Array.from({ length: THUMB_BATCH_MAX + 1 }, newId))).toBe(400);
    expect(await getThumbs(Array.from({ length: THUMB_BATCH_MAX }, newId))).toHaveLength(
      THUMB_BATCH_MAX,
    );
  });

  it('needs a session like every space route', async () => {
    client.cookie = null;
    expect(await getThumbs([newId()])).toBe(401);
  });
});

describe('database round trips', () => {
  async function tripsFor(request: () => Promise<Response>): Promise<number> {
    const before = trips.count;
    await request();
    return trips.count - before;
  }

  it('checks the session and the space together, then answers in one more', async () => {
    const { photo } = await upload();
    expect(await tripsFor(() => client.request('GET', `/space/thumbs?ids=${photo.id}`))).toBe(2);
    expect(await tripsFor(() => client.request('GET', `/space/photos/${photo.id}/full`))).toBe(2);
    expect(await tripsFor(() => client.request('GET', '/space/photos'))).toBe(2);
  });

  it('uploads a photo in thirteen round trips across its three requests', async () => {
    // Two of them (the abandoned-upload check and the quota reservation) run side by side.
    // Creating the photo also counts its record against the account's daily database
    // limit. Each file's upload looks for its photo again once the file is stored, beside
    // its look for the other file, so that adds no wait. The second file's upload commits
    // the photo, so there is no fourth request, and gives the space a new stamp, once it
    // can be seen.
    const before = trips.count;
    await upload();
    expect(trips.count - before).toBe(13);
  });
});

describe('listing', () => {
  it('pages through photos in id order', async () => {
    const insert = sqlite.prepare(
      'INSERT INTO photos (id, space, meta, thumb_size, full_size, blob) VALUES (?, ?, ?, 1, 1, ?)',
    );
    const tag = toBase64Url(await sha256(fromBase64Url(token) ?? new Uint8Array()));
    const ids = Array.from({ length: PAGE_SIZE + 3 }, newId);
    for (const id of ids) insert.run(id, tag, newMeta(), newId());
    const first = await listPhotos();
    expect(first.photos).toHaveLength(PAGE_SIZE);
    expect(first.next).not.toBeNull();
    const second = await listPhotos(client, first.next ?? '');
    expect(second.photos).toHaveLength(3);
    expect(second.next).toBeNull();
    expect([...first.photos, ...second.photos].map((p) => p.id)).toEqual(ids.sort());
  });

  it('refuses a malformed cursor', async () => {
    expect((await client.request('GET', '/space/photos?after=bad')).status).toBe(400);
  });
});

describe('changing and deleting', () => {
  it('replaces a photo’s sealed metadata', async () => {
    const { photo } = await upload();
    const meta = newMeta();
    expect((await client.request('PUT', `/space/photos/${photo.id}`, { meta })).status).toBe(204);
    expect((await listPhotos()).photos).toEqual([{ ...photo, meta }]);
  });

  it('deletes a photo and its files', async () => {
    const { photo } = await upload();
    const kept = await upload();
    const deletedFiles = [fileKey(photo.id, 'thumb'), fileKey(photo.id, 'full')];
    expect((await client.request('DELETE', `/space/photos/${photo.id}`, {})).status).toBe(204);
    expect((await listPhotos()).photos).toEqual([kept.photo]);
    for (const file of deletedFiles) expect(r2.objects.has(file)).toBe(false);
    expect(r2.objects.has(fileKey(kept.photo.id, 'full'))).toBe(true);
  });

  it('wipes a whole space and nothing else', async () => {
    await upload();
    await client.request('POST', '/space/albums', { id: newId(), meta: newMeta() });
    const otherToken = toBase64Url(randomBytes(16));
    useSpace(client, otherToken);
    const other = await upload();
    const otherFiles = [fileKey(other.photo.id, 'full'), fileKey(other.photo.id, 'thumb')];
    useSpace(client, token);
    expect((await client.request('DELETE', '/space', {})).status).toBe(204);
    expect((await listPhotos()).photos).toEqual([]);
    const albums = await client.request('GET', '/space/albums');
    expect((await albums.json<AlbumList>()).albums).toEqual([]);
    expect([...r2.objects.keys()].sort()).toEqual(otherFiles.sort());
    useSpace(client, otherToken);
    expect((await listPhotos()).photos).toEqual([other.photo]);
  });
});

describe('albums', () => {
  it('creates and lists albums', async () => {
    const album = { id: newId(), meta: newMeta() };
    expect((await client.request('POST', '/space/albums', album)).status).toBe(201);
    expect((await client.request('POST', '/space/albums', album)).status).toBe(409);
    const res = await client.request('GET', '/space/albums');
    expect(await res.json<AlbumList>()).toEqual({ albums: [album] });
  });

  it('refuses a malformed album', async () => {
    expect((await client.request('POST', '/space/albums', { id: newId() })).status).toBe(400);
  });

  it('renames an album by replacing its sealed metadata', async () => {
    const album = { id: newId(), meta: newMeta() };
    await client.request('POST', '/space/albums', album);
    const meta = newMeta();
    expect((await client.request('PUT', `/space/albums/${album.id}`, { meta })).status).toBe(204);
    const res = await client.request('GET', '/space/albums');
    expect(await res.json<AlbumList>()).toEqual({ albums: [{ id: album.id, meta }] });
    expect((await client.request('PUT', `/space/albums/${album.id}`, {})).status).toBe(400);
    expect((await client.request('PUT', `/space/albums/${newId()}`, { meta })).status).toBe(404);
  });

  it('deletes one album and keeps its photos', async () => {
    const { photo } = await upload();
    const album = { id: newId(), meta: newMeta() };
    const other = { id: newId(), meta: newMeta() };
    await client.request('POST', '/space/albums', album);
    await client.request('POST', '/space/albums', other);
    expect((await client.request('DELETE', `/space/albums/${album.id}`, {})).status).toBe(204);
    expect((await client.request('DELETE', `/space/albums/${album.id}`, {})).status).toBe(404);
    const res = await client.request('GET', '/space/albums');
    expect(await res.json<AlbumList>()).toEqual({ albums: [other] });
    expect((await listPhotos()).photos).toEqual([photo]);
  });

  it('can’t rename or delete another space’s album', async () => {
    const album = { id: newId(), meta: newMeta() };
    await client.request('POST', '/space/albums', album);
    useSpace(client, toBase64Url(randomBytes(16)));
    const path = `/space/albums/${album.id}`;
    expect((await client.request('PUT', path, { meta: newMeta() })).status).toBe(404);
    expect((await client.request('DELETE', path, {})).status).toBe(404);
    useSpace(client, token);
    const res = await client.request('GET', '/space/albums');
    expect(await res.json<AlbumList>()).toEqual({ albums: [album] });
  });

  it('limits how many a space has, and can’t be raced past the limit', async () => {
    const add = () => client.request('POST', '/space/albums', { id: newId(), meta: newMeta() });
    expect((await add()).status).toBe(201);
    // Fill the space to two short of the limit directly; adding them one by one is slow.
    const { space } = sqlite.prepare('SELECT space FROM albums').get() as { space: string };
    const fill = sqlite.prepare('INSERT INTO albums (id, space, meta) VALUES (?, ?, ?)');
    for (let i = 3; i < MAX_ALBUMS; i++) fill.run(newId(), space, newMeta());
    pace.slow = true;
    const results = await Promise.all(Array.from({ length: 10 }, add));
    expect(results.filter((res) => res.status === 201)).toHaveLength(2);
    expect(results.filter((res) => res.status === 409)).toHaveLength(8);
    expect(sqlite.prepare('SELECT * FROM albums').all()).toHaveLength(MAX_ALBUMS);
    const more = await add();
    expect(more.status).toBe(409);
    expect((await more.json<{ error: string }>()).error).toMatch(/most albums/);
    // The limit is per space.
    useSpace(client, toBase64Url(randomBytes(16)));
    expect((await add()).status).toBe(201);
  });
});

describe('storage quota', () => {
  const QUOTA = STORAGE_SIZES.accountQuota;
  const stored = () => counters.stored(samId());
  const setStored = (bytes: number) => {
    counters.setStored(samId(), bytes);
  };
  const start = (size = 1000) =>
    client.request('POST', '/space/photos', {
      id: newId(),
      meta: newMeta(),
      thumbSize: 100,
      fullSize: size,
    });

  it('counts both files of every upload, in every space the account uses', async () => {
    await upload();
    useSpace(client, toBase64Url(randomBytes(16)));
    await upload();
    expect(stored()).toBe(2 * 1100);
    expect(QUOTA).toBe(1024 * 1024 * 1024);
  });

  it('reports the account total across every space, only to the signed-in account', async () => {
    await upload();
    useSpace(client, toBase64Url(randomBytes(16)));
    await upload();
    const res = await client.request('GET', '/account/storage');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ used: 2 * 1100, limit: QUOTA });
    expect((await new Client(env).request('GET', '/account/storage')).status).toBe(401);
  });

  it('refuses an upload that would go over, and stores nothing for it', async () => {
    setStored(QUOTA - 1099);
    const res = await start();
    expect(res.status).toBe(413);
    expect((await res.json<{ error: string }>()).error).toMatch(/storage is full/);
    expect(sqlite.prepare('SELECT * FROM photos').all()).toEqual([]);
    expect(stored()).toBe(QUOTA - 1099);
    setStored(QUOTA - 1100);
    expect((await start()).status).toBe(201);
    expect(stored()).toBe(QUOTA);
  });

  it('can’t be raced: parallel uploads together stay within the quota', async () => {
    setStored(QUOTA - 2500);
    const results = await Promise.all(Array.from({ length: 10 }, () => start()));
    expect(results.filter((res) => res.status === 201)).toHaveLength(2);
    expect(results.filter((res) => res.status === 413)).toHaveLength(8);
    expect(stored()).toBe(QUOTA - 300);
  });

  describe('with a paid plan', () => {
    const HOUR = 60 * 60 * 1000;
    const PLUS = PLAN_STORAGE.plus;
    /** A plan row as billing will write it; times are relative to now. */
    const setPlan = (paidFor: number, grace: number | null = null) => {
      const now = Date.now();
      sqlite
        .prepare(
          "INSERT INTO billing (source_id, account_id, plan, storage_bytes, paid_until, grace_until, updated_at) SELECT 'sub_test', id, ?, ?, ?, ?, ? FROM accounts",
        )
        .run('plus', PLUS, now + paidFor, grace === null ? null : now + grace, now);
    };
    const limit = async () =>
      (await (await client.request('GET', '/account/storage')).json<{ limit: number }>()).limit;

    it('raises the limit to the plan’s while it is paid for', async () => {
      setPlan(HOUR);
      expect(await limit()).toBe(PLUS);
      setStored(QUOTA);
      expect((await start()).status).toBe(201);
      setStored(PLUS - 1100);
      expect((await start()).status).toBe(201);
      expect(stored()).toBe(PLUS);
      expect((await start()).status).toBe(413);
    });

    it('falls back to Free once paid time and grace have run out, deleting nothing', async () => {
      await upload();
      setPlan(-HOUR, -1);
      expect(await limit()).toBe(QUOTA);
      setStored(QUOTA);
      expect((await start()).status).toBe(413);
      expect(sqlite.prepare('SELECT * FROM photos').all()).toHaveLength(1);
    });

    it('keeps the plan during grace after a failed renewal', async () => {
      setPlan(-HOUR, HOUR);
      expect(await limit()).toBe(PLUS);
      setStored(QUOTA);
      expect((await start()).status).toBe(201);
    });

    it('is the same limit in every space of the account', async () => {
      setPlan(HOUR);
      useSpace(client, toBase64Url(randomBytes(16)));
      expect(await limit()).toBe(PLUS);
      setStored(QUOTA);
      expect((await start()).status).toBe(201);
    });

    it('can’t be raced at the plan’s limit either', async () => {
      setPlan(HOUR);
      setStored(PLUS - 2500);
      const results = await Promise.all(Array.from({ length: 10 }, () => start()));
      expect(results.filter((res) => res.status === 201)).toHaveLength(2);
      expect(stored()).toBe(PLUS - 300);
    });

    it('says storage is full with no price or plan name, as the phone apps show it', async () => {
      setStored(QUOTA);
      const { error } = await (await start()).json<{ error: string }>();
      expect(error).toBe('Your storage is full. Delete some photos or files to make room.');
    });
  });

  it('gives the bytes back when a photo, an abandoned upload or a whole space is deleted', async () => {
    const { photo } = await upload();
    await upload();
    expect((await client.request('DELETE', `/space/photos/${photo.id}`, {})).status).toBe(204);
    expect(stored()).toBe(1100);
    // Deleting it again gives nothing back twice.
    expect((await client.request('DELETE', `/space/photos/${photo.id}`, {})).status).toBe(404);
    expect(stored()).toBe(1100);
    expect((await start()).status).toBe(201);
    sqlite.prepare('UPDATE photos SET pending_since = 0 WHERE pending_since IS NOT NULL').run();
    expect((await start()).status).toBe(201);
    expect(stored()).toBe(2 * 1100);
    expect((await client.request('DELETE', '/space', {})).status).toBe(204);
    expect(stored()).toBe(0);
  });

  it('gives the bytes back when an upload’s id is taken', async () => {
    const { photo } = await upload();
    const res = await client.request('POST', '/space/photos', {
      id: photo.id,
      meta: newMeta(),
      thumbSize: 100,
      fullSize: 1000,
    });
    expect(res.status).toBe(409);
    expect(stored()).toBe(1100);
  });

  it('is per account: another account’s uploads don’t count', async () => {
    setStored(QUOTA);
    const other = new Client(env);
    const keyring = await makeKeyring([newLoginKey(), newLoginKey(), newLoginKey()]);
    await other.request('POST', '/auth/signup', { email: 'kim@example.com', name: 'Kim', keyring });
    useSpace(other, toBase64Url(randomBytes(16)));
    await upload(other);
    expect((await start()).status).toBe(413);
  });
});

describe('profile photo', () => {
  const path = '/space/profile-photo';
  const stored = () => counters.stored(samId());
  const newPhoto = (size = 2000) => ({
    id: newId(),
    meta: newMeta(),
    image: toBase64Url(randomBytes(size)),
  });
  const get = async (c = client) => {
    const res = await c.request('GET', path);
    expect(res.status).toBe(200);
    return (await res.json<ProfilePhotoResponse>()).photo;
  };

  it('is empty until set, then comes back as stored, per space', async () => {
    expect(await get()).toBeNull();
    const photo = newPhoto();
    expect((await client.request('PUT', path, photo)).status).toBe(204);
    expect(await get()).toEqual(photo);
    // Another space of the same account has its own (none yet).
    useSpace(client, toBase64Url(randomBytes(16)));
    expect(await get()).toBeNull();
  });

  it('counts against storage, and gives the bytes back when replaced or removed', async () => {
    await client.request('PUT', path, newPhoto(2000));
    expect(stored()).toBe(2000);
    await client.request('PUT', path, newPhoto(500));
    expect(stored()).toBe(500);
    expect((await client.request('DELETE', path, {})).status).toBe(204);
    expect(stored()).toBe(0);
    expect(await get()).toBeNull();
    // Removing it again gives nothing back twice.
    await upload();
    expect((await client.request('DELETE', path, {})).status).toBe(204);
    expect(stored()).toBe(1100);
  });

  it('stores a built-in avatar with no image, at no cost, and frees a replaced photo', async () => {
    await client.request('PUT', path, newPhoto(2000));
    expect(stored()).toBe(2000);
    const avatar = { id: newId(), meta: newMeta(), image: null };
    expect((await client.request('PUT', path, avatar)).status).toBe(204);
    expect(await get()).toEqual(avatar);
    expect(stored()).toBe(0);
    // Even a full account can switch to an avatar, as it costs nothing.
    counters.setStored(samId(), STORAGE_SIZES.accountQuota);
    expect((await client.request('PUT', path, { ...avatar, id: newId() })).status).toBe(204);
    expect((await client.request('DELETE', path, {})).status).toBe(204);
    expect(await get()).toBeNull();
  });

  it('refuses an avatar without its sealed details, or with an empty image', async () => {
    for (const bad of [
      { id: newId(), image: null },
      { id: newId(), meta: newMeta() },
      { id: newId(), meta: newMeta(), image: '' },
      { id: newId(), meta: 'not sealed', image: null },
    ]) {
      expect((await client.request('PUT', path, bad)).status).toBe(400);
    }
    expect(await get()).toBeNull();
  });

  it('is refused when storage is full', async () => {
    counters.setStored(samId(), STORAGE_SIZES.accountQuota - 10);
    const res = await client.request('PUT', path, newPhoto(100));
    expect(res.status).toBe(413);
    expect(await get()).toBeNull();
  });

  it('is gone with the rest of the space when the space is wiped', async () => {
    await client.request('PUT', path, newPhoto(2000));
    expect((await client.request('DELETE', '/space', {})).status).toBe(204);
    expect(await get()).toBeNull();
    expect(stored()).toBe(0);
  });

  it('refuses malformed and oversized photos', async () => {
    const photo = newPhoto();
    for (const bad of [
      { ...photo, image: 'not base64!' },
      { ...photo, id: 'short' },
      { ...photo, image: toBase64Url(new Uint8Array(STORAGE_SIZES.maxProfilePhoto + 1)) },
      { ...photo, extra: true },
    ]) {
      expect((await client.request('PUT', path, bad)).status).toBe(400);
    }
    expect(await get()).toBeNull();
  });

  it('is only for the space’s owner, not a member', async () => {
    const memberToken = toBase64Url(randomBytes(16));
    const member = { id: newId(), token: memberToken, meta: newMeta() };
    expect((await client.request('POST', '/space/members', member)).status).toBe(201);
    await client.request('PUT', path, newPhoto());
    const guest = new Client(env);
    const keyring = await makeKeyring([newLoginKey(), newLoginKey(), newLoginKey()]);
    await guest.request('POST', '/auth/signup', { email: 'kim@example.com', name: 'Kim', keyring });
    useSpace(guest, memberToken);
    expect((await guest.request('GET', path)).status).toBe(403);
    expect((await guest.request('PUT', path, newPhoto())).status).toBe(403);
    expect((await guest.request('DELETE', path, {})).status).toBe(403);
  });
});
