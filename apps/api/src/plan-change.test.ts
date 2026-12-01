import { describe, expect, it } from 'vitest';

import { PLAN_PRICES_INR } from '@arcafold/types';

import { MIN_CHARGE, addPeriod, planChange, upgradeCharge } from './plan-change';
import type { CurrentPlan } from './plan-change';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16);
const JAN_1 = Date.UTC(2027, 0, 1);

function plus(overrides: Partial<CurrentPlan> = {}): CurrentPlan {
  return {
    sourceId: 'sub_A',
    plan: 'plus',
    period: 'monthly',
    paidUntil: JAN_1,
    renews: true,
    ...overrides,
  };
}

describe('addPeriod', () => {
  it('moves by calendar months and years', () => {
    expect(addPeriod(Date.UTC(2026, 0, 31), 'monthly')).toBe(Date.UTC(2026, 2, 3));
    expect(addPeriod(JAN_1, 'monthly', -1)).toBe(Date.UTC(2026, 11, 1));
    expect(addPeriod(JAN_1, 'yearly', -1)).toBe(Date.UTC(2026, 0, 1));
  });
});

describe('upgradeCharge', () => {
  it('charges the new plan for the days left, less the unused days of the old one', () => {
    // 16 of December's 31 days left; a month from 16 December is also 31 days.
    const expected = Math.floor(((44_900 - 11_900) * 16) / 31);
    expect(upgradeCharge(plus(), 'pro', 'monthly', NOW)).toBe(expected);
  });

  it('rounds down, in the buyer’s favour', () => {
    const charge = upgradeCharge(plus(), 'pro', 'monthly', NOW + 1234);
    expect(Number.isInteger(charge)).toBe(true);
  });

  it('never charges under ₹1', () => {
    expect(upgradeCharge(plus(), 'pro', 'monthly', JAN_1 - 1000)).toBe(MIN_CHARGE);
    expect(upgradeCharge(plus(), 'pro', 'monthly', JAN_1 + DAY)).toBe(MIN_CHARGE);
  });

  it('gives credit for a yearly plan by the day, against a monthly upgrade', () => {
    const yearly = plus({ period: 'yearly', paidUntil: NOW + 100 * DAY });
    const charge = upgradeCharge(yearly, 'max', 'monthly', NOW);
    const credit = (PLAN_PRICES_INR.plus.yearly * 100) / 365;
    expect(charge).toBeLessThan(PLAN_PRICES_INR.max.monthly * 4);
    expect(charge).toBeGreaterThan(PLAN_PRICES_INR.max.monthly * 3 - credit);
  });

  it('counts no more credit than one period, whatever the paid-until says', () => {
    const odd = plus({ paidUntil: NOW + 90 * DAY });
    expect(upgradeCharge(odd, 'pro', 'monthly', NOW)).toBeGreaterThan(0);
  });
});

describe('planChange', () => {
  it('starts a first plan at once at its full price', () => {
    expect(planChange(null, 'plus', 'yearly', NOW)).toEqual({
      kind: 'new',
      plan: 'plus',
      period: 'yearly',
      startsAt: null,
      upfront: null,
      price: PLAN_PRICES_INR.plus.yearly,
    });
  });

  it('upgrades at once, renewing at the new price when the old plan would have', () => {
    expect(planChange(plus(), 'pro', 'monthly', NOW)).toMatchObject({
      kind: 'upgrade',
      startsAt: JAN_1,
      upfront: upgradeCharge(plus(), 'pro', 'monthly', NOW),
      price: PLAN_PRICES_INR.pro.monthly,
    });
  });

  it('upgrades a cancelled plan too, counting the days it still has', () => {
    expect(planChange(plus({ renews: false }), 'max', 'monthly', NOW)).toMatchObject({
      kind: 'upgrade',
      startsAt: JAN_1,
    });
  });

  it('switches down, or to another period of the same plan, when the paid time ends', () => {
    const pro = plus({ plan: 'pro' });
    expect(planChange(pro, 'plus', 'monthly', NOW)).toMatchObject({
      kind: 'switch',
      startsAt: JAN_1,
      upfront: null,
    });
    expect(planChange(plus(), 'plus', 'yearly', NOW)).toMatchObject({
      kind: 'switch',
      startsAt: JAN_1,
    });
  });

  it('keeps a cancelled plan going from when it ends', () => {
    expect(planChange(plus({ renews: false }), 'plus', 'monthly', NOW)).toMatchObject({
      kind: 'resume',
      startsAt: JAN_1,
      upfront: null,
    });
  });

  it('refuses the plan that already renews', () => {
    expect(planChange(plus(), 'plus', 'monthly', NOW)).toBe('same');
  });

  it('refuses any change in the hour before a renewal, or while one is being retried', () => {
    expect(planChange(plus(), 'pro', 'monthly', JAN_1 - HOUR / 2)).toBe('renewing');
    expect(planChange(plus(), 'plus', 'yearly', JAN_1 - HOUR / 2)).toBe('renewing');
    expect(planChange(plus(), 'pro', 'monthly', JAN_1 + DAY)).toBe('renewing');
  });

  it('treats a plan that has ended, or is about to without renewing, as no plan', () => {
    const ending = plus({ renews: false });
    expect(planChange(ending, 'pro', 'monthly', JAN_1 - HOUR / 2)).toMatchObject({ kind: 'new' });
    expect(planChange(ending, 'plus', 'monthly', JAN_1 + DAY)).toMatchObject({ kind: 'new' });
  });
});
