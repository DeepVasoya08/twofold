# Plans and billing

What a plan is, how the server decides an account's storage limit, and what's still to
come. The product decisions are in the payment design doc; this file describes the code.

## Plans

| Plan | Storage (whole account, every space) |
| ---- | ------------------------------------ |
| Free | 1 GB                                 |
| Plus | 50 GB                                |
| Pro  | 200 GB                               |
| Max  | 1 TB                                 |

`PLAN_IDS` and `PLAN_STORAGE` in `@arcafold/types` list them. A plan only ever sets one
thing, the account's storage limit. Every feature, the private space included, is on every
plan, so a plan says nothing about which spaces an account has.

Prices are in `PLAN_PRICES_INR` (paise, the full amount paid: Arcafold isn't registered under GST, so none is charged; a year costs 11 months). Every plan
and period is sold as a Razorpay subscription except yearly Max: at ₹24,739 it is above UPI
AutoPay's ₹15,000 limit for a debit without the buyer's approval, so it will be a one-time
yearly payment (`isSubscribable`; not built yet).

## How the limit is decided

- The `billing` table (migration 0032) holds one row per paid source, today a Razorpay
  subscription: the plan, the plan's `storage_bytes` when it was bought, `paid_until`, and
  `grace_until` after a failed renewal. It belongs to the account, never to a space.
- An account's limit is the largest `storage_bytes` among its rows whose `paid_until` or
  `grace_until` is in the future, and the Free plan's 1 GB otherwise (never less). When a
  plan ends, uploads stop until the account is under its limit again; what happens after
  three months is under [After a plan ends](#after-a-plan-ends).
- `reserveStorage` (`apps/api/src/account-counts.ts`) reads the limit from `billing`, then
  adds an upload's bytes to the account's counters only if the total stays within it, in one
  call that runs whole, so parallel uploads can't go over
  ([security.md](security.md#account-totals-live-outside-the-database)).
  `GET /api/account/storage` returns `{ used, limit }`, and the web and phone apps show that
  limit, the same in both spaces.
- Keeping `storage_bytes` on the row means a later change to a plan's size leaves existing
  subscribers as they are until they change plan. Each subscription also keeps the price it
  was created at, so a later price change doesn't make their payments look wrong.
- When storage is full, every route answers with the same words
  (`messages.storageFull`): no price, plan name or link, because the phone apps show it and
  must never point to a purchase (store rules).

## Razorpay

Razorpay's REST API is called with `fetch` (`apps/api/src/razorpay.ts`, no SDK). The browser
never tells the server what was paid: a plan only changes from Razorpay's signed
notifications, or from a subscription the server fetches from Razorpay itself.

### Routes

Account routes (session needed, never space routes, so they answer the same in every space):

| Route                                        | What it does                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/account/billing`                   | `BillingStatus`: plan, period, paid until, grace until, whether it renews, whether a renewal failed, a plan set up to start later (`scheduled`), whether there are any payments, and whether Razorpay is set up.                                                                                                                                |
| `GET /api/account/billing/payments`          | Payment history, newest first: paid, failed and refunded payments with our invoice numbers.                                                                                                                                                                                                                                                     |
| `GET /api/account/billing/change`            | `?plan=&period=` → `PlanChange`: what choosing that plan would do now (see Changing plans), shown before Checkout. 409 for the plan that already renews, or within an hour of a renewal.                                                                                                                                                        |
| `POST /api/account/billing/subscribe`        | `{ plan, period }` → `{ subscriptionId, keyId }` for Razorpay Checkout: a first plan, or a change worked out again on the server. A repeat for the same plan within an hour gets the same unpaid subscription back; one for another plan cancels the unpaid ones first, so only one Checkout can be paid. A per-account lock stops two at once. |
| `POST /api/account/billing/confirm`          | `{ subscriptionId }` after Checkout: the server fetches that subscription (the account's own only) from Razorpay and settles it, so the plan shows before the notification arrives. Answers the status plus `confirmed`.                                                                                                                        |
| `POST /api/account/billing/scheduled/cancel` | Undoes a plan set up to start later: its subscription is cancelled before it ever charges.                                                                                                                                                                                                                                                      |     |
| `POST /api/account/billing/cancel`           | Cancels every live subscription at Razorpay at once, so nothing charges again. The time already paid for is kept, so the plan runs to the end of its period.                                                                                                                                                                                    |

`POST /api/billing/razorpay` takes Razorpay's notifications, with no session. In order:

1. The `X-Razorpay-Signature` header must be the HMAC-SHA256 (hex) of the raw body under
   the webhook secret (`webhookSignatureMatches` in `@arcafold/crypto/webcrypto`), checked
   before anything in the body is read. Bodies over 64 KB are refused.
2. A notification whose `X-Razorpay-Event-Id` was already handled is answered with 200 and
   nothing else. Ids are kept for 30 days.
3. For `subscription.*`, a payment at the plan's price is recorded for payment history. The
   server then fetches the subscription from Razorpay and settles it (below). A payment of
   another amount or currency only counts while the subscription has charged nothing (an
   upgrade's up-front charge, or Razorpay's refunded mandate check); after that it changes
   nothing. The
   notification's own copy of the subscription is never used, so the order notifications
   arrive in doesn't matter.
4. For `refund.*`, the payment's refunded amount is updated.
5. If Razorpay can't be reached, the answer is 503 and Razorpay sends it again later.

Notifications for subscriptions this server didn't create are ignored. Payloads, ids and
amounts are never logged.

### Applying a subscription

`applySubscription` (`apps/api/src/billing-db.ts`) is safe to repeat and to run in any order:

| Razorpay status          | What changes                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `active` (has charged)   | `paid_until` moves to the end of the current period; it never moves earlier. Grace is cleared.                |
| `pending`, `halted`      | A renewal failed: `grace_until` becomes `paid_until` + 7 days (never later on a repeat).                      |
| `cancelled`, `completed` | Keeps what is there; if no row exists yet (cancelled before we heard it was paid), adds the time it paid for. |
| others                   | Only our copy of the status changes.                                                                          |

It only applies a subscription that is ours, on the Razorpay plan we created it with.

`settle` (`apps/api/src/billing.ts`) then finishes a plan change, once Razorpay has the new
subscription past Checkout:

- For an upgrade, it fetches the payments on that subscription's invoices from Razorpay and
  looks for one captured at exactly the up-front amount we asked for, made before the
  subscription starts. Only then is it recorded (kind `upgrade`) and the bigger plan turned
  on until `starts_at`. Its first full charge carries it on from there as usual.
- The subscription it replaces is cancelled at Razorpay, so the old plan never charges again.
  Its paid time is kept.

### Changing plans

Razorpay can't change the plan of a subscription paid with UPI AutoPay, so every change is a
new subscription that replaces the current one (`billing_subscriptions.replaces`, migration
0033). `planChange` (`apps/api/src/plan-change.ts`) decides what choosing a plan does:

| Choosing                                        | What happens                                                                                                                                         |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Any plan, with no plan now                      | `new`: starts and charges at once.                                                                                                                   |
| A bigger plan                                   | `upgrade`: starts at once. Checkout charges the difference for the rest of the period; it renews at its own price from when the old plan would have. |
| A smaller plan, or the same plan's other period | `switch`: Checkout only sets up the mandate. It starts, and first charges, when the paid time ends. The old plan stops renewing.                     |
| The same plan, cancelled                        | `resume`: like a switch, to the same plan.                                                                                                           |
| Free                                            | Cancelling.                                                                                                                                          |

- **The difference** is the new plan's price spread evenly over its period, for the time left,
  less the old plan's price spread over its period, for the same time. It is worked out in
  paise and rounded down, and never under ₹1 (Razorpay's smallest charge). A plan in grace
  after a failed renewal has no time left, so there is nothing to credit: the new plan starts
  at once at its full price, and the failing one is cancelled once it is paid.
- **Within an hour of a renewal** no change is offered, so a change can't cross the old plan's
  renewal charge. A plan that ends within the hour without renewing counts as no plan.
- **One change at a time**: the subscribe lock covers changes, a new change cancels one set up
  for later, and unpaid subscriptions are asked about (and applied if paid) before anything.
- **Nothing changes until it's paid**: if Checkout isn't finished, or the up-front charge isn't
  captured at the right amount, the old plan stays as it is and keeps renewing.
- **Undo** (`scheduled/cancel`) cancels a plan set up for later. The current plan then ends
  when its paid time does, and can be kept again from Plans.
- Over the limit after a switch to a smaller plan: nothing is deleted, and uploads pause
  until the account is under the new plan's limit (the server's limit check). Plans says so
  before it. Over Free's limit after cancelling: the same, then
  [After a plan ends](#after-a-plan-ends). The cancel dialog says so.

### Payment history and invoice numbers

Each paid payment gets our invoice number, `ARC-<year>-<00001>`, by year in India time, from
`billing_counters` in the same transaction that records the payment, so two at once never
share or skip a number. Failed attempts are listed without a number. Payments and
subscriptions are kept when the account is deleted (`account_id` becomes NULL), since
payment records must be kept by law.

### Deleting an account

Asking to delete an account works like Cancel plan: every subscription that could still
charge it is cancelled at Razorpay, and paid time runs to the end of its period. If
Razorpay can't be reached, nothing is scheduled and the person is asked to try again, so
nobody is charged for an account on its way out. The account is erased 7 days later
([security.md](security.md#deleting-an-account)). Recovering it within those days leaves the
plan ending as after a cancel, so Keep <plan> on the web resumes it; the phone only shows
when it ends.

### Privacy

Razorpay only sees a random billing reference (`billing_customers.ref`, sent as the
subscription's `notes.ref`), the plan and the amount, plus whatever the buyer types into
Checkout. Never the account id, email or name, and nothing about spaces.

### Setup

Four Worker secrets, copied from the `production` environment's GitHub secrets by
`deploy.yml`. Until all four are set and valid, plans can't be bought
(`BillingStatus.available` is false) and notifications are refused.

| Secret                    | What it is                                                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RAZORPAY_KEY_ID`         | The API key id (`rzp_test_…` in test mode, `rzp_live_…` live).                                                                                     |
| `RAZORPAY_KEY_SECRET`     | The API key secret.                                                                                                                                |
| `RAZORPAY_WEBHOOK_SECRET` | The secret set on the webhook in Razorpay's dashboard (16 characters or more).                                                                     |
| `RAZORPAY_PLANS`          | JSON of Razorpay plan ids: `{"plus:monthly":"plan_…","plus:yearly":"plan_…","pro:monthly":"plan_…","pro:yearly":"plan_…","max:monthly":"plan_…"}`. |

In Razorpay's dashboard: create the five plans at the prices in `PLAN_PRICES_INR`, and add
a webhook to `https://arcafold.com/api/billing/razorpay` with the `subscription.*` and
`refund.processed` events.

## On the web

Everything about buying lives on the website. The phone apps never show a price, a plan to
buy or a link to one (store rules); they only show the plan and storage used.

- **Settings → Storage** (`components/PlanRow.tsx`) shows the plan in one row under the usage
  bar: its price and whether it renews, ends, switches or had a failed payment, with **Get
  more storage** (or **Plans**) while Razorpay is set up. It reads the same in both spaces.
- **Plans** (`/settings/plans`, `screens/Plans.tsx`) lists Free, Plus, Pro and Max as the same
  cards as the landing page (`components/PriceCard.tsx`), yearly first. Yearly Max says it is
  coming soon. A banner says where the plan stands, with
  **Cancel plan**, **Keep <plan>** or **Cancel the switch**. Each other plan has **Upgrade to**
  or **Switch to**; a change first shows what it does and costs (the server's `PlanChange`),
  and warns when the account stores more than the new plan allows.
- **Payments** (`/payments`, `screens/Payments.tsx`) is its own page, in the sidebar once the
  account has a payment (and linked from Plans, for phones): every payment, newest first.
- **Invoices** open from Payments in a dialog with our invoice number, the account's
  name and email, the plan and the amount. **Print or save as PDF** uses the browser's print
  window, which prints the invoice alone. No PDF library is needed.

### Offering more storage

Plans are offered where people decide, and in words they understand (decided with Deepu on
2026-12-02, after research on pricing pages and upgrade prompts):

- **Landing page** (`#pricing`): yearly first, shown per month with the year's total and the
  monthly total struck through; storage in photos as well as GB (about 4 MB a photo,
  `PLAN_PHOTOS`); Plus raised and marked Recommended; a button on every card. A paid plan's
  button goes to `/signup?plan=plus&period=yearly`.
- **After sign-up** (`/signup/plan`, `screens/ChoosePlan.tsx`): once the recovery key is saved,
  **Pick your storage** with the landing page's plan picked (Plus otherwise). **Continue**
  opens Razorpay; **Start with Free** goes to the library. Skipped while plans aren't on sale,
  if the status can't be loaded, for an account that has a plan, and after an invite link.
- **Nearly full** (`components/StorageNudge.tsx`): on Free from 80% used, at the top of the
  library and in Settings → Storage. **Not now** hides it for a week (a time in this browser's
  localStorage, nothing else); once full it can't be hidden.
- **Full** (`app/storage-offer.tsx`): when the server turns photos away (413), a dialog says
  how many didn't upload and offers Plus or Pro; once paid they upload again on their own
  (`Uploader.retryFull`). On a paid plan it points to Plans instead.

- **Email and the help page** reach people who only use a phone app, which can't say where
  plans are bought (store rules). The welcome and storage emails above link to Plans, and
  `arcafold.com/help` (`screens/Help.tsx`, `site/help.ts`, prerendered) answers "How do I get
  more storage?" and "Can I get a plan from the phone app?". The phone apps never link to it.
  Plans and Payments, opened signed out or locked, go through log in or unlock and come back
  (`next`).

All of these use `app/use-checkout.tsx`, the same payment flow as Plans. None of them uses
countdowns, made-up scarcity, a "most popular" claim or wording that shames saying no: India's
dark pattern guidelines (CCPA, 2023) forbid them, and they don't fit a privacy product.

### Paying on pay.arcafold.com

Razorpay Checkout needs Razorpay's own script in the page. That script never runs on
arcafold.com, where decrypted photos, keys and the session live. It runs on a separate origin
served by its own Worker, `arcafold-pay` (`apps/api/src/pay`, `wrangler.pay.jsonc`):

1. **Choose** opens a tab at once (so the browser allows it), cuts it off from Arcafold's tab
   (`opener = null`) and writes "Getting your payment ready…" into its blank page, then asks
   the server for a subscription. The tab stays on its blank page until then: both origins
   send `Cross-Origin-Opener-Policy: same-origin`, so once it reaches pay.arcafold.com the app
   could no longer send it the subscription.
2. The tab goes to `https://pay.arcafold.com/checkout#sub=…&key=…`. The fragment never reaches
   a server, and the page clears it from the address bar straight away. If the browser
   blocked the tab, Plans shows an **Open payment page** link instead.
3. The page checks both ids, loads Razorpay Checkout and opens it. When it's paid, the page
   tells the buyer to go back and closes itself.
4. Arcafold stays open and unlocked in its own tab. While it waits, it asks the server every
   few seconds, and whenever the tab comes back, to confirm the subscription with Razorpay
   (`POST /account/billing/confirm`). **I've paid** asks at once.

The pay Worker serves only `/checkout`, `/checkout.js` and `/checkout.css`, each with a policy
that allows Razorpay's hosts and nothing else. Every other address goes to arcafold.com. It has
no bindings or secrets, sees no Arcafold cookie (those belong to arcafold.com alone) and stores
nothing. `deploy.yml` deploys it after the backup Worker.

**One-time setup:** in Cloudflare, go to Workers & Pages → `arcafold-pay` → Settings →
Domains & Routes and add the custom domain `pay.arcafold.com`. This can only be done after the
first deploy has created the Worker.

## Emails and the hourly check

The main Worker runs `runBillingSweep` (`apps/api/src/billing-sweep.ts`) every hour from its
cron trigger (`wrangler.jsonc`). Each email goes once: `billing_notices` (migration 0034)
records a key per account (`receipt:<payment>`, `failed:<source>:<paid until>`, and so on),
and a send that fails lets its key go so the next hour tries again. Emails go to the account's
address only, never mention a space, and carry no sign-in links: the welcome and storage emails have a button to
`https://arcafold.com/settings/plans`, where people still sign in themselves (the others give
plain addresses of Plans and Payments, `apps/api/src/billing-mail.ts`). Dates are in India
time.

| Email                    | When                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------- |
| Payment received         | Each paid payment with an invoice number, within 3 days of it. Says what it was for and its invoice.      |
| We couldn't renew        | The plan that sets the limit goes into grace. Says until when it keeps working.                           |
| Your plan ends on …      | A plan that won't renew ends within 7 days, nothing is set up to follow it, and the account is over 1 GB. |
| Your plan has ended      | The last plan (and grace) ended 2 hours to 14 days ago, no subscription is live, and it's over 1 GB.      |
| N months/days until …    | 60, 30 and 7 days before the newest uploads go. After a gap, only the latest one due is sent.             |
| We deleted your newest … | After the hourly check deleted the newest uploads of an account whose three months were up.               |
| Welcome to Arcafold      | Right after sign-up (web or phone), sent by `/auth/signup`. What Free includes, and where plans are.      |
| You've used 80% …        | An upload takes an account on Free past 80% of 1 GB (`src/storage-notices.ts`). Once per account.         |
| Your storage is full     | An account on Free already 90% full is turned away (413). Once per account.                               |
| … is still full          | The hourly check, 7 days after "full", if it is still 90% full and on Free. Once; otherwise dropped.      |

Without email set up (staging), the check still keeps the over-limit clock, and sends nothing.

### After a plan ends

Decided 2026-12-01. When an account's last paid plan has ended and it stores more than Free's
1 GB (its counters' total plus any total not yet moved out of D1):

- `billing_over_limit` gets a row with `since`, the end of the plan's paid time or grace.
  Uploads are refused meanwhile by the usual limit check; everything stays, and can be
  viewed, downloaded and deleted.
- `BillingStatus.overLimit` carries `since` and `deleteFrom` (`since` + 90 days,
  `OVER_LIMIT_MS`). Settings and Plans say uploads are paused and give the date.
- The row goes, and the clock stops, at the first hourly check that finds the account within
  its limit again: by deleting enough, or by paying for a plan. A later plan that ends over
  the limit starts a new clock.
- From `deleteFrom`, the hourly check deletes the newest uploads until the account is back
  within its limit, at most once a day (`apps/api/src/over-limit-delete.ts`). Only photos
  the account uploaded into spaces it owns, as their sealed [owner
  links](security.md#owner-links) say: never anyone else's photos, never what it added to
  a library shared with it, and never photos uploaded before owner links (they have none).
  Their storage goes back to the account at once, and it gets an email saying how many went
  and whether uploads work again. Whatever is left over keeps uploads paused.

## Still to come

Yearly Max as a one-time payment (parked by Deepu on 2026-12-02; Max is monthly only), the
phone apps' plan display, and live Razorpay keys (test mode until Deepu says). The landing
page lists the plans (`#pricing`, see "Offering more storage"), and the Terms (`/terms#plans`) and Privacy Policy cover
payments, Razorpay and refunds.
