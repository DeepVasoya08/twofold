-- Billing emails and the over-limit clock (docs/billing.md, "Emails" and "After a plan
-- ends"). Both belong to the account, never to a space.

-- What the hourly billing check has already done for an account, so each email goes once:
-- receipt:<payment id>, failed:<source>:<paid until>, ending:<source>:<paid until>,
-- ended:<end>, warn<days left>:<since>. An `ended` key is kept even when no email was due,
-- so the account isn't looked at again for that ending.
CREATE TABLE billing_notices (
  account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, key)
);

-- Accounts whose last paid plan ended while they stored more than the Free plan allows.
-- Uploads are refused meanwhile (the limit check). Three months after `since`, the newest
-- uploads go until the account is under the limit. The row goes as soon as the account is
-- under its limit again, by deleting or paying.
CREATE TABLE billing_over_limit (
  account_id TEXT PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  -- When the last paid plan (and its grace) ended, in ms.
  since INTEGER NOT NULL
);
