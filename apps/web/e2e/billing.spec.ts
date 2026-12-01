import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';

import type { BillingPayment, BillingStatus } from '@arcafold/types';

import { goTo, signUp } from './helpers';

const DAY = 86_400_000;
const SUBSCRIPTION = 'sub_E2eTest1';
const KEY_ID = 'rzp_test_E2eKey';

/**
 * Razorpay and the server's billing answers, stubbed: the local Worker has no Razorpay keys.
 * The server's own billing logic is tested in apps/api/src/billing.test.ts.
 */
class FakeBilling {
  paid = false;
  cancelled = false;
  subscribes = 0;
  readonly paidUntil = Date.now() + 30 * DAY;

  status(): BillingStatus {
    if (!this.paid) {
      return {
        plan: 'free',
        period: null,
        paidUntil: null,
        graceUntil: null,
        renews: false,
        paymentFailed: false,
        available: true,
      };
    }
    return {
      plan: 'plus',
      period: 'monthly',
      paidUntil: this.paidUntil,
      graceUntil: null,
      renews: !this.cancelled,
      paymentFailed: false,
      available: true,
    };
  }

  payments(): BillingPayment[] {
    if (!this.paid) return [];
    return [
      {
        id: 'pay_E2e1',
        at: Date.now(),
        plan: 'plus',
        period: 'monthly',
        amount: 11_900,
        refunded: 0,
        currency: 'INR',
        status: 'paid',
        invoiceNumber: 'ARC-2026-00001',
      },
    ];
  }

  async install(page: Page): Promise<void> {
    const json = (route: Route, body: unknown) => route.fulfill({ json: body });
    await page.route('**/api/account/billing', (route) => json(route, this.status()));
    await page.route('**/api/account/billing/payments', (route) =>
      json(route, { payments: this.payments() }),
    );
    await page.route('**/api/account/billing/subscribe', (route) => {
      this.subscribes += 1;
      expect(route.request().postDataJSON()).toEqual({ plan: 'plus', period: 'monthly' });
      return json(route, { subscriptionId: SUBSCRIPTION, keyId: KEY_ID });
    });
    await page.route('**/api/account/billing/confirm', (route) => json(route, this.status()));
    await page.route('**/api/account/billing/cancel', (route) => {
      this.cancelled = true;
      return json(route, this.status());
    });
    // The payment page lives on its own origin; here it is a stand-in.
    await page
      .context()
      .route('https://pay.arcafold.com/**', (route) =>
        route.fulfill({ contentType: 'text/html', body: '<h1>Pay</h1>' }),
      );
  }
}

test('buying a plan opens the payment page in a new tab, then shows the plan, invoice and cancel', async ({
  page,
}) => {
  const billing = new FakeBilling();
  await billing.install(page);
  await signUp(page);
  await goTo(page, 'Settings');
  await expect(page.getByText('Free plan')).toBeVisible();
  await page.getByRole('button', { name: 'Get more storage' }).click();
  await expect(page).toHaveURL('/settings/plans');
  await expect(page.getByRole('heading', { name: 'Plans' })).toBeVisible();
  await expect(page.getByText('₹119 a month')).toBeVisible();

  // Yearly shows the yearly prices, and yearly Max isn't sold as a subscription.
  await page.getByRole('radio', { name: /Yearly/ }).click();
  await expect(page.getByText('₹1,309 a year')).toBeVisible();
  await expect(page.getByText('Yearly Max is coming soon')).toBeVisible();
  await page.getByRole('radio', { name: 'Monthly' }).click();

  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Choose Plus' }).click();
  const payTab = await popup;
  await expect.poll(() => payTab.url()).toContain('https://pay.arcafold.com/checkout#');
  const fragment = new URLSearchParams(new URL(payTab.url()).hash.slice(1));
  expect(fragment.get('sub')).toBe(SUBSCRIPTION);
  expect(fragment.get('key')).toBe(KEY_ID);
  await expect(page.getByText('Finish paying in the other tab')).toBeVisible();
  // Arcafold stays open and unlocked while the buyer pays.
  await expect(page.getByRole('heading', { name: 'Plans' })).toBeVisible();

  // Not paid yet: asking changes nothing.
  await page.getByRole('button', { name: 'I’ve paid' }).click();
  await expect(page.getByText('hasn’t confirmed the payment yet')).toBeVisible();

  // Razorpay takes the payment; the page notices on its own.
  billing.paid = true;
  await payTab.close();
  await expect(page.getByText('You’re on Plus now')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.plan-card.is-current')).toContainText('Plus');
  await expect(page.getByRole('button', { name: /^Choose/ })).toHaveCount(0);
  expect(billing.subscribes).toBe(1);

  await goTo(page, 'Settings');
  await expect(page.getByText('Plus plan · ₹119 a month')).toBeVisible();
  await expect(page.getByText(/Renews on/)).toBeVisible();

  await page.getByRole('button', { name: 'Invoice ARC-2026-00001' }).click();
  const invoice = page.getByRole('article', { name: 'Invoice details' });
  await expect(invoice).toContainText('ARC-2026-00001');
  await expect(invoice).toContainText('Arcafold Plus plan, monthly');
  await expect(invoice).toContainText('₹119');
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Cancel plan' }).click();
  await expect(page.getByText(/You keep your plan until/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel plan' }).click();
  await expect(page.getByText(/Plan cancelled\. It keeps working until/)).toBeVisible();
  await expect(page.getByText(/Ends on .*won’t renew/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel plan' })).toHaveCount(0);
});

test('plans can’t be bought until Razorpay is set up on the server', async ({ page }) => {
  await signUp(page);
  await goTo(page, 'Settings');
  // The local Worker has no Razorpay keys, so the server says plans aren't available.
  await expect(page.getByText('Free plan')).toBeVisible();
  await expect(page.getByText('1 GB for everything your account stores.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Get more storage' })).toHaveCount(0);
});
