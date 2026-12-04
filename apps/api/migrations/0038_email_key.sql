-- One inbox, one account. email_key is the address without what mail providers ignore when
-- they deliver: a "+tag" anywhere, and for Gmail the dots and the googlemail.com spelling.
-- The API (apps/api/src/email-address.ts, emailKey) sets it on every new account and email
-- change; this fills it for accounts made before, with the same rules.
ALTER TABLE accounts ADD COLUMN email_key TEXT;

WITH parts AS (
  SELECT id, created_at,
    substr(email, 1, instr(email, '@') - 1) AS local,
    substr(email, instr(email, '@') + 1) AS domain
  FROM accounts
),
tagless AS (
  SELECT id, created_at, domain,
    CASE WHEN instr(local, '+') > 1 THEN substr(local, 1, instr(local, '+') - 1) ELSE local END AS local
  FROM parts
),
keyed AS (
  SELECT id, created_at,
    CASE WHEN domain IN ('gmail.com', 'googlemail.com') THEN replace(local, '.', '') || '@gmail.com'
      ELSE local || '@' || domain END AS email_key
  FROM tagless
),
ranked AS (
  SELECT id, email_key, ROW_NUMBER() OVER (PARTITION BY email_key ORDER BY created_at, id) AS n
  FROM keyed
)
-- When older accounts already share a key, the oldest gets it and the others get one of their
-- own that no address can match, so they keep working as before and nothing is lost.
UPDATE accounts SET email_key = (
  SELECT CASE WHEN ranked.n = 1 THEN ranked.email_key ELSE 'legacy:' || ranked.id END
  FROM ranked WHERE ranked.id = accounts.id
);

CREATE UNIQUE INDEX accounts_by_email_key ON accounts (email_key);
