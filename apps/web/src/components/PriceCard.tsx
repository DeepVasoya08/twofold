import type { ReactNode } from 'react';

import { PLAN_PRICES_INR, isSubscribable } from '@arcafold/types';
import type { PlanId, PlanPeriod } from '@arcafold/types';

import {
  PLAN_FITS,
  PLAN_NAMES,
  formatInr,
  perDayLine,
  photosLine,
  storageLine,
  twelveMonths,
  yearlyPerMonth,
} from '../lib/billing';

import './price-card.css';

/**
 * One plan as the landing page and Plans show it: storage in photos as well as gigabytes, the
 * price a month (a yearly plan spread over its months, with the year's total beside it), and
 * the button. Every figure comes from the shared price list, which the server also checks.
 */
export function PriceCard({
  plan,
  period,
  recommended = false,
  badge,
  current = false,
  headingLevel = 3,
  children,
}: {
  plan: PlanId;
  period: PlanPeriod;
  /** Raised, outlined and labelled "Recommended". */
  recommended?: boolean;
  /** A label in place of "Recommended", such as "Your plan". */
  badge?: string | undefined;
  current?: boolean;
  headingLevel?: 2 | 3;
  /** The button or link, and anything under it. */
  children?: ReactNode;
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const label = badge ?? (recommended ? 'Recommended' : undefined);
  const classes = ['price-card'];
  if (recommended) classes.push('price-card--recommended');
  if (current) classes.push('is-current');
  return (
    <li className={classes.join(' ')}>
      {label !== undefined && <span className="price-card__badge">{label}</span>}
      <Heading className="price-card__name">{PLAN_NAMES[plan]}</Heading>
      <p className="price-card__storage">{storageLine(plan)}</p>
      <p className="price-card__photos">{photosLine(plan)}</p>
      <Price plan={plan} period={period} />
      {children}
      <p className="price-card__fit">{PLAN_FITS[plan]}</p>
    </li>
  );
}

function Price({ plan, period }: { plan: PlanId; period: PlanPeriod }) {
  if (plan === 'free') {
    return (
      <>
        <p className="price-card__price">₹0</p>
        <p className="price-card__sub">Free for as long as you like.</p>
      </>
    );
  }
  const yearly = period === 'yearly' && isSubscribable(plan, period);
  const perMonth = yearly ? yearlyPerMonth(plan) : PLAN_PRICES_INR[plan].monthly;
  return (
    <>
      <p className="price-card__price">
        {formatInr(perMonth)}
        <span> /month</span>
      </p>
      <p className="price-card__sub">
        {yearly ? (
          <>
            {formatInr(PLAN_PRICES_INR[plan].yearly)} billed yearly ·{' '}
            <s aria-label={`${formatInr(twelveMonths(plan))} if paid monthly`}>
              {formatInr(twelveMonths(plan))}
            </s>
          </>
        ) : period === 'yearly' ? (
          'Monthly only, for now.'
        ) : (
          'Billed monthly.'
        )}
        <br />
        {perDayLine(plan, yearly ? 'yearly' : 'monthly')}
      </p>
    </>
  );
}

/** Monthly or yearly, with what yearly saves. */
export function PeriodToggle({
  period,
  onChange,
}: {
  period: PlanPeriod;
  onChange: (period: PlanPeriod) => void;
}) {
  return (
    <div className="period-toggle" role="radiogroup" aria-label="Billing period">
      {(['monthly', 'yearly'] as const).map((value) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={period === value}
          className={`period-toggle__option${period === value ? ' is-active' : ''}`}
          onClick={() => {
            onChange(value);
          }}
        >
          {value === 'monthly' ? (
            'Monthly'
          ) : (
            <>
              Yearly <span className="period-toggle__save">1 month free</span>
            </>
          )}
        </button>
      ))}
    </div>
  );
}
