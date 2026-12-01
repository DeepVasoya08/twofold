-- Changing plans (docs/billing.md). Razorpay can't change the plan of a UPI AutoPay
-- subscription, so a change is a new subscription that replaces the current one.

-- When the subscription's first full charge is (ms): the end of the plan it replaces. NULL
-- when it charged as soon as it was paid for.
ALTER TABLE billing_subscriptions ADD COLUMN starts_at INTEGER;
-- For an upgrade: what was charged up front (paise) for the bigger plan until starts_at, less
-- the unused time of the plan it replaces. NULL otherwise.
ALTER TABLE billing_subscriptions ADD COLUMN upfront INTEGER;
-- The subscription it replaces, cancelled once this one is paid for or set up.
ALTER TABLE billing_subscriptions ADD COLUMN replaces TEXT;

-- plan (a regular charge) or upgrade (the one-off charge for moving up mid-period).
ALTER TABLE billing_payments ADD COLUMN kind TEXT NOT NULL DEFAULT 'plan';
