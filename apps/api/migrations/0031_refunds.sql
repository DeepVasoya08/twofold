-- Gives an upload's storage back to whoever uploaded it when someone else deletes it
-- (docs/security.md#who-gets-storage-back). Each new photo is tagged with an HMAC of its id
-- keyed with the uploader's token (for the space's own uploads, the token it was first used
-- with: see refund_keys below), which only a request holding that token can make again. No
-- token is stored in the clear, so the tag says nothing about who uploaded it. A photo
-- without one (from before this, or a phone's backup not yet sealed again) is the owner's.
ALTER TABLE photos ADD COLUMN refund_tag TEXT;

-- Storage owed back for photos that someone other than their uploader deleted. Each waits
-- in its space, as the photo did, until a request with the uploader's token takes it.
CREATE TABLE refunds (
  space TEXT NOT NULL,
  id TEXT NOT NULL,
  tag TEXT,
  size INTEGER NOT NULL,
  PRIMARY KEY (space, id)
);

-- The key a space's own uploads are tagged with is the token it was first used with. When
-- the main library moves to a new token (a new main password or recovery key), that first
-- token goes with it, sealed so that only the new token opens it (sealRefundKey), and the
-- owner's tags keep matching. A space that never moved has no row, and neither does one
-- that had nothing tagged when it last moved: its token is its key.
CREATE TABLE refund_keys (
  space TEXT PRIMARY KEY,
  sealed TEXT NOT NULL
);
