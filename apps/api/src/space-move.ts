import {
  fromBase64Url,
  openRefundKey,
  sealRefundKey,
  sha256,
  toBase64Url,
} from '@arcafold/crypto/webcrypto';

/**
 * Moving a space to a new access token, so its old token stops working (a new main password
 * or recovery key moves the main library; see docs/security.md).
 *
 * Every row a space has is kept under its tag, the SHA-256 of its token, in one of these
 * tables, so a move is one UPDATE per table, run in the same batch as the new keyring. Files
 * in R2 are named by photo id, not by space, so they stay where they are. Share tokens and
 * phones' upload tokens name the space by its tag too, so they move with it and keep working.
 * A test checks this list against every table with a `space` column.
 *
 * The old tag goes into `moved_spaces`, which has no `space` column so that it never moves:
 * from then on the server refuses the old token (see `requireSpace`), so nothing can be added
 * under it by a tab that still holds the old keys.
 *
 * The owner's uploads are tagged with the token the space was first used with (its refund
 * key, docs/security.md#who-gets-storage-back), so that key goes with the move too, sealed
 * for the new token (`refund_keys`), while anything in the space carries a tag.
 */
export const SPACE_TABLES = [
  'photos',
  'albums',
  'album_items',
  'album_removed',
  'folder_edits',
  'members',
  'joined',
  'pending_invites',
  'profile_photos',
  'people',
  'face_segments',
  'search_segments',
  'search_words',
  'smart_albums',
  'upload_keys',
  'upload_tokens',
  'space_stamps',
  'refunds',
  'refund_keys',
  'space_owners',
  'closing_spaces',
] as const;

/** The tags a space moves between, and its refund key sealed for the new token. */
export interface SpaceMove {
  from: string;
  to: string;
  sealedRefundKey: string;
}

function tokenBytes(token: string): Uint8Array {
  const bytes = fromBase64Url(token);
  if (!bytes) throw new Error('Malformed space token');
  return bytes;
}

/** The tag a space token's rows are kept under. */
export async function spaceTag(token: string): Promise<string> {
  return toBase64Url(await sha256(tokenBytes(token)));
}

/** Finds a space's sealed refund key (none until it first moves), by the space's tag. */
export function refundKeyQuery(db: D1Database, tag: string): D1PreparedStatement {
  return db.prepare('SELECT sealed FROM refund_keys WHERE space = ?').bind(tag);
}

/**
 * The key a space's own uploads are tagged with (refundTagger): the token it was first used
 * with. Until the space moves that is `token` itself; after, it is kept sealed for the
 * current token (unless nothing was tagged when it moved, and then the current token starts
 * again as the key). A seal that doesn't open (only a changed database could do that) counts
 * as none, so the space keeps working and only older uploads' storage stops coming back.
 */
export async function ownRefundKey(token: Uint8Array, sealed: string | null): Promise<Uint8Array> {
  const opened = sealed === null ? null : await openRefundKey(token, sealed);
  return opened ?? token;
}

/**
 * Works out a move from one space token to another (both checked by the request's schema):
 * their tags, and the space's refund key sealed for the new token. A change that names two
 * fresh tokens (when the library stays put) is worked out the same way; its key is never
 * kept, since nothing under its old tag carries a tag (moveStatements).
 */
export async function planMove(
  db: D1Database,
  move: { from: string; to: string },
): Promise<SpaceMove> {
  const from = tokenBytes(move.from);
  const [fromTag, toTag] = await Promise.all([spaceTag(move.from), spaceTag(move.to)]);
  const row = await refundKeyQuery(db, fromTag).first<{ sealed: string }>();
  const refundKey = await ownRefundKey(from, row?.sealed ?? null);
  return {
    from: fromTag,
    to: toTag,
    sealedRefundKey: await sealRefundKey(tokenBytes(move.to), refundKey),
  };
}

/**
 * Whether anything is kept under a tag, a share or upload token hashes to it, or a space
 * moved away from it. A space only moves to a tag nothing uses, so a move can never merge two
 * spaces, take over a token or bring a moved one back.
 */
export async function tagInUse(db: D1Database, tag: string): Promise<boolean> {
  const checks = [
    ...SPACE_TABLES.map((table) => `EXISTS (SELECT 1 FROM ${table} WHERE space = ?1)`),
    'EXISTS (SELECT 1 FROM members WHERE token_hash = ?1)',
    'EXISTS (SELECT 1 FROM upload_tokens WHERE token_hash = ?1)',
    'EXISTS (SELECT 1 FROM moved_spaces WHERE tag = ?1)',
  ];
  const row = await db
    .prepare(`SELECT ${checks.join(' OR ')} AS used`)
    .bind(tag)
    .first<{ used: number }>();
  return row?.used === 1;
}

/**
 * The statements that move every row from one tag to the other and mark the old tag as moved.
 * Each runs only where `condition` (SQL, with `params` for its placeholders) holds, so a batch
 * can make the move depend on its first statement having taken effect.
 */
export function moveStatements(
  db: D1Database,
  move: SpaceMove,
  condition: string,
  params: readonly (string | number)[],
): D1PreparedStatement[] {
  return [
    // The refund key, sealed for the new token, goes under the old tag for the UPDATEs below
    // to take across, but only while something there carries a tag: otherwise nothing needs
    // it, and the new token can be the key from then on. So a change that names two fresh
    // tokens leaves no key behind, and looks like a move of a library with nothing tagged.
    db
      .prepare(`DELETE FROM refund_keys WHERE space = ? AND ${condition}`)
      .bind(move.from, ...params),
    db
      .prepare(
        `INSERT INTO refund_keys (space, sealed) SELECT ?, ?
          WHERE (EXISTS (SELECT 1 FROM photos WHERE space = ? AND refund_tag IS NOT NULL)
             OR EXISTS (SELECT 1 FROM refunds WHERE space = ? AND tag IS NOT NULL))
            AND ${condition}`,
      )
      .bind(move.from, move.sealedRefundKey, move.from, move.from, ...params),
    ...SPACE_TABLES.map((table) =>
      db
        .prepare(`UPDATE ${table} SET space = ? WHERE space = ? AND ${condition}`)
        .bind(move.to, move.from, ...params),
    ),
    // OR IGNORE: a tag already moved from stays so, and the batch goes on.
    db
      .prepare(`INSERT OR IGNORE INTO moved_spaces (tag) SELECT ? WHERE ${condition}`)
      .bind(move.from, ...params),
  ];
}

/** Finds whether a space moved away from a tag, for the space middleware's batch. */
export function movedQuery(db: D1Database, tag: string): D1PreparedStatement {
  return db.prepare('SELECT 1 AS moved FROM moved_spaces WHERE tag = ?').bind(tag);
}
