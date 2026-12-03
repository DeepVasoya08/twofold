import { beforeEach, describe, expect, it } from 'vitest';

import { SUPPORT_LIMITS } from '@arcafold/types';
import type {
  CreateSupportTicketRequest,
  CreateSupportTicketResponse,
  Keyring,
  SignUpTicketResponse,
  SupportPassResponse,
  SupportTicketList,
} from '@arcafold/types';

import type { Env } from './env';
import { supportMessages } from './routes/support';
import { looksLike } from './support-files';
import { createTestCounters } from './test/counters';
import { createTestDb } from './test/d1';
import { Client, makeKeyring, newLoginKey } from './test/fixtures';
import { createTestR2 } from './test/r2';
import type { TestR2 } from './test/r2';

const SECRET = 'test-email-secret-that-is-long-enough-1234';
const SUPPORT = 'support@arcafold.com';

interface SentMail {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  attachments?: { filename: string; type: string; content: Uint8Array }[];
}

class TestMailbox {
  sent: SentMail[] = [];
  failTo: string | null = null;

  send(message: SentMail): Promise<{ messageId: string }> {
    if (message.to === this.failTo) return Promise.reject(new Error('down'));
    this.sent.push(message);
    return Promise.resolve({ messageId: String(this.sent.length) });
  }

  to(address: string): SentMail[] {
    return this.sent.filter((m) => m.to === address);
  }

  lastCode(to: string): string {
    const code = /\b(\d{6})\b/.exec(this.to(to).at(-1)?.text ?? '')?.[1];
    if (!code) throw new Error(`No code was sent to ${to}`);
    return code;
  }
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PDF = new TextEncoder().encode('%PDF-1.4 test');
/** The start of a phone camera's HEIC photo: an "ftyp" box with the heic brand. */
const HEIC = new TextEncoder().encode('\0\0\0\x18ftypheic\0\0\0\0mif1heic');

function base64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function ticketBody(extra: Partial<CreateSupportTicketRequest> = {}): CreateSupportTicketRequest {
  return {
    topic: 'uploads',
    subject: 'Backup stops after 20 photos',
    message: 'It stops when the screen turns off.',
    attachments: [],
    includeDevice: false,
    ...extra,
  };
}

let env: Env;
let mailbox: TestMailbox;
let keyring: Keyring;
let r2: TestR2;

beforeEach(async () => {
  const db = createTestDb();
  mailbox = new TestMailbox();
  const blobs = createTestR2();
  r2 = blobs.r2;
  env = {
    DB: db.db,
    BLOBS: blobs.bucket,
    COUNTERS: createTestCounters().namespace,
    EMAIL: mailbox as unknown as SendEmail,
    EMAIL_CODE_SECRET: SECRET,
  };
  keyring = await makeKeyring([newLoginKey(), newLoginKey(), newLoginKey()]);
});

/** A signed-in client whose account has a confirmed email. */
async function signedIn(email: string): Promise<Client> {
  const client = new Client(env);
  await client.request('POST', '/auth/signup/code', { email });
  const verify = await client.request('POST', '/auth/signup/verify', {
    email,
    code: mailbox.lastCode(email),
  });
  const { ticket } = await verify.json<SignUpTicketResponse>();
  const res = await client.request('POST', '/auth/signup', { email, name: 'Sam', keyring, ticket });
  expect(res.status).toBe(201);
  return client;
}

/** A signed-out client with a pass for `email`. */
async function passFor(client: Client, email: string): Promise<string> {
  expect((await client.request('POST', '/support/code', { email })).status).toBe(204);
  const res = await client.request('POST', '/support/verify', {
    email,
    code: mailbox.lastCode(email),
  });
  expect(res.status).toBe(200);
  return (await res.json<SupportPassResponse>()).pass;
}

async function list(client: Client): Promise<SupportTicketList> {
  const res = await client.request('GET', '/support/tickets');
  expect(res.status).toBe(200);
  return res.json<SupportTicketList>();
}

describe('signed in', () => {
  it('raises a ticket that reaches support, answers by email and shows in the list', async () => {
    const client = await signedIn('sam@example.com');
    const res = await client.request('POST', '/support/tickets', ticketBody());
    expect(res.status).toBe(201);
    const { ticket } = await res.json<CreateSupportTicketResponse>();
    expect(ticket).toMatchObject({ number: 'AF-1001', topic: 'uploads', status: 'open' });

    const [inbox] = mailbox.to(SUPPORT);
    expect(inbox?.subject).toBe('[AF-1001] Backup stops after 20 photos');
    expect(inbox?.replyTo).toBe('sam@example.com');
    expect(inbox?.text).toContain('It stops when the screen turns off.');
    expect(inbox?.text).toContain('Uploads and backup');
    const receipt = mailbox.to('sam@example.com').at(-1);
    expect(receipt?.subject).toBe('We got your ticket AF-1001');
    // The message itself isn't repeated back.
    expect(receipt?.text).not.toContain('screen turns off');

    expect(await list(client)).toEqual({ signedIn: true, tickets: [ticket] });
  });

  it('numbers tickets in order and lists the newest first', async () => {
    const client = await signedIn('sam@example.com');
    await client.request('POST', '/support/tickets', ticketBody({ subject: 'First' }));
    await client.request('POST', '/support/tickets', ticketBody({ subject: 'Second' }));
    const { tickets } = await list(client);
    expect(tickets.map((t) => [t.number, t.subject])).toEqual([
      ['AF-1002', 'Second'],
      ['AF-1001', 'First'],
    ]);
  });

  it('never shows one account’s tickets to another', async () => {
    const sam = await signedIn('sam@example.com');
    const kim = await signedIn('kim@example.com');
    await sam.request('POST', '/support/tickets', ticketBody());
    expect((await list(kim)).tickets).toEqual([]);
  });

  it('adds the device as the server reads it, only when asked', async () => {
    const client = await signedIn('sam@example.com');
    client.headers['user-agent'] = 'Mozilla/5.0 (Linux; Android 15) Chrome/131.0 Mobile';
    await client.request('POST', '/support/tickets', ticketBody({ appVersion: '59' }));
    expect(mailbox.to(SUPPORT).at(-1)?.text).not.toContain('Device');
    await client.request(
      'POST',
      '/support/tickets',
      ticketBody({ includeDevice: true, appVersion: '59' }),
    );
    expect(mailbox.to(SUPPORT).at(-1)?.text).toContain('Device: Arcafold 59 · Chrome on Android');
  });

  it('holds an account to a few tickets a day', async () => {
    const client = await signedIn('sam@example.com');
    for (let i = 0; i < SUPPORT_LIMITS.perDay; i++) {
      expect((await client.request('POST', '/support/tickets', ticketBody())).status).toBe(201);
    }
    const res = await client.request('POST', '/support/tickets', ticketBody());
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: supportMessages.tooMany });
  });

  it('takes the ticket back when support can’t be emailed', async () => {
    const client = await signedIn('sam@example.com');
    mailbox.failTo = SUPPORT;
    const res = await client.request('POST', '/support/tickets', ticketBody());
    expect(res.status).toBe(502);
    expect((await list(client)).tickets).toEqual([]);
  });
});

describe('attachments', () => {
  it('emails the files to support under plain names, and never stores them', async () => {
    const client = await signedIn('sam@example.com');
    const res = await client.request(
      'POST',
      '/support/tickets',
      ticketBody({
        attachments: [
          { type: 'image/png', data: base64(PNG) },
          { type: 'application/pdf', data: base64(PDF) },
          { type: 'image/heic', data: base64(HEIC) },
        ],
      }),
    );
    expect(res.status).toBe(201);
    const files = mailbox.to(SUPPORT).at(-1)?.attachments ?? [];
    expect(files.map((f) => [f.filename, f.type])).toEqual([
      ['attachment-1.png', 'image/png'],
      ['attachment-2.pdf', 'application/pdf'],
      ['attachment-3.heic', 'image/heic'],
    ]);
    expect(Array.from(files[0]?.content ?? [])).toEqual(Array.from(PNG));
    expect(r2.objects.size).toBe(0);
  });

  it('refuses a file that isn’t what its type says', async () => {
    const client = await signedIn('sam@example.com');
    const res = await client.request(
      'POST',
      '/support/tickets',
      ticketBody({ attachments: [{ type: 'image/png', data: base64(PDF) }] }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: supportMessages.badFiles });
    expect(mailbox.to(SUPPORT)).toEqual([]);
  });

  it('refuses more than three files', async () => {
    const client = await signedIn('sam@example.com');
    const file = { type: 'image/png' as const, data: base64(PNG) };
    const res = await client.request(
      'POST',
      '/support/tickets',
      ticketBody({ attachments: [file, file, file, file] }),
    );
    expect(res.status).toBe(400);
  });

  it('tells file types apart by their first bytes', () => {
    expect(looksLike('image/png', PNG)).toBe(true);
    expect(looksLike('application/pdf', PDF)).toBe(true);
    expect(looksLike('image/jpeg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    const webp = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ');
    expect(looksLike('image/webp', webp)).toBe(true);
    expect(looksLike('image/jpeg', PNG)).toBe(false);
    expect(looksLike('image/webp', new TextEncoder().encode('RIFF\0\0\0\0WAVE'))).toBe(false);
    expect(looksLike('image/heic', HEIC)).toBe(true);
    expect(looksLike('image/heif', new TextEncoder().encode('\0\0\0\x18ftypmif1'))).toBe(true);
    // A video shares the box layout but not the brand.
    expect(looksLike('image/heic', new TextEncoder().encode('\0\0\0\x18ftypisom'))).toBe(false);
    expect(looksLike('image/heic', PNG)).toBe(false);
  });
});

describe('signed out', () => {
  it('needs a confirmed email before a ticket is taken', async () => {
    const client = new Client(env);
    const none = await client.request('POST', '/support/tickets', ticketBody());
    expect(none.status).toBe(403);
    const forged = await client.request(
      'POST',
      '/support/tickets',
      ticketBody({ email: 'sam@example.com', pass: 'A'.repeat(43) }),
    );
    expect(forged.status).toBe(403);
    expect(mailbox.to(SUPPORT)).toEqual([]);
  });

  it('raises a ticket with a pass, then lists it once that email signs in', async () => {
    const client = new Client(env);
    const pass = await passFor(client, 'sam@example.com');
    const res = await client.request(
      'POST',
      '/support/tickets',
      ticketBody({ email: 'sam@example.com', pass, topic: 'signin' }),
    );
    expect(res.status).toBe(201);
    expect(mailbox.to(SUPPORT).at(-1)?.text).toContain('signed out, email confirmed');
    expect(await list(client)).toEqual({ signedIn: false, tickets: [] });

    const sam = await signedIn('sam@example.com');
    expect((await list(sam)).tickets.map((t) => t.topic)).toEqual(['signin']);
  });

  it('doesn’t take a pass for another email', async () => {
    const client = new Client(env);
    const pass = await passFor(client, 'sam@example.com');
    const res = await client.request(
      'POST',
      '/support/tickets',
      ticketBody({ email: 'kim@example.com', pass }),
    );
    expect(res.status).toBe(403);
  });

  it('refuses a wrong code', async () => {
    const client = new Client(env);
    await client.request('POST', '/support/code', { email: 'sam@example.com' });
    const code = mailbox.lastCode('sam@example.com');
    const wrong = code === '000000' ? '111111' : '000000';
    const res = await client.request('POST', '/support/verify', {
      email: 'sam@example.com',
      code: wrong,
    });
    expect(res.status).toBe(400);
  });

  it('is off until email is set up', async () => {
    const off: Env = { DB: env.DB, BLOBS: env.BLOBS, COUNTERS: env.COUNTERS };
    if (env.EMAIL) off.EMAIL = env.EMAIL;
    const client = new Client(off);
    const res = await client.request('POST', '/support/code', { email: 'sam@example.com' });
    expect(res.status).toBe(503);
    const ticket = await client.request('POST', '/support/tickets', ticketBody());
    expect(ticket.status).toBe(503);
  });
});

it('deletes an account’s tickets with the account', async () => {
  const sam = await signedIn('sam@example.com');
  await sam.request('POST', '/support/tickets', ticketBody());
  const signedOut = new Client(env);
  const pass = await passFor(signedOut, 'sam@example.com');
  await signedOut.request(
    'POST',
    '/support/tickets',
    ticketBody({ email: 'sam@example.com', pass }),
  );
  const { deleteAccount } = await import('./db');
  const row = await env.DB.prepare('SELECT id FROM accounts').first<{ id: string }>();
  await deleteAccount(env.DB, row?.id ?? '');
  const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM support_tickets').first<{
    n: number;
  }>();
  expect(left?.n).toBe(0);
});
