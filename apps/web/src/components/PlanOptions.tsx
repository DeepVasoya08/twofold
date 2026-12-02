import { isSubscribable } from '@arcafold/types';
import type { PaidPlanId, PlanPeriod } from '@arcafold/types';

import { PLAN_NAMES, RECOMMENDED_PLAN, photosLine, priceLine, storageLine } from '../lib/billing';

import './plan-options.css';

/**
 * Plans to pick from, one picked, as a list of radio buttons: on the plan step after sign-up
 * and in the storage prompts. A pair that isn't sold (yearly Max) can't be picked.
 */
export function PlanOptions({
  plans,
  period,
  selected,
  onSelect,
  label,
}: {
  plans: readonly PaidPlanId[];
  period: PlanPeriod;
  selected: PaidPlanId;
  onSelect: (plan: PaidPlanId) => void;
  label: string;
}) {
  return (
    <div className="plan-options" role="radiogroup" aria-label={label}>
      {plans.map((plan) => {
        const sold = isSubscribable(plan, period);
        const [price, per] = sold ? priceLine(plan, period).split(' a ') : ['', ''];
        return (
          <button
            key={plan}
            type="button"
            role="radio"
            aria-checked={selected === plan}
            disabled={!sold}
            className={`plan-option${selected === plan ? ' is-selected' : ''}`}
            onClick={() => {
              onSelect(plan);
            }}
          >
            <span className="plan-option__what">
              <strong>
                {PLAN_NAMES[plan]} · {storageLine(plan)}
              </strong>
              <span>
                {photosLine(plan)}
                {plan === RECOMMENDED_PLAN ? ' · Recommended' : ''}
              </span>
            </span>
            <span className="plan-option__price">
              {sold ? (
                <>
                  {price}
                  <span>a {per}</span>
                </>
              ) : (
                <span>Monthly only, for now</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
