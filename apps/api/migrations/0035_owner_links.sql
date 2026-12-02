-- Owner links (docs/security.md#owner-links): what lets the server delete an account's
-- newest uploads once it has stayed over its storage limit too long (docs/billing.md, "After
-- a plan ends"). Each is sealed with a key only the Worker holds (OWNER_LINK_KEY), with a
-- random nonce, so a copy of the database or a backup can't tell which account owns a space,
-- nor that two spaces or two photos have the same owner.

-- Which account owns each space: written the first time the space's own token (or its
-- phone's upload token) is used with a session. No time is kept.
CREATE TABLE space_owners (
  space TEXT PRIMARY KEY,
  sealed TEXT NOT NULL
);

-- Who uploaded each photo, and when: JSON {"a": account id, "t": ms}, sealed for the photo's
-- space and id. NULL for photos uploaded before this, or while the key isn't set.
ALTER TABLE photos ADD COLUMN uploader TEXT;
