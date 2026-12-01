import type { Billing } from '../app/billing';
import { useRouter } from '../app/router';
import { paths } from '../app/routes';
import { PLAN_NAMES, planStatusLine, priceLine } from '../lib/billing';
import { Icon } from './Icon';

/**
 * Settings → Storage: the account's plan, in one row, with the way to Plans. Changing or
 * cancelling the plan happens on Plans, and payments have their own page. The same in both
 * spaces, since a plan belongs to the account (docs/billing.md).
 */
export function PlanRow({ billing }: { billing: Billing }) {
  const { navigate } = useRouter();
  const { status } = billing;
  const title =
    status === null
      ? 'Plan'
      : status.plan === 'free' || status.period === null
        ? 'Free plan'
        : `${PLAN_NAMES[status.plan]} plan · ${priceLine(status.plan, status.period)}`;
  const paid = status !== null && status.plan !== 'free';
  return (
    <div className="settings-row">
      <span className="settings-row__icon">
        <Icon name="cloud" size={20} />
      </span>
      <div className="settings-row__text">
        <span className="settings-row__title">{title}</span>
        <span className="settings-row__description">
          {status === null ? 'Loading your plan…' : planStatusLine(status)}
        </span>
      </div>
      {status?.available && (
        <div className="settings-row__action">
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => {
              navigate(paths.plans);
            }}
          >
            {paid ? 'Plans' : 'Get more storage'}
          </button>
        </div>
      )}
    </div>
  );
}
