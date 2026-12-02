import { describe, expect, it } from 'vitest';

import type { BillingStatus } from '@arcafold/types';

import { planShown, storageShown } from './storage-text';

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

const free = { plan: 'free', period: null, paidUntil: null, renews: false } as const;

describe('storageShown', () => {
  it('shows the total against the limit, and a bar that never overflows', () => {
    expect(storageShown(512 * 1024 * 1024, 1024 * 1024 * 1024).fraction).toBe(0.5);
    expect(storageShown(3 * 1024 ** 3, 1024 ** 3).fraction).toBe(1);
  });
});

describe('planShown', () => {
  it('names the plan, with nothing more while it renews', () => {
    expect(planShown(status({}))).toEqual({ plan: 'Plus plan', note: null });
    expect(planShown(status(free))).toEqual({ plan: 'Free plan', note: null });
  });

  it('says when a plan ends, or that a payment failed', () => {
    expect(planShown(status({ renews: false })).note).toBe('Ends on 1 January 2027.');
    expect(
      planShown(status({ paymentFailed: true, graceUntil: JAN_1 + 7 * 86_400_000 })).note,
    ).toContain('keeps working until 8 January 2027');
  });

  it('gives the date the newest uploads go for an account over Free', () => {
    const note = planShown(
      status({ ...free, overLimit: { since: JAN_1 - 90 * 86_400_000, deleteFrom: JAN_1 } }),
    ).note;
    expect(note).toContain('uploads are paused');
    expect(note).toContain('1 January 2027');
  });

  it('never mentions prices, buying or the website', () => {
    const notes = [
      planShown(status({ renews: false })),
      planShown(status({ paymentFailed: true })),
      planShown(status({ ...free, overLimit: { since: 0, deleteFrom: JAN_1 } })),
    ].map((shown) => `${shown.plan} ${shown.note ?? ''}`);
    for (const text of notes)
      expect(text).not.toMatch(/₹|price|buy|upgrade|choose|arcafold\.com|web/i);
  });
});
