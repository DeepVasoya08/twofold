import { describe, expect, it } from 'vitest';

import type { BillingPayment, BillingStatus } from '@arcafold/types';

import {
  changeSummary,
  chooseLabel,
  formatInr,
  overLimitOn,
  paymentFor,
  paymentLine,
  paymentStatusText,
  planStatusLine,
  priceLine,
  storageLine,
} from './billing';

const JAN_1 = Date.UTC(2027, 0, 1, 6);

const status = (changes: Partial<BillingStatus>): BillingStatus => ({
  plan: 'plus',
  period: 'monthly',
  paidUntil: JAN_1,
  graceUntil: null,
  renews: true,
  paymentFailed: false,
  available: true,
  scheduled: null,
  hasPayments: true,
  overLimit: null,
  ...changes,
});

describe('prices', () => {
  it('show rupees with Indian grouping and no paise when whole', () => {
    expect(formatInr(11_900)).toBe('₹119');
    expect(formatInr(2_473_900)).toBe('₹24,739');
    expect(formatInr(4_950)).toBe('₹49.50');
    expect(priceLine('plus', 'monthly')).toBe('₹119 a month');
    expect(priceLine('pro', 'yearly')).toBe('₹4,939 a year');
  });

  it('name each plan’s storage', () => {
    expect(storageLine('free')).toBe('1 GB');
    expect(storageLine('plus')).toBe('50 GB');
    expect(storageLine('max')).toBe('1 TB');
  });
});

describe('planStatusLine', () => {
  it('says when a plan renews or ends', () => {
    expect(planStatusLine(status({}))).toBe(
      '50 GB for everything your account stores. Renews on 1 January 2027.',
    );
    expect(planStatusLine(status({ renews: false }))).toContain('Ends on 1 January 2027');
    expect(planStatusLine(status({ renews: false }))).not.toContain('Nothing is deleted');
  });

  it('explains a failed payment with the grace date', () => {
    const line = planStatusLine(
      status({ renews: false, paymentFailed: true, graceUntil: JAN_1 + 7 * 86_400_000 }),
    );
    expect(line).toContain('didn’t go through');
    expect(line).toContain('8 January 2027');
  });

  it('describes Free', () => {
    expect(
      planStatusLine(status({ plan: 'free', period: null, paidUntil: null, renews: false })),
    ).toBe('1 GB for everything your account stores.');
  });

  it('gives the date the newest uploads go, for an account over Free after its plan ended', () => {
    const line = planStatusLine(
      status({
        plan: 'free',
        period: null,
        paidUntil: null,
        renews: false,
        overLimit: { since: JAN_1 - 90 * 86_400_000, deleteFrom: JAN_1 },
      }),
    );
    expect(line).toContain('uploads are paused');
    expect(line).toContain('before 1 January 2027, or your newest uploads will be deleted');
  });
});

describe('paymentLine', () => {
  const payment: BillingPayment = {
    id: 'pay_A',
    at: JAN_1,
    plan: 'pro',
    period: 'yearly',
    amount: 493_900,
    refunded: 0,
    currency: 'INR',
    status: 'paid',
    kind: 'plan',
    invoiceNumber: 'ARC-2027-00001',
  };

  it('says what was paid for and how it went', () => {
    expect(paymentLine(payment)).toBe('Pro, yearly · Paid');
    expect(paymentLine({ ...payment, status: 'failed' })).toBe('Pro, yearly · Failed');
    expect(paymentLine({ ...payment, refunded: 10_000 })).toBe('Pro, yearly · Paid, ₹100 refunded');
    expect(paymentLine({ ...payment, status: 'refunded', refunded: 493_900 })).toBe(
      'Pro, yearly · Refunded',
    );
  });
});

describe('plan changes', () => {
  it('says a switch or a kept plan in the status line', () => {
    const switching = status({
      plan: 'pro',
      renews: false,
      scheduled: { plan: 'plus', period: 'monthly', startsAt: JAN_1 },
    });
    expect(planStatusLine(switching)).toContain(
      'On 1 January 2027 it switches to Plus, ₹119 a month.',
    );
    const kept = status({
      renews: false,
      scheduled: { plan: 'plus', period: 'monthly', startsAt: JAN_1 },
    });
    expect(planStatusLine(kept)).toContain('Renews on 1 January 2027');
  });

  it('sums up each kind of change with the server’s amounts', () => {
    const base = { plan: 'pro', period: 'monthly', price: 44_900 } as const;
    expect(
      changeSummary({ ...base, kind: 'upgrade', startsAt: JAN_1, upfront: 17_032 }, status({})),
    ).toBe(
      'Pro starts now. You pay ₹170.32 today: Pro for the rest of this period, less the unused part of Plus. Then it renews at ₹449 a month on 1 January 2027.',
    );
    expect(
      changeSummary(
        { ...base, plan: 'plus', price: 11_900, kind: 'switch', startsAt: JAN_1, upfront: null },
        status({ plan: 'pro' }),
      ),
    ).toBe(
      'Nothing to pay now. You keep Pro until 1 January 2027, then Plus starts at ₹119 a month.',
    );
    expect(
      changeSummary(
        { ...base, kind: 'resume', startsAt: JAN_1, upfront: null },
        status({ plan: 'pro' }),
      ),
    ).toBe('Nothing to pay now. Pro carries on and renews on 1 January 2027 at ₹449 a month.');
    expect(changeSummary({ ...base, kind: 'new', startsAt: null, upfront: null }, null)).toBe(
      'You pay ₹449 now, then ₹449 a month until you cancel.',
    );
  });

  it('labels each plan’s button by what it does', () => {
    const plus = status({});
    expect(chooseLabel('pro', 'monthly', plus)).toBe('Upgrade to Pro');
    expect(chooseLabel('plus', 'yearly', plus)).toBe('Switch to yearly');
    expect(chooseLabel('plus', 'monthly', status({ plan: 'pro' }))).toBe('Switch to Plus');
    expect(chooseLabel('plus', 'monthly', status({ plan: 'free' }))).toBe('Choose Plus');
  });

  it('knows when an account stores more than a plan allows', () => {
    expect(overLimitOn('free', 2 * 1024 ** 3)).toBe(true);
    expect(overLimitOn('plus', 2 * 1024 ** 3)).toBe(false);
  });

  it('names an upgrade’s charge in payment history', () => {
    const upgrade: BillingPayment = {
      id: 'pay_U',
      at: JAN_1,
      plan: 'pro',
      period: 'monthly',
      amount: 17_032,
      refunded: 0,
      currency: 'INR',
      status: 'paid',
      kind: 'upgrade',
      invoiceNumber: 'ARC-2027-00002',
    };
    expect(paymentFor(upgrade)).toBe('Upgrade to Pro');
    expect(paymentStatusText(upgrade)).toBe('Paid');
    expect(paymentStatusText({ ...upgrade, refunded: 100 })).toBe('Paid, ₹1 refunded');
  });
});
