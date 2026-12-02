import { countersOf } from './account-counts';
import type { Env } from './env';
import type { OwnUpload } from './owner-links';
import { linkKey, spacesOwnedBy, uploadsBy } from './owner-links';
import { deletePhotoRows, objectKeys } from './space-db';
import { bumpStamp } from './stamp-db';

/**
 * Deletes an account's newest uploads until `excess` bytes are gone (docs/billing.md, "After
 * a plan ends"). Only photos the account uploaded into its own spaces, as its owner links
 * say: never anyone else's, and never what it added to a library someone shared with it.
 * Photos uploaded before owner links existed have none, so they are never deleted this way.
 */

/** Photos deleted in one database batch (each takes four statements). */
const BATCH = 50;

export interface Deleted {
  photos: number;
  bytes: number;
}

/** Which uploads go: the newest first, until their sizes add up to `excess`. */
export function newestUntil(uploads: readonly OwnUpload[], excess: number): OwnUpload[] {
  const newestFirst = [...uploads].sort(
    (a, b) => b.uploadedAt - a.uploadedAt || (a.id < b.id ? 1 : -1),
  );
  const chosen: OwnUpload[] = [];
  let total = 0;
  for (const upload of newestFirst) {
    if (total >= excess) break;
    chosen.push(upload);
    total += upload.size;
  }
  return chosen;
}

export async function deleteNewestUploads(
  env: Env,
  accountId: string,
  excess: number,
): Promise<Deleted> {
  const key = await linkKey(env);
  if (!key || excess <= 0) return { photos: 0, bytes: 0 };
  const spaces = await spacesOwnedBy(env.DB, key, accountId);
  const uploads = (
    await Promise.all(spaces.map((space) => uploadsBy(env.DB, key, space, accountId)))
  ).flat();
  const chosen = newestUntil(uploads, excess);
  const deleted: Deleted = { photos: 0, bytes: 0 };
  const bySpace = new Map<string, OwnUpload[]>();
  for (const upload of chosen) {
    bySpace.set(upload.space, [...(bySpace.get(upload.space) ?? []), upload]);
  }
  for (const [space, photos] of bySpace) {
    for (let start = 0; start < photos.length; start += BATCH) {
      const batch = photos.slice(start, start + BATCH);
      // The account uploaded each one, so their storage goes straight back to it.
      const bytes = await deletePhotoRows(env.DB, space, batch, () => 'caller');
      await env.BLOBS.delete(batch.flatMap((photo) => objectKeys(photo.blob)));
      if (bytes > 0) await countersOf(env, accountId).release(bytes);
      deleted.photos += batch.length;
      deleted.bytes += bytes;
    }
    // Apps open on the space list it again.
    await bumpStamp(env.DB, space);
  }
  return deleted;
}
