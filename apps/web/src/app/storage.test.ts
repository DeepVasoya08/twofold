import { describe, expect, it } from 'vitest';

import type { BillingStatus } from '@arcafold/types';

import { limitKey } from './storage';

const free: BillingStatus = {
  plan: 'free',
  period: null,
  paidUntil: null,
  graceUntil: null,
  renews: false,
  paymentFailed: false,
  available: true,
  scheduled: null,
  hasPayments: false,
  overLimit: null,
};

describe('limitKey', () => {
  it('is empty until the status has loaded', () => {
    expect(limitKey(null)).toBe('');
  });

  it('changes when a plan is bought, so the storage limit is asked for again', () => {
    const plus: BillingStatus = { ...free, plan: 'plus', period: 'monthly', paidUntil: 1_000 };
    expect(limitKey(plus)).not.toBe(limitKey(free));
  });

  it('changes when a plan ends or goes into grace', () => {
    const plus: BillingStatus = { ...free, plan: 'plus', period: 'monthly', paidUntil: 1_000 };
    expect(limitKey({ ...plus, graceUntil: 2_000 })).not.toBe(limitKey(plus));
    expect(limitKey({ ...free, overLimit: { since: 1_000, deleteFrom: 3_000 } })).not.toBe(
      limitKey(free),
    );
  });

  it('stays the same when only the parts the limit doesn’t depend on change', () => {
    expect(limitKey({ ...free, hasPayments: true, renews: true, paymentFailed: true })).toBe(
      limitKey(free),
    );
  });
});
