# Help and support tickets

Help is answers first. People search or browse the answers, and the way to raise a ticket
comes after the answers: once an answer didn't help ("Did this fix it?" → No, which shows two related
answers before "Raise a ticket"), when a search finds nothing, or from one plain line after
all the answers ("Still stuck after reading the answers? Raise a ticket"; on the phone it sits
at the foot of the screen, above the phone's own buttons). The ticket form suggests
answers that match its subject as it's typed. Replies go by email from the support inbox.

## Where it is

- **Web**: arcafold.com/help, also from Settings → Help (`apps/web/src/screens/Help.tsx`, prerendered) and
  `/help/ticket` (`SupportTicket.tsx`). The answers are the shared ones plus the website's
  own about plans and payments (`apps/web/src/site/help.ts`).
- **Phone**: Settings → Help, and "Need help?" on the sign-in and unlock screens
  (`apps/mobile/src/screens/HelpScreen.tsx`, `TicketScreen.tsx`). Only the shared answers
  show: nothing about prices or buying (docs/mobile.md, "Plans").
- The shared answers and the search live in `packages/core/src/support/help.ts`. Help looks
  and works the same in either space, and tickets never say which space someone was in.

## Tickets (`apps/api/src/routes/support.ts`)

- `POST /api/support/tickets`: topic, subject (120), message (4,000), up to 3 attachments
  (JPEG, PNG, WebP, HEIC/HEIF or PDF; 5 MB each, 10 MB in all) and whether to include the device.
  Signed in, the ticket belongs to the account and replies go to its confirmed email.
  Signed out, the email is confirmed first: `POST /api/support/code` sends a 6-digit code
  and `POST /api/support/verify` swaps it for a pass, good for an hour, that the ticket
  carries. Codes follow the account email rules (docs/email.md), plus 20 an hour per
  internet address.
- Each account or email can raise 5 tickets a day. The server checks every attachment's
  first bytes match its type, and names them `attachment-1.png` and so on, never by the
  person's file name.
- The ticket goes to support@arcafold.com as an email (subject `[AF-1042] …`, reply-to the
  person), with the attachments on it. **Attachments are never stored**: not in R2, not in
  D1. If that email can't be sent, the ticket is taken back and the person is asked to try
  again. The person gets a "we got your ticket" email that doesn't repeat their message.
- With "include device" ticked, the ticket says the app (`web`, or the phone app and
  Android's version) and the browser and system the server reads from the User-Agent.
- `GET /api/support/tickets` lists the signed-in account's tickets (and those raised signed
  out with its confirmed email), newest first. Signed out, it answers an empty list rather
  than a 401.
- D1 keeps tickets in `support_tickets` (migration 0036): number, account, email, topic,
  subject, message, device, how many files, status and times. Deleting an account deletes
  its tickets, including any raised signed out with its email.

## Privacy

Tickets are the one place Arcafold keeps what people write in the clear: they are written
to the support team. Both forms say so, warn never to include a password or recovery key,
and suggest cropping private photos out of screenshots. Support can't unlock photos or
reset passwords, and the forms and emails say that too.

## Changing a ticket's status

There is no admin page yet. Statuses are **Open** (being looked at), **Done** (fixed or
answered) and **Closed** (ended without a fix, like a duplicate or no reply). Change one
with Wrangler, from `apps/api`:

```sh
pnpm exec wrangler d1 execute DB --remote --command \
  "UPDATE support_tickets SET status = 'done', updated_at = unixepoch() * 1000 WHERE number = 1042"
```

The person sees the new status in Help next time they open it.
