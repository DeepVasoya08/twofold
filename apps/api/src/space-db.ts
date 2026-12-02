import { newRandomName } from '@arcafold/crypto/webcrypto';
import type { PhotoPart, StoredAlbum, StoredPhoto, StoredProfilePhoto } from '@arcafold/types';

/**
 * Storage queries. Every query is scoped to a space tag (the SHA-256 of the space's access
 * token); no query, row or index involves an account.
 *
 * Ids are the device's, and unique only within their space: every table is keyed by space
 * and id, so adding a record can only find that this space already has its id, never that
 * another space does (docs/security.md). A photo's files in R2 are named by its row's `blob`,
 * a random name the server picks, so two spaces with the same photo id never share a file,
 * and a file is only ever reached through its own space's row.
 */

interface PhotoRow {
  id: string;
  meta: string;
  thumb_size: number;
  full_size: number;
  pending_since: number | null;
  sealed_for_owner: number;
  sealed_for_album: string | null;
}

function toPhoto(row: PhotoRow): StoredPhoto {
  const photo: StoredPhoto = {
    id: row.id,
    meta: row.meta,
    thumbSize: row.thumb_size,
    fullSize: row.full_size,
  };
  if (row.sealed_for_owner === 1) photo.sealedForOwner = true;
  if (row.sealed_for_album !== null) photo.sealedForAlbum = row.sealed_for_album;
  return photo;
}

/** A photo row, committed or still uploading, with the name its files have in R2. */
export interface PhotoRecord extends StoredPhoto {
  pending: boolean;
  blob: string;
  /** Who uploaded it, as a tag only their token makes (refundTagger); null if the owner. */
  refundTag: string | null;
}

/**
 * R2 object key of one of a photo's files, from its row's random `blob` name (for photos from
 * before ids were per space, their id, which was unique then).
 */
export function objectKey(blob: string, part: PhotoPart): string {
  return `photos/${blob}/${part}`;
}

export function objectKeys(blob: string): string[] {
  return [objectKey(blob, 'thumb'), objectKey(blob, 'full')];
}

/** Committed photos after the cursor, in id order. */
export async function listPhotos(
  db: D1Database,
  space: string,
  after: string,
  limit: number,
): Promise<StoredPhoto[]> {
  const { results } = await db
    .prepare(
      `SELECT id, meta, thumb_size, full_size, pending_since, sealed_for_owner, sealed_for_album FROM photos
        WHERE space = ? AND id > ? AND pending_since IS NULL AND trashed = 0
        ORDER BY id LIMIT ?`,
    )
    .bind(space, after, limit)
    .all<PhotoRow>();
  return results.map(toPhoto);
}

export async function findPhoto(
  db: D1Database,
  space: string,
  id: string,
): Promise<PhotoRecord | null> {
  const row = await db
    .prepare(
      'SELECT id, meta, thumb_size, full_size, pending_since, sealed_for_owner, sealed_for_album, blob, refund_tag FROM photos WHERE space = ? AND id = ?',
    )
    .bind(space, id)
    .first<PhotoRow & { blob: string; refund_tag: string | null }>();
  return row
    ? {
        ...toPhoto(row),
        pending: row.pending_since !== null,
        blob: row.blob,
        refundTag: row.refund_tag,
      }
    : null;
}

/** Who a new photo's metadata is sealed for, when it isn't the space's records key. */
export type SealedFor = { owner: true } | { album: string } | null;

/**
 * Starts an upload, under a new random name for its files. Returns false if this space
 * already has the id. `sealedFor` marks a photo a phone added with an upload-only token
 * (`owner`), or one someone given one album added to it (`album`). `refundTag` says who
 * uploaded it: null for the space's owner.
 */
export async function insertPendingPhoto(
  db: D1Database,
  space: string,
  photo: StoredPhoto,
  now: number,
  sealedFor: SealedFor,
  refundTag: string | null,
  sealUploader: ((blob: string) => Promise<string | null>) | null = null,
): Promise<boolean> {
  const blob = newRandomName();
  const uploader = sealUploader ? await sealUploader(blob) : null;
  const forOwner = sealedFor !== null && 'owner' in sealedFor ? 1 : 0;
  const forAlbum = sealedFor !== null && 'album' in sealedFor ? sealedFor.album : null;
  const result = await db
    .prepare(
      `INSERT INTO photos
         (id, space, meta, thumb_size, full_size, pending_since, sealed_for_owner, sealed_for_album, blob,
          refund_tag, uploader)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (space, id) DO NOTHING`,
    )
    .bind(
      photo.id,
      space,
      photo.meta,
      photo.thumbSize,
      photo.fullSize,
      now,
      forOwner,
      forAlbum,
      blob,
      refundTag,
      uploader,
    )
    .run();
  return result.meta.changes === 1;
}

/**
 * Commits an upload whose files are there at its declared sizes. Returns false if nothing was
 * committed: the photo is missing, already committed, or the sizes don't match.
 */
export async function commitPhoto(
  db: D1Database,
  space: string,
  id: string,
  sizes: { thumbSize: number; fullSize: number },
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE photos SET pending_since = NULL
        WHERE space = ? AND id = ? AND pending_since IS NOT NULL
          AND thumb_size = ? AND full_size = ?`,
    )
    .bind(space, id, sizes.thumbSize, sizes.fullSize)
    .run();
  return result.meta.changes === 1;
}

/**
 * Which of these photos are committed in this space, the ones a thumbnail batch may return,
 * with the names of their files.
 */
export async function committedPhotoBlobs(
  db: D1Database,
  space: string,
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { results } = await db
    .prepare(
      `SELECT id, blob FROM photos WHERE space = ? AND pending_since IS NULL
          AND id IN (${ids.map(() => '?').join(', ')})`,
    )
    .bind(space, ...ids)
    .all<{ id: string; blob: string }>();
  return new Map(results.map((row) => [row.id, row.blob]));
}

/** A photo row's id, its files' name and the bytes it holds (both files), for deleting it. */
export interface PhotoSize {
  id: string;
  blob: string;
  size: number;
}

/** A photo to delete: its size, and who uploaded it (its refund tag, null for the owner). */
export interface PhotoToDelete extends PhotoSize {
  refundTag: string | null;
}

/** Served by the photos_pending index, so it never reads the space's finished photos. */
export const STALE_PENDING_SQL =
  'SELECT id, blob, thumb_size + full_size AS size, refund_tag AS refundTag FROM photos WHERE space = ? AND pending_since < ? LIMIT 100';

/** This space's uploads that started before `before` and never finished. */
export async function stalePendingPhotos(
  db: D1Database,
  space: string,
  before: number,
): Promise<PhotoToDelete[]> {
  const { results } = await db.prepare(STALE_PENDING_SQL).bind(space, before).all<PhotoToDelete>();
  return results;
}

/** The space's photos in Recently deleted after the cursor, in id order. */
export async function listTrashedPhotos(
  db: D1Database,
  space: string,
  after: string,
  limit: number,
): Promise<StoredPhoto[]> {
  const { results } = await db
    .prepare(
      `SELECT id, meta, thumb_size, full_size, pending_since, sealed_for_owner, sealed_for_album FROM photos
        WHERE space = ? AND trashed = 1 AND id > ?
        ORDER BY id LIMIT ?`,
    )
    .bind(space, after, limit)
    .all<PhotoRow>();
  return results.map(toPhoto);
}

/**
 * Moves committed photos into Recently deleted (`trashed` true) or back out, replacing their
 * sealed metadata in the same statement. Returns the ids this call moved: photos already
 * there, still uploading or not in this space are left as they are.
 */
export async function setPhotosTrashed(
  db: D1Database,
  space: string,
  photos: readonly { id: string; meta: string }[],
  trashed: boolean,
): Promise<string[]> {
  const results = await db.batch(
    photos.map((photo) =>
      db
        .prepare(
          `UPDATE photos SET meta = ?, trashed = ?, sealed_for_owner = 0, sealed_for_album = NULL
            WHERE space = ? AND id = ? AND pending_since IS NULL AND trashed = ?`,
        )
        .bind(photo.meta, trashed ? 1 : 0, space, photo.id, trashed ? 0 : 1),
    ),
  );
  return photos.filter((_, index) => results[index]?.meta.changes === 1).map((photo) => photo.id);
}

/**
 * Replaces a photo's sealed metadata, which is then sealed the usual way (an owner opening a
 * photo a phone or an album editor added clears `sealed_for_owner` or `sealed_for_album`).
 * Returns false if the photo isn't a committed photo in this space. `ownerTag` is the
 * owner's refund tag for the photo, given only when the owner makes the change: a phone's
 * backup has none, and takes it as the owner seals it again, so it looks like any other.
 */
export async function updatePhotoMeta(
  db: D1Database,
  space: string,
  id: string,
  meta: string,
  ownerTag: string | null,
): Promise<boolean> {
  // SQLite works out every SET from the row as it was.
  const result = await db
    .prepare(
      `UPDATE photos SET meta = ?1,
         refund_tag = CASE WHEN sealed_for_owner = 1 AND refund_tag IS NULL THEN ?4
                           ELSE refund_tag END,
         sealed_for_owner = 0, sealed_for_album = NULL
        WHERE space = ?2 AND id = ?3 AND pending_since IS NULL`,
    )
    .bind(meta, space, id, ownerTag)
    .run();
  return result.meta.changes === 1;
}

/**
 * Where a deleted photo's storage goes: back to the account deleting it (`caller`), into a
 * refund that its uploader takes later (`refund`), or nowhere (`none`, for a space being
 * wiped, which nobody else can reach again).
 */
export type GivenBack = 'caller' | 'refund' | 'none';

/**
 * Deletes photo rows and takes them out of shared albums, in one batch, along with a refund
 * for each photo whose storage goes to its uploader later. Returns the bytes of the photos
 * this call deleted (not already gone) whose storage goes back to the caller.
 */
export async function deletePhotoRows(
  db: D1Database,
  space: string,
  photos: readonly PhotoToDelete[],
  givenBack: (photo: PhotoToDelete) => GivenBack,
): Promise<number> {
  if (photos.length === 0) return 0;
  const goes = photos.map(givenBack);
  const refunds = photos.filter((_, index) => goes[index] === 'refund');
  const results = await db.batch([
    // Each refund is made from the row as it is just before it goes, so a photo that is
    // already gone makes none. One started again under the same id and deleted again before
    // its uploader took the first refund adds to it.
    ...refunds.map((photo) =>
      db
        .prepare(
          `INSERT INTO refunds (space, id, tag, size)
           SELECT space, id, refund_tag, thumb_size + full_size FROM photos
            WHERE space = ? AND id = ?
           ON CONFLICT (space, id) DO UPDATE SET size = refunds.size + excluded.size
            WHERE refunds.tag IS excluded.tag`,
        )
        .bind(space, photo.id),
    ),
    ...photos.map((photo) =>
      db.prepare('DELETE FROM photos WHERE space = ? AND id = ?').bind(space, photo.id),
    ),
    // A deleted photo also leaves every shared album that listed it.
    ...photos.map((photo) =>
      db.prepare('DELETE FROM album_items WHERE photo = ? AND space = ?').bind(photo.id, space),
    ),
    ...photos.map((photo) =>
      db.prepare('DELETE FROM album_removed WHERE photo = ? AND space = ?').bind(photo.id, space),
    ),
  ]);
  return photos.reduce((total, photo, index) => {
    const deleted = results[refunds.length + index]?.meta.changes === 1;
    return deleted && goes[index] === 'caller' ? total + photo.size : total;
  }, 0);
}

/** A refund: storage owed back for a photo, to whoever uploaded it. */
export interface Refund {
  id: string;
  /** The photo's refund tag, or null for the owner's. */
  tag: string | null;
}

/** The space's refunds after the cursor, in id order. */
export async function listRefunds(
  db: D1Database,
  space: string,
  after: string,
  limit: number,
): Promise<Refund[]> {
  const { results } = await db
    .prepare('SELECT id, tag FROM refunds WHERE space = ? AND id > ? ORDER BY id LIMIT ?')
    .bind(space, after, limit)
    .all<Refund>();
  return results;
}

/** Takes refunds, once each, and returns their bytes together. */
export async function takeRefunds(
  db: D1Database,
  space: string,
  refunds: readonly Refund[],
): Promise<number> {
  if (refunds.length === 0) return 0;
  const results = await db.batch(
    refunds.map((refund) =>
      db
        .prepare('DELETE FROM refunds WHERE space = ? AND id = ? AND tag IS ? RETURNING size')
        .bind(space, refund.id, refund.tag),
    ),
  );
  return results.reduce(
    (total, result) => total + ((result.results[0] as { size: number } | undefined)?.size ?? 0),
    0,
  );
}

/**
 * Deletes a space's refunds and its sealed refund key, for wiping it: nothing it tagged is
 * left, so whatever it adds next starts again from its current token.
 */
export async function deleteRefunds(db: D1Database, space: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM refunds WHERE space = ?').bind(space),
    db.prepare('DELETE FROM refund_keys WHERE space = ?').bind(space),
  ]);
}

/** Up to `limit` photos of a space, committed or not, for wiping it. */
export async function somePhotos(
  db: D1Database,
  space: string,
  limit: number,
): Promise<PhotoToDelete[]> {
  const { results } = await db
    .prepare(
      'SELECT id, blob, thumb_size + full_size AS size, refund_tag AS refundTag FROM photos WHERE space = ? LIMIT ?',
    )
    .bind(space, limit)
    .all<PhotoToDelete>();
  return results;
}

export async function listAlbums(db: D1Database, space: string): Promise<StoredAlbum[]> {
  const { results } = await db
    .prepare('SELECT id, meta FROM albums WHERE space = ? ORDER BY id')
    .bind(space)
    .all<StoredAlbum>();
  return results;
}

export async function countAlbums(db: D1Database, space: string): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS count FROM albums WHERE space = ?')
    .bind(space)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

/**
 * Adds an album, unless the space already has `cap` (counted in the same statement, so
 * requests at the same moment can't pass it). Returns false if this space already has the
 * id, or the cap is reached.
 */
export async function insertAlbum(
  db: D1Database,
  space: string,
  album: StoredAlbum,
  cap: number,
): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT INTO albums (id, space, meta)
       SELECT ?1, ?2, ?3
        WHERE (SELECT COUNT(*) FROM albums WHERE space = ?2) < ?4
       ON CONFLICT (space, id) DO NOTHING`,
    )
    .bind(album.id, space, album.meta, cap)
    .run();
  return result.meta.changes === 1;
}

/** Replaces an album's sealed metadata (its title). Returns false if it isn't in the space. */
export async function updateAlbumMeta(
  db: D1Database,
  space: string,
  id: string,
  meta: string,
): Promise<boolean> {
  const result = await db
    .prepare('UPDATE albums SET meta = ? WHERE id = ? AND space = ?')
    .bind(meta, id, space)
    .run();
  return result.meta.changes === 1;
}

/** Deletes one album; its photos stay. Returns false if it isn't in the space. */
/**
 * Deletes an album. With `unsharedOnly`, only while it isn't shared: deleting a shared album
 * also stops its sharing, which is the owner's to do.
 */
export async function deleteAlbum(
  db: D1Database,
  space: string,
  id: string,
  unsharedOnly = false,
): Promise<boolean> {
  const result = await db
    .prepare(
      `DELETE FROM albums WHERE id = ? AND space = ?${unsharedOnly ? ' AND shared_meta IS NULL' : ''}`,
    )
    .bind(id, space)
    .run();
  return result.meta.changes === 1;
}

export async function deleteAlbums(db: D1Database, space: string): Promise<void> {
  await db.prepare('DELETE FROM albums WHERE space = ?').bind(space).run();
}

/** How many photo rows a space has, committed or not. */
export async function countPhotos(db: D1Database, space: string): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS count FROM photos WHERE space = ?')
    .bind(space)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

export async function findProfilePhoto(
  db: D1Database,
  space: string,
): Promise<StoredProfilePhoto | null> {
  return (
    db
      // A built-in avatar is stored with an empty image (the column predates avatars).
      .prepare("SELECT id, meta, NULLIF(image, '') AS image FROM profile_photos WHERE space = ?")
      .bind(space)
      .first<StoredProfilePhoto>()
  );
}

/**
 * Sets a space's profile photo and returns the bytes the one it replaced held (0 if none).
 * A batch runs as one transaction, so of two replacements at once each sees the other's.
 */
export async function replaceProfilePhoto(
  db: D1Database,
  space: string,
  photo: StoredProfilePhoto,
  size: number,
): Promise<number> {
  const [previous] = await db.batch([
    db.prepare('SELECT size FROM profile_photos WHERE space = ?').bind(space),
    db
      .prepare(
        `INSERT INTO profile_photos (space, id, meta, image, size) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (space) DO UPDATE SET
           id = excluded.id, meta = excluded.meta, image = excluded.image, size = excluded.size`,
      )
      .bind(space, photo.id, photo.meta, photo.image ?? '', size),
  ]);
  const row = previous?.results[0] as { size: number } | undefined;
  return row?.size ?? 0;
}

/** Removes a space's profile photo and returns the bytes it held (0 if there was none). */
export async function deleteProfilePhoto(db: D1Database, space: string): Promise<number> {
  const row = await db
    .prepare('DELETE FROM profile_photos WHERE space = ? RETURNING size')
    .bind(space)
    .first<{ size: number }>();
  return row?.size ?? 0;
}
