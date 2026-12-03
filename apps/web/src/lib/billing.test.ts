import { describe, expect, it } from 'vitest';

import type { BillingPayment, BillingStatus } from '@arcafold/types';

import {
  rupeesInWords,
  changeSummary,
  chooseLabel,
  formatInr,
  nextPlanUp,
  perDayLine,
  onFree,
  overLimitOn,
  parsePlanChoice,
  paymentFor,
  paymentLine,
  paymentStatusText,
  photosLine,
  planStatusLine,
  priceLine,
  shouldNudge,
  storageLine,
  withPlanChoice,
  yearlyPerMonth,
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
    expect(chooseLabel('plus', 'monthly', status({ plan: 'free' }))).toBe('Get Plus');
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

describe('showing plans', () => {
  it('counts photos, and spreads a year over its months', () => {
    expect(photosLine('free')).toBe('About 250 photos');
    expect(photosLine('plus')).toBe('About 12,000 photos');
    expect(photosLine('max')).toBe('About 2,50,000 photos');
    expect(formatInr(yearlyPerMonth('plus'))).toBe('₹109');
    expect(formatInr(yearlyPerMonth('pro'))).toBe('₹412');
    expect(perDayLine('plus', 'monthly')).toBe('Less than ₹4 a day');
    expect(perDayLine('plus', 'yearly')).toBe('Less than ₹4 a day');
    expect(perDayLine('pro', 'monthly')).toBe('Less than ₹15 a day');
    expect(nextPlanUp('free')).toBe('plus');
    expect(nextPlanUp('max')).toBeNull();
  });

  it('offers more storage on Free from 80% used, and only while plans are sold', () => {
    const free = status({ plan: 'free', period: null, paidUntil: null, renews: false });
    expect(onFree(free)).toBe(true);
    expect(onFree(status({}))).toBe(false);
    expect(shouldNudge(free, 79, 100)).toBe(false);
    expect(shouldNudge(free, 80, 100)).toBe(true);
    expect(shouldNudge({ ...free, available: false }, 99, 100)).toBe(false);
    expect(shouldNudge(status({}), 99, 100)).toBe(false);
    expect(shouldNudge(null, 99, 100)).toBe(false);
  });

  it('carries a plan picked on the landing page through sign-up', () => {
    expect(parsePlanChoice('?plan=plus&period=yearly')).toEqual({
      plan: 'plus',
      period: 'yearly',
    });
    expect(parsePlanChoice('?plan=pro')).toEqual({ plan: 'pro', period: 'monthly' });
    expect(parsePlanChoice('?plan=free')).toBeNull();
    expect(parsePlanChoice('?plan=plus&period=weekly')).toBeNull();
    // Yearly Max isn't sold yet.
    expect(parsePlanChoice('?plan=max&period=yearly')).toBeNull();
    expect(parsePlanChoice('')).toBeNull();
    expect(withPlanChoice('/signup', { plan: 'plus', period: 'yearly' })).toBe(
      '/signup?plan=plus&period=yearly',
    );
    expect(withPlanChoice('/signup?next=%2Fjoin', { plan: 'pro', period: 'monthly' })).toBe(
      '/signup?next=%2Fjoin&plan=pro&period=monthly',
    );
    expect(withPlanChoice('/signup', null)).toBe('/signup');
  });
});

describe('rupeesInWords', () => {
  it('writes amounts the way Indian invoices do', () => {
    expect(rupeesInWords(11_900)).toBe('Rupees One Hundred Nineteen only');
    expect(rupeesInWords(130_900)).toBe('Rupees One Thousand Three Hundred Nine only');
    expect(rupeesInWords(2_473_900)).toBe(
      'Rupees Twenty Four Thousand Seven Hundred Thirty Nine only',
    );
    expect(rupeesInWords(12_345_678_900)).toBe(
      'Rupees Twelve Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred Eighty Nine only',
    );
    expect(rupeesInWords(4_950)).toBe('Rupees Forty Nine and Fifty Paise only');
    expect(rupeesInWords(0)).toBe('Rupees Zero only');
  });
});
