import { EMAIL_SECRET_MIN_LENGTH } from '@arcafold/crypto/webcrypto';

import type { Context } from 'hono';

import type { Env } from './env';

/** Who account email comes from. Replies go to a person, not to the no-reply address. */
export const MAIL_FROM = { name: 'Arcafold', email: 'no-reply@arcafold.com' } as const;

/**
 * The logo at the top of every email: the app icon, a static file of the site. Mail apps
 * that hide images until asked show the "Arcafold" name beside it either way.
 */
export const MAIL_LOGO_URL = 'https://arcafold.com/icon-192.png';
export const MAIL_REPLY_TO = 'support@arcafold.com';

export interface MailAttachment {
  filename: string;
  type: string;
  content: Uint8Array;
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Where replies go, when not to support (a ticket's sender, for the support inbox). */
  replyTo?: string;
  attachments?: MailAttachment[];
}

/** What email needs to work, once both the sender and the code secret are in place. */
export interface MailSetup {
  email: SendEmail;
  secret: string;
}

/** The sender and code secret, or null while email isn't set up for this Worker. */
export function mailSetup(env: Env): MailSetup | null {
  const secret = env.EMAIL_CODE_SECRET;
  if (!env.EMAIL || !secret || secret.length < EMAIL_SECRET_MIN_LENGTH) return null;
  return { email: env.EMAIL, secret };
}

/**
 * Sends one email. Returns false if it couldn't be sent; only the error's name is logged,
 * never the address, code or body.
 */
export async function sendMail(setup: MailSetup, mail: Mail): Promise<boolean> {
  try {
    await setup.email.send({
      from: MAIL_FROM,
      replyTo: mail.replyTo ?? MAIL_REPLY_TO,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      ...(mail.attachments?.length && {
        attachments: mail.attachments.map((file) => ({
          filename: file.filename,
          type: file.type,
          disposition: 'attachment' as const,
          content: file.content,
        })),
      }),
    });
    return true;
  } catch (error) {
    console.error('Email not sent', error instanceof Error ? error.name : 'unknown');
    return false;
  }
}

/**
 * Sends a notice without holding up the answer: the Worker keeps running until it's sent.
 * Where there is no execution context (tests), it's sent before answering instead.
 */
export async function sendNotice(c: Context, setup: MailSetup, mail: Mail): Promise<void> {
  let ctx: { waitUntil: (promise: Promise<unknown>) => void } | null;
  try {
    ctx = c.executionCtx;
  } catch {
    // Hono throws here when the app runs without a Worker context.
    ctx = null;
  }
  const sending = sendMail(setup, mail);
  if (ctx) ctx.waitUntil(sending);
  else await sending;
}
