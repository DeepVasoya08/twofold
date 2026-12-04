import { fromBase64Url, sha256, toBase64Url } from '@arcafold/crypto/webcrypto';
import type { OwnerLinkKey } from '@arcafold/crypto/webcrypto';

import { ACCOUNT_DELETE_DAYS } from '@arcafold/types';

import { countersOf } from './account-counts';
import type { AccountRecord } from './db';
import { deleteAccount } from './db';
import type { Env } from './env';
import { deleteFaceData } from './face-db';
import { mailSetup, sendMail } from './mail';
import { accountDeletedMail } from './mail-templates';
import {
  linkKey,
  linkSpace,
  openClosing,
  openJoined,
  ownerOfSpace,
  sealClosing,
  sealJoined,
  sealUploader,
  spacesOwnedBy,
  unlinkSpace,
  uploaderOf,
  uploadsBy,
} from './owner-links';
import { deleteSearchData } from './routes/search';
import { deleteSharing } from './share-db';
import {
  deleteAlbums,
  deletePhotoRows,
  deleteProfilePhoto,
  deleteRefunds,
  objectKeys,
} from './space-db';
import { bumpStamp, deleteStamp } from './stamp-db';
import { deleteUploadKeys } from './upload-db';

/**
 * Deleting an account (docs/security.md#deleting-an-account): it waits ACCOUNT_DELETE_DAYS
 * days, read-only, so a mistake or a stolen password can be undone, then the hourly check
 * erases it and every space it owns, private ones included.
 */

const DAY = 24 * 60 * 60 * 1000;
export const DELETE_WAIT_MS = ACCOUNT_DELETE_DAYS * DAY;

/** What a request to delete the account brings besides the password proof. */
export interface DeletionTokens {
  /** The tokens of the spaces the device could open: linked now, so they're erased too. */
  spaces: readonly string[];
  /** The tokens of what the account joined: those memberships end when it is erased. */
  joined: readonly string[];
}

async function hashOf(token: string): Promise<string> {
  const bytes = fromBase64Url(token);
  if (!bytes) throw new Error('Not a token');
  return toBase64Url(await sha256(bytes));
}

/** The spaces of an account: those linked to it, as of now. */
async function ownedSpaces(env: Env, accountId: string): Promise<string[]> {
  const key = await linkKey(env);
  return key ? spacesOwnedBy(env.DB, key, accountId) : [];
}

/**
 * Starts the wait: the account turns read-only, its spaces are marked as closing (so members
 * see the date and can't add to them), and it's erased at `deleteAt`.
 */
export async function scheduleDeletion(
  env: Env,
  account: AccountRecord,
  tokens: DeletionTokens,
  now: number,
): Promise<number> {
  const deleteAt = now + DELETE_WAIT_MS;
  const key = await linkKey(env);
  // A space this device opens, a private one included, belongs to the account; one that is
  // a membership somewhere is someone else's, and isn't linked.
  for (const token of tokens.spaces) {
    const hash = await hashOf(token);
    const member = await env.DB.prepare('SELECT 1 FROM members WHERE token_hash = ?')
      .bind(hash)
      .first();
    if (!member) await linkSpace(env, hash, account.id);
  }
  const spaces = key ? await spacesOwnedBy(env.DB, key, account.id) : [];
  const joined = await Promise.all(tokens.joined.map(hashOf));
  await env.DB.batch([
    env.DB.prepare('UPDATE accounts SET delete_at = ? WHERE id = ?').bind(deleteAt, account.id),
    env.DB.prepare(
      'INSERT INTO account_deletions (account_id, joined) VALUES (?, ?) ON CONFLICT (account_id) DO UPDATE SET joined = excluded.joined',
    ).bind(account.id, key && joined.length > 0 ? await sealJoined(key, account.id, joined) : null),
    ...(key
      ? await Promise.all(
          spaces.map(async (space) =>
            env.DB.prepare(
              'INSERT INTO closing_spaces (space, sealed) VALUES (?, ?) ON CONFLICT (space) DO UPDATE SET sealed = excluded.sealed',
            ).bind(space, await sealClosing(key, deleteAt)),
          ),
        )
      : []),
  ]);
  // Apps open on these spaces, the account's own and its members', look again.
  for (const space of spaces) await bumpStamp(env.DB, space);
  return deleteAt;
}

/** Takes a waiting deletion back: everything is as it was, shares included. */
export async function recoverAccount(env: Env, accountId: string): Promise<void> {
  const spaces = await ownedSpaces(env, accountId);
  await env.DB.batch([
    env.DB.prepare('UPDATE accounts SET delete_at = NULL WHERE id = ?').bind(accountId),
    env.DB.prepare('DELETE FROM account_deletions WHERE account_id = ?').bind(accountId),
    ...spaces.map((space) =>
      env.DB.prepare('DELETE FROM closing_spaces WHERE space = ?').bind(space),
    ),
  ]);
  for (const space of spaces) await bumpStamp(env.DB, space);
}

/** When the space closes, if its owner's account is waiting to be deleted. */
export async function closingAt(env: Env, space: string): Promise<number | null> {
  const row = await env.DB.prepare('SELECT sealed FROM closing_spaces WHERE space = ?')
    .bind(space)
    .first<{ sealed: string }>();
  if (!row) return null;
  const key = await linkKey(env);
  return key ? openClosing(key, row.sealed) : null;
}

interface StoredPhoto {
  id: string;
  blob: string;
  size: number;
  refundTag: string | null;
  uploader: string | null;
}

/** How many photos one pass deletes: R2 takes 1000 keys a call, two per photo. */
const BATCH = 500;

/**
 * Erases one space of the account: every photo and file, albums, sharing and the rest.
 * Photos someone else added (a member of a shared folder) give their storage back to them.
 */
async function eraseSpace(env: Env, space: string, accountId: string): Promise<void> {
  const key = await linkKey(env);
  for (;;) {
    const { results } = await env.DB.prepare(
      `SELECT id, blob, thumb_size + full_size AS size, refund_tag AS refundTag, uploader
         FROM photos WHERE space = ? LIMIT ?`,
    )
      .bind(space, BATCH)
      .all<StoredPhoto>();
    if (results.length === 0) break;
    const owed = new Map<string, number>();
    for (const photo of results) {
      const by = key ? await uploaderOf(key, photo.blob, photo.uploader) : null;
      if (by !== null && by !== accountId) owed.set(by, (owed.get(by) ?? 0) + photo.size);
    }
    await deletePhotoRows(env.DB, space, results, () => 'none');
    await env.BLOBS.delete(results.flatMap((photo) => objectKeys(photo.blob)));
    for (const [member, bytes] of owed) await countersOf(env, member).release(bytes);
  }
  await deleteRefunds(env.DB, space);
  await deleteAlbums(env.DB, space);
  await deleteSharing(env.DB, space);
  await deleteUploadKeys(env.DB, space);
  await deleteStamp(env.DB, space);
  await deleteProfilePhoto(env.DB, space);
  await deleteFaceData(env.DB, space);
  await deleteSearchData(env.DB, space);
  await env.DB.prepare('DELETE FROM closing_spaces WHERE space = ?').bind(space).run();
  await unlinkSpace(env.DB, space);
}

/**
 * Gives what the account added to someone else's library to that library's owner: each photo
 * is marked as the owner's (its uploader link names the owner and it loses its refund tag, so
 * deleting it gives the storage to the owner) and its storage counts against the owner from
 * now on, as if they had uploaded it. A library with no owner link stays as it is.
 */
async function handOverUploads(
  env: Env,
  key: OwnerLinkKey,
  space: string,
  accountId: string,
): Promise<void> {
  const owner = await ownerOfSpace(env.DB, key, space);
  if (owner === null || owner === accountId) return;
  const uploads = await uploadsBy(env.DB, key, space, accountId);
  if (uploads.length === 0) return;
  for (let start = 0; start < uploads.length; start += BATCH) {
    const page = uploads.slice(start, start + BATCH);
    await env.DB.batch(
      await Promise.all(
        page.map(async (photo) =>
          env.DB.prepare(
            'UPDATE photos SET uploader = ?, refund_tag = NULL WHERE space = ? AND id = ?',
          ).bind(await sealUploader(env, photo.blob, owner, photo.uploadedAt), space, photo.id),
        ),
      ),
    );
  }
  await countersOf(env, owner).add(uploads.reduce((total, photo) => total + photo.size, 0));
}

/** Erases the account and everything it owns, then says goodbye by email. */
export async function eraseAccount(env: Env, accountId: string): Promise<void> {
  const row = await env.DB.prepare(
    `SELECT a.email, a.email_verified, d.joined FROM accounts a
       LEFT JOIN account_deletions d ON d.account_id = a.id WHERE a.id = ?`,
  )
    .bind(accountId)
    .first<{ email: string; email_verified: number; joined: string | null }>();
  if (!row) return;
  const key = await linkKey(env);
  for (const space of await ownedSpaces(env, accountId)) await eraseSpace(env, space, accountId);
  // What it joined: those members are gone from the libraries they were in, and what they
  // added there becomes the library owner's, storage included.
  const joined = key && row.joined ? await openJoined(key, accountId, row.joined) : [];
  const joinedSpaces = new Set<string>();
  for (const hash of joined) {
    const member = await env.DB.prepare('SELECT space FROM members WHERE token_hash = ?')
      .bind(hash)
      .first<{ space: string }>();
    await env.DB.prepare('DELETE FROM members WHERE token_hash = ?').bind(hash).run();
    if (member) {
      joinedSpaces.add(member.space);
      await bumpStamp(env.DB, member.space);
    }
  }
  if (key) {
    for (const space of joinedSpaces) await handOverUploads(env, key, space, accountId);
  }
  await deleteAccount(env.DB, accountId);
  await countersOf(env, accountId).forget();
  const mail = mailSetup(env);
  if (mail && row.email_verified === 1) await sendMail(mail, accountDeletedMail(row.email));
}

/** The hourly check's part: erases every account whose wait is over. */
export async function eraseDueAccounts(env: Env, now: number): Promise<void> {
  const { results } = await env.DB.prepare(
    'SELECT id FROM accounts WHERE delete_at IS NOT NULL AND delete_at <= ?',
  )
    .bind(now)
    .all<{ id: string }>();
  for (const { id } of results) {
    try {
      await eraseAccount(env, id);
    } catch (error) {
      // Tried again within the hour; the account stays read-only until then.
      console.error('Account erase failed', error instanceof Error ? error.name : 'unknown');
    }
  }
}
