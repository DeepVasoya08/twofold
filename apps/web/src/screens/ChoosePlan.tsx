import { useEffect, useState } from 'react';

import { PAID_PLAN_IDS, PLAN_PRICES_INR, isSubscribable } from '@arcafold/types';
import type { PaidPlanId, PlanPeriod } from '@arcafold/types';

import { useBilling } from '../app/billing';
import { useRouter } from '../app/router';
import { paths } from '../app/routes';
import { PayWaiting, useCheckout } from '../app/use-checkout';
import { AuthLayout } from '../components/AuthLayout';
import { PlanOptions } from '../components/PlanOptions';
import { PeriodToggle } from '../components/PriceCard';
import {
  PLAN_NAMES,
  RECOMMENDED_PLAN,
  formatInr,
  onFree,
  parsePlanChoice,
  storageLine,
} from '../lib/billing';

import './choose-plan.css';

/**
 * The last step of signing up on the website: how much storage to start with. A plan picked on
 * the landing page is picked already, otherwise the recommended one; Free is one tap away.
 * Shown once, and skipped while plans aren't on sale (or the account has one already).
 */
export function ChoosePlan() {
  const { navigate, search } = useRouter();
  const { status, failed } = useBilling();
  const [choice] = useState(() => parsePlanChoice(search));
  const [period, setPeriod] = useState<PlanPeriod>(choice?.period ?? 'monthly');
  const [plan, setPlan] = useState<PaidPlanId>(choice?.plan ?? RECOMMENDED_PLAN);
  const checkout = useCheckout(() => {
    navigate(paths.gallery, { replace: true });
  });

  const skip = failed || (status !== null && (!status.available || !onFree(status)));
  useEffect(() => {
    if (skip) navigate(paths.gallery, { replace: true });
  }, [skip, navigate]);

  const changePeriod = (next: PlanPeriod) => {
    setPeriod(next);
    // Yearly Max isn't sold yet, so yearly picks the recommended plan instead.
    if (!isSubscribable(plan, next)) setPlan(RECOMMENDED_PLAN);
  };

  if (status === null || skip) {
    // No heading yet: while plans aren't on sale this screen is skipped altogether.
    return (
      <p className="choose-plan__loading" role="status">
        One moment…
      </p>
    );
  }

  const price = formatInr(PLAN_PRICES_INR[plan][period]);
  return (
    <AuthLayout
      title="Pick your storage"
      subtitle="Every feature is on every plan. Plans only change how much you can store, and you can change or cancel any time."
    >
      <div className="choose-plan">
        <PeriodToggle period={period} onChange={changePeriod} />
        <PlanOptions
          plans={PAID_PLAN_IDS}
          period={period}
          selected={plan}
          onSelect={setPlan}
          label="Plans"
        />
        <PayWaiting checkout={checkout} />
        <button
          type="button"
          className="btn btn--primary btn--lg choose-plan__continue"
          disabled={checkout.opening !== null}
          onClick={() => {
            checkout.pay(plan, period, null);
          }}
        >
          {checkout.opening
            ? 'Opening…'
            : `Continue with ${PLAN_NAMES[plan]} · ${price}${period === 'yearly' ? ' a year' : ''}`}
        </button>
        <button
          type="button"
          className="choose-plan__free"
          onClick={() => {
            navigate(paths.gallery, { replace: true });
          }}
        >
          Start with Free ({storageLine('free')})
        </button>
        <p className="choose-plan__fine">
          Paid through Razorpay by UPI AutoPay, card or netbanking. No GST or other charges are
          added.
        </p>
      </div>
    </AuthLayout>
  );
}
