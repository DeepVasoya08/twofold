-- Deleting an account waits 7 days (docs/security.md#deleting-an-account). Until then the
-- owner can sign in, look and download, or take it back; nothing can change.
ALTER TABLE accounts ADD COLUMN delete_at INTEGER;
CREATE INDEX accounts_delete_at ON accounts (delete_at) WHERE delete_at IS NOT NULL;

-- The spaces of an account waiting to be deleted, so members of what it shares see the date
-- and can't add to what is about to go. The date is sealed with the Worker's owner link key,
-- so a copy of the database can't match a space to its account by the time.
CREATE TABLE closing_spaces (
  space TEXT PRIMARY KEY,
  sealed TEXT NOT NULL
);

-- What the account had joined (member token hashes), sealed the same way, so those
-- memberships can be ended when it is erased. Gone with the account.
CREATE TABLE account_deletions (
  account_id TEXT PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  joined TEXT
);
