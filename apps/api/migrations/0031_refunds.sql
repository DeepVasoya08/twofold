-- Gives an upload's storage back to whoever uploaded it when someone else deletes it
-- (docs/security.md#who-gets-storage-back). Each new photo is tagged with an HMAC of its id
-- keyed with the token it was uploaded with, which only a request with that same token can
-- make again. No token is stored, so the tag says nothing about who uploaded it. A photo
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
