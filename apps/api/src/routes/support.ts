import { Hono } from 'hono';
import type { Context } from 'hono';

import { randomBytes, toBase64Url } from '@arcafold/crypto/webcrypto';
import { SUPPORT_LIMITS } from '@arcafold/types';
import type {
  CreateSupportTicketResponse,
  SupportPassResponse,
  SupportTicketList,
} from '@arcafold/types';

import type { AccountRecord } from '../db';
import { findSession } from '../db';
import { describeDevice } from '../device';
import {
  HOUR_MS,
  MAX_SENDS_PER_ADDRESS,
  checkCode,
  codeMessages,
  codeScope,
  issueCode,
  swapForTicket,
} from '../email-codes';
import { countSendQuery, deleteStaleCodesQuery } from '../email-db';
import { mailSetup, sendMail, sendNotice } from '../mail';
import { confirmEmailMail } from '../mail-templates';
import { clientAddress } from '../proof';
import { messages, readBody } from '../respond';
import { createSupportTicketSchema, supportCodeSchema, supportVerifySchema } from '../schemas';
import { requestSessionHash } from '../session';
import type { AppEnv } from '../session';
import { countRecentTickets, deleteTicket, insertTicket, listTickets } from '../support-db';
import { readAttachments } from '../support-files';
import { supportInboxMail, ticketReceivedMail } from '../support-mail';

const DAY_MS = 24 * 60 * 60 * 1000;

export const supportMessages = {
  notReady: 'Tickets aren’t available yet. Write to support@arcafold.com instead.',
  confirmEmail: 'Confirm your email first.',
  tooMany: 'You’ve raised a lot of tickets today. We’ll get to them, or try again tomorrow.',
  badFiles: 'Attach up to 3 images or PDFs, 5 MB each and 10 MB in all.',
  notSent: 'Your ticket couldn’t be sent. Try again in a minute.',
} as const;

/**
 * Support tickets (docs/support.md). Open to everyone: signed in, a ticket belongs to the
 * account and replies go to its confirmed email; signed out, the email is confirmed with a
 * code first. Nothing here says which space someone was in.
 */
export const support = new Hono<AppEnv>();

/** The signed-in account, if the request has a live session and a confirmed email. */
async function signedInAccount(c: Context<AppEnv>): Promise<AccountRecord | null> {
  const hash = await requestSessionHash(c);
  if (!hash) return null;
  const session = await findSession(c.env.DB, hash, Date.now());
  return session?.account.emailVerified ? session.account : null;
}

/** Step 1 when signed out: a code to the email. The answer is the same for every address. */
support.post('/code', async (c) => {
  const setup = mailSetup(c.env);
  if (!setup) return c.json({ error: supportMessages.notReady }, 503);
  const body = await readBody(c, supportCodeSchema);
  if (!body) return c.json({ error: messages.badRequest }, 400);
  const now = Date.now();
  const fromHere = await codeScope(setup, 'support-from', await clientAddress(c));
  const [, counted] = await c.env.DB.batch([
    deleteStaleCodesQuery(c.env.DB, now),
    countSendQuery(c.env.DB, fromHere, now, now - HOUR_MS),
  ]);
  const sends = (counted?.results[0] as { sends: number } | undefined)?.sends ?? Infinity;
  if (sends > MAX_SENDS_PER_ADDRESS) return c.json({ error: codeMessages.tooMany }, 429);
  const result = await issueCode(
    c.env.DB,
    setup,
    {
      scope: await codeScope(setup, 'support', body.email),
      accountId: null,
      address: body.email,
      mail: (code) => confirmEmailMail(body.email, code),
    },
    now,
  );
  if (result === 'wait') return c.json({ error: codeMessages.wait }, 429);
  if (result === 'too-many') return c.json({ error: codeMessages.tooMany }, 429);
  if (result === 'not-sent') return c.json({ error: codeMessages.notSent }, 502);
  return c.body(null, 204);
});

/** Step 2 when signed out: the code, swapped for a pass that raises tickets for an hour. */
support.post('/verify', async (c) => {
  const setup = mailSetup(c.env);
  if (!setup) return c.json({ error: supportMessages.notReady }, 503);
  const body = await readBody(c, supportVerifySchema);
  if (!body) return c.json({ error: messages.badRequest }, 400);
  const now = Date.now();
  const scope = await codeScope(setup, 'support', body.email);
  const result = await checkCode(c.env.DB, setup, scope, body.email, body.code, now);
  if (result === 'run-out') return c.json({ error: codeMessages.runOut }, 400);
  if (result === 'wrong') return c.json({ error: codeMessages.wrong }, 400);
  const pass = await swapForTicket(
    c.env.DB,
    setup,
    scope,
    await codeScope(setup, 'support-pass', body.email),
    body.email,
    now,
  );
  return c.json<SupportPassResponse>({ pass });
});

support.post('/tickets', async (c) => {
  const setup = mailSetup(c.env);
  if (!setup) return c.json({ error: supportMessages.notReady }, 503);
  const body = await readBody(c, createSupportTicketSchema);
  if (!body) return c.json({ error: messages.badRequest }, 400);
  const now = Date.now();

  // Who it's from: the session's account, else an email confirmed with a pass.
  const account = await signedInAccount(c);
  let email: string;
  if (account) {
    email = account.email;
  } else {
    if (!body.email || !body.pass) return c.json({ error: supportMessages.confirmEmail }, 403);
    const scope = await codeScope(setup, 'support-pass', body.email);
    const result = await checkCode(c.env.DB, setup, scope, body.email, body.pass, now);
    if (result !== 'ok') return c.json({ error: supportMessages.confirmEmail }, 403);
    email = body.email;
  }

  const files = readAttachments(body.attachments);
  if (!files) return c.json({ error: supportMessages.badFiles }, 400);
  const recent = await countRecentTickets(c.env.DB, account?.id ?? null, email, now - DAY_MS);
  if (recent >= SUPPORT_LIMITS.perDay) return c.json({ error: supportMessages.tooMany }, 429);

  // The device as the server reads it, never as the app describes it, plus the app's version.
  const deviceName = describeDevice(c.req.header('user-agent')).name;
  const device = body.includeDevice
    ? [body.appVersion && `Arcafold ${body.appVersion}`, deviceName].filter(Boolean).join(' · ') ||
      null
    : null;

  const id = toBase64Url(randomBytes(16));
  const ticket = await insertTicket(c.env.DB, {
    id,
    accountId: account?.id ?? null,
    email,
    topic: body.topic,
    subject: body.subject,
    message: body.message,
    device,
    attachments: files.length,
    createdAt: now,
  });
  const info = {
    number: ticket.number,
    email,
    topic: body.topic,
    subject: body.subject,
    message: body.message,
    signedIn: account !== null,
    device,
    createdAt: now,
  };
  // The inbox copy is the ticket as far as support is concerned, so it must arrive. If it
  // can't be sent, the ticket is taken back and the person is told to try again.
  if (!(await sendMail(setup, supportInboxMail(info, files)))) {
    await deleteTicket(c.env.DB, id);
    return c.json({ error: supportMessages.notSent }, 502);
  }
  await sendNotice(c, setup, ticketReceivedMail(info));
  return c.json<CreateSupportTicketResponse>({ ticket }, 201);
});

/** The signed-in account's tickets. Signed out, an empty list rather than a 401. */
support.get('/tickets', async (c) => {
  const account = await signedInAccount(c);
  if (!account) return c.json<SupportTicketList>({ signedIn: false, tickets: [] });
  const tickets = await listTickets(c.env.DB, account.id, account.email);
  return c.json<SupportTicketList>({ signedIn: true, tickets });
});
