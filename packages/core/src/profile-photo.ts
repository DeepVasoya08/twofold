import type { SpaceKeys } from '@arcafold/crypto';
import { STORAGE_SIZES } from '@arcafold/types';

import { findAvatar } from './avatars';
import { spaceApi } from './api';
import type { SpaceApi } from './api';
import { loadCrypto } from './crypto-loader';
import { FormError } from './errors';

/** What a space shows as you: a photo of your own, or one of the built-in avatars. */
export type ProfilePicture =
  { kind: 'photo'; jpeg: Uint8Array<ArrayBuffer> } | { kind: 'avatar'; id: string };

/**
 * The open space's profile picture. A photo is stored like a photo: the image is encrypted
 * under a key of its own, and that key is sealed in an owner-only record. A built-in avatar
 * is only its id, sealed in that same record with no image, so the server can't tell which
 * one you chose. Each space keeps its own, so the main library's picture says nothing about
 * whether a private space exists. Shared by the web and phone apps.
 */
export interface ProfilePhotoStore {
  /** The picture, or null if there is none (or it doesn't decrypt, or is unknown here). */
  load: () => Promise<ProfilePicture | null>;
  save: (jpeg: Uint8Array<ArrayBuffer>) => Promise<void>;
  /** Uses a built-in avatar instead of a photo; the photo, if any, is replaced. */
  saveAvatar: (id: string) => Promise<void>;
  remove: () => Promise<void>;
}

type ProfileMeta =
  /** A photo: the image's file key, base64url. */
  | { v: 1; key: string }
  /** A built-in avatar, by id. */
  | { v: 2; avatar: string };

function parseMeta(bytes: Uint8Array): ProfileMeta | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof value !== 'object' || value === null) return null;
    const { v, key, avatar } = value as Record<string, unknown>;
    if (v === 1 && typeof key === 'string') return { v, key };
    if (v === 2 && typeof avatar === 'string') return { v, avatar };
    return null;
  } catch {
    return null;
  }
}

const UNKNOWN_AVATAR = 'Choose one of the avatars shown.';
const TOO_LARGE = 'That photo is too large for a profile photo. Try another one.';

export function remoteProfilePhoto(
  space: SpaceKeys,
  makeApi: (token: string) => SpaceApi = spaceApi,
): ProfilePhotoStore {
  const remote = async () => makeApi((await loadCrypto()).spaceToken(space));
  return {
    load: async () => {
      const { photo } = await (await remote()).getProfilePhoto();
      if (!photo) return null;
      const crypto = await loadCrypto();
      try {
        const opened = await crypto.openOwnerRecord(space, 'profile', photo.id, photo.meta);
        const meta = parseMeta(opened);
        if (meta?.v === 2) {
          // An avatar this app doesn't know (from a newer one, say) shows as your initial.
          return findAvatar(meta.avatar) && !photo.image
            ? { kind: 'avatar', id: meta.avatar }
            : null;
        }
        const key = meta && crypto.fromBase64Url(meta.key);
        const image = photo.image && crypto.fromBase64Url(photo.image);
        if (key?.length !== 32 || !image) return null;
        return { kind: 'photo', jpeg: new Uint8Array(await crypto.decryptFile(key, image)) };
      } catch {
        // Tampered with, or not this space's: show no photo rather than someone else's.
        return null;
      }
    },
    save: async (jpeg) => {
      const crypto = await loadCrypto();
      const id = await crypto.newRecordId();
      const key = await crypto.newFileKey();
      const image = await crypto.encryptFile(key, jpeg);
      if (image.length > STORAGE_SIZES.maxProfilePhoto) throw new FormError(TOO_LARGE);
      const meta: ProfileMeta = { v: 1, key: crypto.toBase64Url(key) };
      const sealed = await crypto.sealOwnerRecord(
        space,
        'profile',
        id,
        new TextEncoder().encode(JSON.stringify(meta)),
      );
      await (
        await remote()
      ).putProfilePhoto({ id, meta: sealed, image: crypto.toBase64Url(image) });
    },
    saveAvatar: async (avatar) => {
      if (!findAvatar(avatar)) throw new FormError(UNKNOWN_AVATAR);
      const crypto = await loadCrypto();
      const id = await crypto.newRecordId();
      const meta: ProfileMeta = { v: 2, avatar };
      const sealed = await crypto.sealOwnerRecord(
        space,
        'profile',
        id,
        new TextEncoder().encode(JSON.stringify(meta)),
      );
      await (await remote()).putProfilePhoto({ id, meta: sealed, image: null });
    },
    remove: async () => {
      await (await remote()).deleteProfilePhoto();
    },
  };
}

/** Keeps the photo in memory only: for previews and rendering tests. */
export function memoryProfilePhoto(): ProfilePhotoStore {
  let stored: ProfilePicture | null = null;
  return {
    load: () => Promise.resolve(stored),
    save: (jpeg) => {
      stored = { kind: 'photo', jpeg };
      return Promise.resolve();
    },
    saveAvatar: (id) => {
      if (!findAvatar(id)) return Promise.reject(new FormError(UNKNOWN_AVATAR));
      stored = { kind: 'avatar', id };
      return Promise.resolve();
    },
    remove: () => {
      stored = null;
      return Promise.resolve();
    },
  };
}
