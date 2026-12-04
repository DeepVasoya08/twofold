import { openOwnerLink, ownerLinkKey, sealOwnerLink } from '@arcafold/crypto/webcrypto';
import type { OwnerLinkKey } from '@arcafold/crypto/webcrypto';

import type { Env } from './env';

/**
 * Owner links (docs/security.md#owner-links): which account owns each space, and who uploaded
 * each photo and when, sealed with the Worker's OWNER_LINK_KEY. They exist only so that the
 * hourly billing check can delete the newest uploads of an account that stayed over its
 * limit for three months after its plan ended (docs/billing.md, "After a plan ends").
 * Nothing else reads them.
 */

/** The key, or null while OWNER_LINK_KEY isn't set (then nothing is linked). */
export function linkKey(env: Env): Promise<OwnerLinkKey | null> {
  return ownerLinkKey(env.OWNER_LINK_KEY);
}

/**
 * What each kind of link is sealed for. A space link moves with its space (space-move.ts), so
 * it isn't bound to the space's tag; a photo's is bound to its file name, which never changes.
 */
const SPACE_CONTEXT = 'space owner';
const photoContext = (blob: string) => `photo:${blob}`;

/** Whether the space already has an owner link, as a statement to batch with others. */
export function spaceOwnerQuery(db: D1Database, space: string): D1PreparedStatement {
  return db.prepare('SELECT 1 AS yes FROM space_owners WHERE space = ?').bind(space);
}

/** Links the space to its owner, unless it already is. */
export async function linkSpace(env: Env, space: string, accountId: string): Promise<void> {
  const key = await linkKey(env);
  if (!key) return;
  await env.DB.prepare(
    'INSERT INTO space_owners (space, sealed) VALUES (?, ?) ON CONFLICT (space) DO NOTHING',
  )
    .bind(space, await sealOwnerLink(key, SPACE_CONTEXT, accountId))
    .run();
}

export async function unlinkSpace(db: D1Database, space: string): Promise<void> {
  await db.prepare('DELETE FROM space_owners WHERE space = ?').bind(space).run();
}

/** A photo's sealed uploader and upload time, or null while there is no key. */
export async function sealUploader(
  env: Env,
  blob: string,
  accountId: string,
  now: number,
): Promise<string | null> {
  const key = await linkKey(env);
  if (!key) return null;
  return sealOwnerLink(key, photoContext(blob), JSON.stringify({ a: accountId, t: now }));
}

/** The account a space's owner link names, or null if it has none. */
export async function ownerOfSpace(
  db: D1Database,
  key: OwnerLinkKey,
  space: string,
): Promise<string | null> {
  const row = await db
    .prepare('SELECT sealed FROM space_owners WHERE space = ?')
    .bind(space)
    .first<{ sealed: string }>();
  return row ? openOwnerLink(key, SPACE_CONTEXT, row.sealed) : null;
}

/** How many links one database read takes. */
const PAGE = 500;

/** The spaces whose owner link names the account. */
export async function spacesOwnedBy(
  db: D1Database,
  key: OwnerLinkKey,
  accountId: string,
): Promise<string[]> {
  const owned: string[] = [];
  for (let after = ''; ;) {
    const { results } = await db
      .prepare('SELECT space, sealed FROM space_owners WHERE space > ? ORDER BY space LIMIT ?')
      .bind(after, PAGE)
      .all<{ space: string; sealed: string }>();
    for (const row of results) {
      if ((await openOwnerLink(key, SPACE_CONTEXT, row.sealed)) === accountId) {
        owned.push(row.space);
      }
    }
    const last = results.at(-1);
    if (results.length < PAGE || !last) return owned;
    after = last.space;
  }
}

/** A finished photo the account uploaded into one of its own spaces. */
export interface OwnUpload {
  space: string;
  id: string;
  blob: string;
  size: number;
  refundTag: string | null;
  uploadedAt: number;
}

/** The finished photos in `space` that the account uploaded, as their links say. */
export async function uploadsBy(
  db: D1Database,
  key: OwnerLinkKey,
  space: string,
  accountId: string,
): Promise<OwnUpload[]> {
  const found: OwnUpload[] = [];
  for (let after = ''; ;) {
    const { results } = await db
      .prepare(
        `SELECT id, blob, thumb_size + full_size AS size, refund_tag, uploader FROM photos
          WHERE space = ? AND id > ? AND pending_since IS NULL AND uploader IS NOT NULL
          ORDER BY id LIMIT ?`,
      )
      .bind(space, after, PAGE)
      .all<{
        id: string;
        blob: string;
        size: number;
        refund_tag: string | null;
        uploader: string;
      }>();
    for (const row of results) {
      const opened = await openOwnerLink(key, photoContext(row.blob), row.uploader);
      const link = opened ? parseUploader(opened) : null;
      if (link?.a === accountId) {
        found.push({
          space,
          id: row.id,
          blob: row.blob,
          size: row.size,
          refundTag: row.refund_tag,
          uploadedAt: link.t,
        });
      }
    }
    const last = results.at(-1);
    if (results.length < PAGE || !last) return found;
    after = last.id;
  }
}

function parseUploader(text: string): { a: string; t: number } | null {
  try {
    const value: unknown = JSON.parse(text);
    if (
      typeof value === 'object' &&
      value !== null &&
      'a' in value &&
      't' in value &&
      typeof value.a === 'string' &&
      typeof value.t === 'number'
    ) {
      return { a: value.a, t: value.t };
    }
  } catch {
    // Not one of ours: treated as unlinked.
  }
  return null;
}

/** The account that uploaded a photo, from its sealed link, or null if it has none. */
export async function uploaderOf(
  key: OwnerLinkKey,
  blob: string,
  sealed: string | null,
): Promise<string | null> {
  if (sealed === null) return null;
  const opened = await openOwnerLink(key, photoContext(blob), sealed);
  return (opened ? parseUploader(opened) : null)?.a ?? null;
}

/**
 * When a space closes, while its owner's account waits to be deleted, sealed so a copy of the
 * database can't match spaces to accounts by the date. Like a space link, it moves with its
 * space, so it isn't bound to the space's tag.
 */
const CLOSING_CONTEXT = 'space closing';

export function sealClosing(key: OwnerLinkKey, at: number): Promise<string> {
  return sealOwnerLink(key, CLOSING_CONTEXT, String(at));
}

export async function openClosing(key: OwnerLinkKey, sealed: string): Promise<number | null> {
  const opened = await openOwnerLink(key, CLOSING_CONTEXT, sealed);
  const at = opened === null ? NaN : Number(opened);
  return Number.isFinite(at) ? at : null;
}

/** The member token hashes an account joined, sealed for that account. */
const joinedContext = (accountId: string) => `joined:${accountId}`;

export function sealJoined(
  key: OwnerLinkKey,
  accountId: string,
  hashes: readonly string[],
): Promise<string> {
  return sealOwnerLink(key, joinedContext(accountId), JSON.stringify(hashes));
}

export async function openJoined(
  key: OwnerLinkKey,
  accountId: string,
  sealed: string,
): Promise<string[]> {
  const opened = await openOwnerLink(key, joinedContext(accountId), sealed);
  try {
    const value: unknown = opened === null ? [] : JSON.parse(opened);
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}
