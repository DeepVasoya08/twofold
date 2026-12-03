-- Support tickets (docs/support.md). What people write here is meant for the support inbox,
-- so it is kept in the clear, unlike everything in a space. Attachments are only emailed,
-- never stored. Nothing says which space a ticket came from.
CREATE TABLE support_tickets (
  id TEXT PRIMARY KEY,
  -- Shown as AF-<number>. Starts at 1001.
  number INTEGER NOT NULL UNIQUE,
  -- The account that raised it, or NULL when raised while signed out. Deleting the account
  -- deletes its tickets, and those raised signed out with its email (db.ts deleteAccount).
  account_id TEXT REFERENCES accounts (id) ON DELETE CASCADE,
  -- Where replies go: the account's email then, or the confirmed address when signed out.
  email TEXT NOT NULL,
  topic TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  -- "Arcafold 59 · Chrome on Android" when the person chose to include it.
  device TEXT,
  attachments INTEGER NOT NULL DEFAULT 0,
  -- open, done or closed. Changed by hand for now (docs/support.md).
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'closed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX support_tickets_account ON support_tickets (account_id, created_at);
CREATE INDEX support_tickets_email ON support_tickets (email, created_at);
