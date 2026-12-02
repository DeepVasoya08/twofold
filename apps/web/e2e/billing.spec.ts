import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';

import type {
  BillingPayment,
  BillingStatus,
  ConfirmResponse,
  OverLimit,
  PaidPlanId,
  PlanChange,
} from '@arcafold/types';

import { goTo, signUp } from './helpers';

const DAY = 86_400_000;
const SUBSCRIPTION = 'sub_E2eTest1';
const KEY_ID = 'rzp_test_E2eKey';
const UPGRADE = 17_032;

/**
 * Razorpay and the server's billing answers, stubbed: the local Worker has no Razorpay keys.
 * The server's own billing logic is tested in apps/api/src/billing.test.ts.
 */
class FakeBilling {
  plan: PaidPlanId | null = null;
  renews = true;
  /** Whether Razorpay has the open Checkout as paid. */
  paid = false;
  /** What the open Checkout is for. */
  pending: PaidPlanId | null = null;
  subscribes: unknown[] = [];
  readonly paidUntil = Date.now() + 30 * DAY;
  paymentList: BillingPayment[] = [];
  overLimit: OverLimit | null = null;
  /** Settles when the subscribe answer may go out, so the waiting tab can be looked at. */
  holdSubscribe: Promise<unknown> = Promise.resolve();

  status(): BillingStatus {
    const base = {
      graceUntil: null,
      paymentFailed: false,
      available: true,
      scheduled: null,
      overLimit: this.overLimit,
    };
    if (!this.plan) {
      return {
        ...base,
        plan: 'free',
        period: null,
        paidUntil: null,
        renews: false,
        hasPayments: false,
      };
    }
    return {
      ...base,
      plan: this.plan,
      period: 'monthly',
      paidUntil: this.paidUntil,
      renews: this.renews,
      hasPayments: this.paymentList.length > 0,
    };
  }

  confirm(): ConfirmResponse {
    if (this.paid && this.pending) {
      const upgrade = this.plan !== null;
      this.plan = this.pending;
      this.pending = null;
      this.renews = true;
      this.paymentList.unshift({
        id: `pay_E2e${String(this.paymentList.length + 1)}`,
        at: Date.now(),
        plan: this.plan,
        period: 'monthly',
        amount: upgrade ? UPGRADE : 11_900,
        refunded: 0,
        currency: 'INR',
        status: 'paid',
        kind: upgrade ? 'upgrade' : 'plan',
        invoiceNumber: `ARC-2026-0000${String(this.paymentList.length + 1)}`,
      });
      return { ...this.status(), confirmed: true };
    }
    return { ...this.status(), confirmed: false };
  }

  change(plan: PaidPlanId): PlanChange {
    if (!this.plan) {
      return { kind: 'new', plan, period: 'monthly', startsAt: null, upfront: null, price: 11_900 };
    }
    if (plan === this.plan) {
      return {
        kind: 'resume',
        plan,
        period: 'monthly',
        startsAt: this.paidUntil,
        upfront: null,
        price: 11_900,
      };
    }
    return {
      kind: 'upgrade',
      plan,
      period: 'monthly',
      startsAt: this.paidUntil,
      upfront: UPGRADE,
      price: 44_900,
    };
  }

  async install(page: Page): Promise<void> {
    const json = (route: Route, body: unknown) => route.fulfill({ json: body });
    await page.route('**/api/account/billing', (route) => json(route, this.status()));
    await page.route('**/api/account/billing/payments', (route) =>
      json(route, { payments: this.paymentList }),
    );
    await page.route('**/api/account/billing/change?*', (route) => {
      const plan = new URL(route.request().url()).searchParams.get('plan') as PaidPlanId;
      return json(route, this.change(plan));
    });
    await page.route('**/api/account/billing/subscribe', async (route) => {
      await this.holdSubscribe;
      const body = route.request().postDataJSON() as { plan: PaidPlanId };
      this.subscribes.push(body);
      this.pending = body.plan;
      return json(route, { subscriptionId: SUBSCRIPTION, keyId: KEY_ID });
    });
    await page.route('**/api/account/billing/confirm', (route) => json(route, this.confirm()));
    await page.route('**/api/account/billing/cancel', (route) => {
      this.renews = false;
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

test('buying a plan opens the payment page in a new tab, then shows the plan, payments and invoice', async ({
  page,
}) => {
  const billing = new FakeBilling();
  await billing.install(page);
  await signUp(page);
  await goTo(page, 'Settings');
  await expect(page.getByText('Free plan')).toBeVisible();
  // No payments yet, so no Payments page in the sidebar.
  await expect(page.getByRole('link', { name: 'Payments' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Get more storage' }).click();
  await expect(page).toHaveURL('/settings/plans');
  await expect(page.getByRole('heading', { name: 'Plans' })).toBeVisible();
  await expect(page.getByText('₹119 a month')).toBeVisible();

  // Yearly shows the yearly prices, and yearly Max isn't sold as a subscription.
  await page.getByRole('radio', { name: /Yearly/ }).click();
  await expect(page.getByText('₹1,309 a year')).toBeVisible();
  await expect(page.getByText('Yearly Max is coming soon')).toBeVisible();
  await page.getByRole('radio', { name: 'Monthly' }).click();

  let answer: (value: unknown) => void = Boolean;
  billing.holdSubscribe = new Promise((resolve) => {
    answer = resolve;
  });
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Choose Plus' }).click();
  const payTab = await popup;
  // The tab says what it's waiting for, instead of staying blank.
  await expect(payTab.getByRole('heading', { name: 'Getting your payment ready…' })).toBeVisible();
  expect(payTab.url()).toBe('about:blank');
  answer(undefined);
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
  await expect(page.getByRole('button', { name: 'Upgrade to Pro' })).toBeVisible();
  expect(billing.subscribes).toEqual([{ plan: 'plus', period: 'monthly' }]);

  // The plan sits under Storage in Settings; payments are their own page.
  await goTo(page, 'Settings');
  await expect(page.getByText('Plus plan · ₹119 a month')).toBeVisible();
  await expect(page.getByText(/Renews on/)).toBeVisible();
  await expect(page.getByText('Payment history')).toHaveCount(0);

  await page.getByRole('link', { name: 'Payments' }).click();
  await expect(page).toHaveURL('/payments');
  await expect(page.getByRole('heading', { name: 'Payments' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Plus, monthly' })).toBeVisible();
  await page.getByRole('button', { name: 'Invoice ARC-2026-00001' }).click();
  const invoice = page.getByRole('article', { name: 'Invoice details' });
  await expect(invoice).toContainText('ARC-2026-00001');
  await expect(invoice).toContainText('Arcafold Plus plan, monthly');
  await expect(invoice).toContainText('₹119');
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
});

test('a plan is upgraded for the difference, cancelled, and kept from Plans', async ({ page }) => {
  const billing = new FakeBilling();
  billing.plan = 'plus';
  billing.paymentList = [];
  await billing.install(page);
  await signUp(page);
  await goTo(page, 'Settings');
  await page.getByRole('button', { name: 'Plans' }).click();
  await expect(page.getByText(/You’re on Plus/)).toBeVisible();

  // Upgrading shows the server's amount first, and pays only that.
  await page.getByRole('button', { name: 'Upgrade to Pro' }).click();
  const dialog = page.getByRole('dialog', { name: 'Upgrade to Pro' });
  await expect(dialog).toContainText('You pay ₹170.32 today');
  await expect(dialog).toContainText('Then it renews at ₹449 a month');
  const popup = page.waitForEvent('popup');
  await dialog.getByRole('button', { name: 'Pay ₹170.32' }).click();
  const payTab = await popup;
  await expect.poll(() => payTab.url()).toContain('https://pay.arcafold.com/checkout#');
  billing.paid = true;
  await payTab.close();
  await expect(page.getByText('You’re on Pro now')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.plan-card.is-current')).toContainText('Pro');
  expect(billing.subscribes).toEqual([{ plan: 'pro', period: 'monthly' }]);

  // Cancel is on Plans, and a cancelled plan can be kept.
  await page.getByRole('button', { name: 'Cancel plan' }).click();
  await expect(page.getByText(/You keep Pro until/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel plan' }).click();
  await expect(page.getByText(/Plan cancelled\. It keeps working until/)).toBeVisible();
  await expect(page.getByText(/Pro ends on .*/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keep Pro' })).toBeVisible();

  await page.getByRole('link', { name: 'Payments' }).click();
  await expect(page.getByRole('cell', { name: 'Upgrade to Pro' })).toBeVisible();
  await page.getByRole('button', { name: 'Invoice ARC-2026-00001' }).click();
  await expect(page.getByRole('article', { name: 'Invoice details' })).toContainText(
    'upgrade for the rest of the billing period',
  );
});

test('an account over Free after its plan ended sees when its newest uploads go', async ({
  page,
}) => {
  const billing = new FakeBilling();
  const deleteFrom = Date.UTC(2027, 2, 2, 6);
  billing.overLimit = { since: deleteFrom - 90 * DAY, deleteFrom };
  await billing.install(page);
  await signUp(page);
  await goTo(page, 'Settings');
  await expect(page.getByText(/uploads are paused/)).toBeVisible();
  await page.getByRole('button', { name: 'Get more storage' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'more than Free’s 1 GB' })).toContainText(
    'before 2 March 2027, or your newest uploads will be deleted',
  );
});

test('plans can’t be bought until Razorpay is set up on the server', async ({ page }) => {
  await signUp(page);
  await goTo(page, 'Settings');
  // The local Worker has no Razorpay keys, so the server says plans aren't available.
  await expect(page.getByText('Free plan')).toBeVisible();
  await expect(page.getByText('1 GB for everything your account stores.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Get more storage' })).toHaveCount(0);
});
