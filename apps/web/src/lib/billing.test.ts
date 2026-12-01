import { describe, expect, it } from 'vitest';

import type { BillingPayment, BillingStatus } from '@arcafold/types';

import { formatInr, paymentLine, planStatusLine, priceLine, storageLine } from './billing';

const JAN_1 = Date.UTC(2027, 0, 1, 6);

const status = (changes: Partial<BillingStatus>): BillingStatus => ({
  plan: 'plus',
  period: 'monthly',
  paidUntil: JAN_1,
  graceUntil: null,
  renews: true,
  paymentFailed: false,
  available: true,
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
  it('says when a plan renews or ends, and that ending deletes nothing', () => {
    expect(planStatusLine(status({}))).toBe(
      '50 GB for everything your account stores. Renews on 1 January 2027.',
    );
    expect(planStatusLine(status({ renews: false }))).toContain('Ends on 1 January 2027');
    expect(planStatusLine(status({ renews: false }))).toContain('Nothing is deleted');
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
