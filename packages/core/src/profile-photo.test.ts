import { describe, expect, it } from 'vitest';

import { newSpace, sealOwnerRecord } from '@arcafold/crypto';
import { fromBase64Url, toBase64Url } from '@arcafold/crypto/webcrypto';
import { STORAGE_SIZES } from '@arcafold/types';
import type { StoredProfilePhoto } from '@arcafold/types';

import { FakeServer } from './testing/fake-server';
import { memoryProfilePhoto, remoteProfilePhoto } from './profile-photo';
import { FormError } from './errors';

const JPEG = new TextEncoder().encode('A SMALL SQUARE PROFILE JPEG');

/** The one profile photo the server holds, and the token it's under. */
function onlyStored(server: FakeServer): [string, StoredProfilePhoto] {
  const entries = [...server.profilePhotos];
  const [entry] = entries;
  if (entries.length !== 1 || !entry) throw new Error('expected one stored photo');
  return entry;
}

function contains(haystack: Uint8Array, needle: Uint8Array): boolean {
  return Buffer.from(haystack).includes(Buffer.from(needle));
}

describe('remoteProfilePhoto', () => {
  it('saves a photo a fresh session can load, and removes it', async () => {
    const server = new FakeServer();
    const space = await newSpace();
    expect(await remoteProfilePhoto(space, server.api).load()).toBeNull();
    await remoteProfilePhoto(space, server.api).save(JPEG);
    expect(await remoteProfilePhoto(space, server.api).load()).toEqual({
      kind: 'photo',
      jpeg: JPEG,
    });
    await remoteProfilePhoto(space, server.api).remove();
    expect(await remoteProfilePhoto(space, server.api).load()).toBeNull();
  });

  it('sends only ciphertext, under the space’s own token', async () => {
    const server = new FakeServer();
    const space = await newSpace();
    await remoteProfilePhoto(space, server.api).save(JPEG);
    const [token, stored] = onlyStored(server);
    expect(fromBase64Url(token)).toEqual(space.spaceId);
    expect(contains(fromBase64Url(stored.image ?? '') ?? new Uint8Array(), JPEG)).toBe(false);
  });

  it('keeps each space’s photo to itself', async () => {
    const server = new FakeServer();
    const main = await newSpace();
    const other = await newSpace();
    await remoteProfilePhoto(main, server.api).save(JPEG);
    expect(await remoteProfilePhoto(other, server.api).load()).toBeNull();
    // Even given the main photo's record, the other space's keys can't open it.
    const [, stored] = onlyStored(server);
    server.profilePhotos.set(toBase64Url(other.spaceId), stored);
    expect(await remoteProfilePhoto(other, server.api).load()).toBeNull();
  });

  it('shows no photo when the image or its record was tampered with', async () => {
    const server = new FakeServer();
    const space = await newSpace();
    await remoteProfilePhoto(space, server.api).save(JPEG);
    const [token, stored] = onlyStored(server);
    const image = fromBase64Url(stored.image ?? '') ?? new Uint8Array();
    image[40] = (image[40] ?? 0) ^ 1;
    server.profilePhotos.set(token, { ...stored, image: toBase64Url(image) });
    expect(await remoteProfilePhoto(space, server.api).load()).toBeNull();
    // A record moved to another id no longer opens.
    server.profilePhotos.set(token, { ...stored, id: toBase64Url(new Uint8Array(16)) });
    expect(await remoteProfilePhoto(space, server.api).load()).toBeNull();
  });

  it('refuses a photo too large to store', async () => {
    const server = new FakeServer();
    const space = await newSpace();
    const huge = new Uint8Array(STORAGE_SIZES.maxProfilePhoto);
    await expect(remoteProfilePhoto(space, server.api).save(huge)).rejects.toThrow(FormError);
    expect(server.profilePhotos.size).toBe(0);
  });
});

describe('remoteProfilePhoto avatars', () => {
  const AVATAR = 'arch-cobalt';

  /** Seals profile details for `space` as the app would, to plant odd ones on the server. */
  async function sealed(space: Awaited<ReturnType<typeof newSpace>>, details: unknown) {
    const id = toBase64Url(new Uint8Array(16).fill(3));
    const bytes = new TextEncoder().encode(JSON.stringify(details));
    return { id, meta: await sealOwnerRecord(space, 'profile', id, bytes) };
  }

  it('saves a built-in avatar a fresh session can load, in place of a photo', async () => {
    const server = new FakeServer();
    const space = await newSpace();
    await remoteProfilePhoto(space, server.api).save(JPEG);
    await remoteProfilePhoto(space, server.api).saveAvatar(AVATAR);
    expect(await remoteProfilePhoto(space, server.api).load()).toEqual({
      kind: 'avatar',
      id: AVATAR,
    });
    // And back to a photo.
    await remoteProfilePhoto(space, server.api).save(JPEG);
    expect(await remoteProfilePhoto(space, server.api).load()).toEqual({
      kind: 'photo',
      jpeg: JPEG,
    });
  });

  it('never shows the server which avatar was chosen', async () => {
    const server = new FakeServer();
    const space = await newSpace();
    await remoteProfilePhoto(space, server.api).saveAvatar(AVATAR);
    const [, stored] = onlyStored(server);
    expect(stored.image).toBeNull();
    expect(JSON.stringify(stored)).not.toContain('arch');
    expect(
      contains(fromBase64Url(stored.meta) ?? new Uint8Array(), new TextEncoder().encode(AVATAR)),
    ).toBe(false);
  });

  it('refuses an avatar that isn’t one of the built-in ones', async () => {
    const server = new FakeServer();
    const space = await newSpace();
    await expect(
      remoteProfilePhoto(space, server.api).saveAvatar('arch-chartreuse'),
    ).rejects.toThrow(FormError);
    expect(server.profilePhotos.size).toBe(0);
  });

  it('shows no avatar when its record was tampered with or opened by another space', async () => {
    const server = new FakeServer();
    const space = await newSpace();
    const other = await newSpace();
    await remoteProfilePhoto(space, server.api).saveAvatar(AVATAR);
    const [token, stored] = onlyStored(server);
    const meta = fromBase64Url(stored.meta) ?? new Uint8Array();
    meta[meta.length - 1] = (meta[meta.length - 1] ?? 0) ^ 1;
    server.profilePhotos.set(token, { ...stored, meta: toBase64Url(meta) });
    expect(await remoteProfilePhoto(space, server.api).load()).toBeNull();
    server.profilePhotos.set(toBase64Url(other.spaceId), stored);
    expect(await remoteProfilePhoto(other, server.api).load()).toBeNull();
  });

  it('shows no avatar for an unknown id, or one stored with an image beside it', async () => {
    const server = new FakeServer();
    const space = await newSpace();
    const token = toBase64Url(space.spaceId);
    server.profilePhotos.set(token, {
      ...(await sealed(space, { v: 2, avatar: 'nope-nope' })),
      image: null,
    });
    expect(await remoteProfilePhoto(space, server.api).load()).toBeNull();
    server.profilePhotos.set(token, {
      ...(await sealed(space, { v: 2, avatar: AVATAR })),
      image: toBase64Url(new Uint8Array(64)),
    });
    expect(await remoteProfilePhoto(space, server.api).load()).toBeNull();
    // A photo's record with no image is no photo either.
    server.profilePhotos.set(token, {
      ...(await sealed(space, { v: 1, key: toBase64Url(new Uint8Array(32)) })),
      image: null,
    });
    expect(await remoteProfilePhoto(space, server.api).load()).toBeNull();
  });
});

describe('memoryProfilePhoto', () => {
  it('keeps the photo or avatar until removed', async () => {
    const store = memoryProfilePhoto();
    expect(await store.load()).toBeNull();
    await store.save(JPEG);
    expect(await store.load()).toEqual({ kind: 'photo', jpeg: JPEG });
    await store.saveAvatar('sun-clay');
    expect(await store.load()).toEqual({ kind: 'avatar', id: 'sun-clay' });
    await expect(store.saveAvatar('sun-neon')).rejects.toThrow(FormError);
    await store.remove();
    expect(await store.load()).toBeNull();
  });
});
