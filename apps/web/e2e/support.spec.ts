import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import type { CreateSupportTicketRequest, SupportTicketSummary } from '@arcafold/types';

import { goTo, signUp } from './helpers';

/**
 * The local Worker has no email set up, so support tickets are off there. These tests stand
 * in for the support routes to drive the screens; the API's own tests cover the server.
 */
interface SupportServer {
  raised: CreateSupportTicketRequest[];
  codesSent: string[];
}

const EARLIER: SupportTicketSummary = {
  number: 'AF-1017',
  topic: 'storage',
  subject: 'Invoice shows the wrong name',
  status: 'done',
  createdAt: Date.UTC(2026, 10, 28),
  updatedAt: Date.UTC(2026, 10, 29),
};

async function standInForSupport(page: Page, signedIn: boolean): Promise<SupportServer> {
  const server: SupportServer = { raised: [], codesSent: [] };
  await page.route('**/api/support/tickets', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ json: { signedIn, tickets: signedIn ? [EARLIER] : [] } });
      return;
    }
    const body = route.request().postDataJSON() as CreateSupportTicketRequest;
    server.raised.push(body);
    const now = Date.now();
    await route.fulfill({
      status: 201,
      json: {
        ticket: {
          number: 'AF-1042',
          topic: body.topic,
          subject: body.subject,
          status: 'open',
          createdAt: now,
          updatedAt: now,
        },
      },
    });
  });
  await page.route('**/api/support/code', async (route) => {
    server.codesSent.push((route.request().postDataJSON() as { email: string }).email);
    await route.fulfill({ status: 204 });
  });
  await page.route('**/api/support/verify', async (route) => {
    const { code } = route.request().postDataJSON() as { code: string };
    await route.fulfill(
      code === '123456'
        ? { json: { pass: 'A'.repeat(43) } }
        : { status: 400, json: { error: 'That code isn’t right.' } },
    );
  });
  return server;
}

test('answers come first: a ticket is offered only after an answer didn’t help', async ({
  page,
}) => {
  await standInForSupport(page, false);
  await page.goto('/help');
  // The only way to a ticket on the first screen is a line after every answer.
  await expect(page.getByRole('heading', { level: 1, name: 'How can we help?' })).toBeVisible();
  const raise = page.getByRole('link', { name: 'Raise a ticket' });
  await expect(raise).toHaveCount(1);
  await expect(page.locator('.help__still')).toContainText(
    'Still stuck after reading the answers?',
  );
  await expect(page.locator('.help__still').getByRole('link')).toHaveAttribute(
    'href',
    '/help/ticket',
  );

  // Searching finds the answer.
  await page.getByLabel('Search help').fill('backup stops when locked');
  const answer = page.locator('details[open]').first();
  await expect(answer).toContainText('Does backup keep going when Arcafold is locked or closed?');

  // "No" shows related answers first, then the way to a ticket.
  await answer.getByRole('button', { name: 'No' }).click();
  await expect(answer.getByText('Try one of these first')).toBeVisible();
  await answer.getByRole('link', { name: 'Raise a ticket' }).click();
  await expect(page).toHaveURL('/help/ticket?topic=uploads&from=backup-locked');
});

test('Help says how to delete an account, with a way to Settings', async ({ page }) => {
  await page.goto('/help');
  await page.getByLabel('Search help').fill('delete my account');
  const answer = page.locator('details[open]').first();
  await expect(answer).toContainText('How do I delete my account?');
  await expect(answer).toContainText('choose Delete account at the bottom');
  await expect(answer.getByRole('link', { name: 'Open Settings' })).toHaveAttribute(
    'href',
    '/settings',
  );
});

test('a search with no answers offers a ticket', async ({ page }) => {
  await page.goto('/help');
  await page.getByLabel('Search help').fill('zebra crossing');
  await expect(page.getByRole('heading', { name: 'No answers match that' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Raise a ticket' })).toHaveAttribute(
    'href',
    '/help/ticket',
  );
});

test('signed out, the email is confirmed with a code before the ticket', async ({ page }) => {
  const server = await standInForSupport(page, false);
  await page.goto('/help/ticket?topic=signin&from=forgot-password');
  await page.getByLabel('Your email').fill('sam@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  expect(server.codesSent).toEqual(['sam@example.com']);

  await page.getByLabel('Code').fill('000000');
  await page.getByRole('button', { name: 'Confirm code' }).click();
  await expect(page.getByText('That code isn’t right.')).toBeVisible();
  await page.getByLabel('Code').fill('123456');
  await page.getByRole('button', { name: 'Confirm code' }).click();

  await expect(page.getByLabel('Topic')).toHaveValue('signin');
  await expect(page.getByText('We reply by email to sam@example.com')).toBeVisible();
  await page.getByLabel('Subject').fill('Lost my recovery key');
  // Matching answers show while the subject is typed.
  await expect(
    page.getByRole('complementary').getByRole('link', { name: 'Can I get a new recovery key?' }),
  ).toBeVisible();
  await page.getByLabel('What happened?').fill('I can still sign in on my laptop.');
  await page.getByRole('button', { name: 'Send ticket' }).click();

  await expect(page.getByRole('heading', { name: 'Ticket sent' })).toBeVisible();
  await expect(page.getByText('AF-1042')).toBeVisible();
  expect(server.raised).toEqual([
    {
      topic: 'signin',
      subject: 'Lost my recovery key',
      message: 'I can still sign in on my laptop.',
      attachments: [],
      includeDevice: true,
      appVersion: 'web',
      email: 'sam@example.com',
      pass: 'A'.repeat(43),
    },
  ]);
});

test('signed in, Help lists your tickets and a ticket carries its screenshot', async ({ page }) => {
  await signUp(page);
  const server = await standInForSupport(page, true);
  // Settings leads to Help.
  await goTo(page, 'Settings');
  await page.getByRole('button', { name: 'Open help' }).click();
  await expect(page).toHaveURL('/help');
  const tickets = page.getByRole('region', { name: 'Your tickets' });
  await expect(tickets).toContainText('AF-1017');
  await expect(tickets).toContainText('Invoice shows the wrong name');
  await expect(tickets).toContainText('Done');

  await page.goto('/help/ticket?topic=uploads');
  // No email step: replies go to the account's email.
  await expect(page.getByLabel('Your email')).toHaveCount(0);
  await page.getByLabel('Subject').fill('Backup stops after 20 photos');
  await page.getByLabel('What happened?').fill('It stops when the screen turns off.');
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  await page.getByLabel('Attach files').setInputFiles([
    { name: 'screen.png', mimeType: 'image/png', buffer: png },
    // Browsers often give HEIC photos no type; the name says what they are.
    { name: 'IMG_0042.HEIC', mimeType: '', buffer: png },
    { name: 'clip.gif', mimeType: 'image/gif', buffer: png },
  ]);
  const attached = page.getByRole('list', { name: 'Attached files' });
  await expect(attached).toContainText('screen.png');
  await expect(attached).toContainText('IMG_0042.HEIC');
  await expect(page.getByText('Attach photos (JPEG, PNG, WebP or HEIC) or PDFs.')).toBeVisible();
  await page.getByLabel('Include my browser and device type').uncheck();
  await page.getByRole('button', { name: 'Send ticket' }).click();

  await expect(page.getByRole('heading', { name: 'Ticket sent' })).toBeVisible();
  expect(server.raised).toHaveLength(1);
  expect(server.raised[0]).toMatchObject({
    topic: 'uploads',
    includeDevice: false,
    attachments: [
      { type: 'image/png', data: png.toString('base64') },
      { type: 'image/heic', data: png.toString('base64') },
    ],
  });
  expect(server.raised[0]?.email).toBeUndefined();
});
