import { useCallback, useEffect, useRef, useState } from 'react';

import { billingApi } from '@arcafold/core/api';
import { errorMessage } from '@arcafold/core/errors';
import { PAID_PLAN_IDS, PLAN_IDS, PLAN_PRICES_INR, isSubscribable } from '@arcafold/types';
import type { BillingStatus, PaidPlanId, PlanId, PlanPeriod } from '@arcafold/types';

import { useBilling } from '../app/billing';
import { openPayTab, payUrl } from '../app/checkout';
import { paths } from '../app/routes';
import { useToast } from '../app/toast';
import { PageHeader } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { PLAN_NAMES, formatDay, formatInr, priceLine, storageLine } from '../lib/billing';

import './plans.css';

/** How often to ask whether a payment has gone through, while one is open in another tab. */
export const CONFIRM_EVERY_MS = 4_000;
/** How long to keep asking before leaving it to the "I’ve paid" button. */
const CONFIRM_FOR_MS = 10 * 60 * 1000;

interface Waiting {
  subscriptionId: string;
  plan: PaidPlanId;
  /** The payment page, for when the browser blocked the new tab. */
  url: string;
  blocked: boolean;
  since: number;
}

/** Whether the plan the account has is the one being waited for. */
function arrived(status: BillingStatus, waiting: Waiting): boolean {
  return status.plan === waiting.plan && status.paidUntil !== null;
}

/**
 * The plans and buying one. Payment happens on pay.arcafold.com in another tab; this page
 * only shows the plan once the server says Razorpay has it as paid.
 */
export function Plans() {
  const billing = useBilling();
  const toast = useToast();
  const [period, setPeriod] = useState<PlanPeriod>('monthly');
  const [busy, setBusy] = useState<PaidPlanId | null>(null);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const { status, setStatus } = billing;
  const confirming = useRef(false);

  const confirm = useCallback(
    (shown: Waiting, quiet: boolean) => {
      if (confirming.current) return;
      confirming.current = true;
      billingApi
        .confirm(shown.subscriptionId)
        .then(
          (next) => {
            setStatus(next);
            if (arrived(next, shown)) {
              setWaiting(null);
              toast.show(`You’re on ${PLAN_NAMES[shown.plan]} now`);
            } else if (!quiet) {
              toast.show('Razorpay hasn’t confirmed the payment yet. Try again in a moment.');
            }
          },
          (caught: unknown) => {
            if (!quiet) toast.show(errorMessage(caught));
          },
        )
        .finally(() => {
          confirming.current = false;
        });
    },
    [setStatus, toast],
  );

  // While a payment is open elsewhere, ask now and then, and whenever this tab comes back.
  useEffect(() => {
    if (!waiting) return;
    const ask = () => {
      if (Date.now() - waiting.since < CONFIRM_FOR_MS) confirm(waiting, true);
    };
    const timer = setInterval(ask, CONFIRM_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') ask();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [waiting, confirm]);

  const choose = (plan: PaidPlanId) => {
    if (busy) return;
    // Opened during the click, or the browser blocks it.
    const tab = openPayTab();
    setBusy(plan);
    billingApi
      .subscribe(plan, period)
      .then(
        ({ subscriptionId, keyId }) => {
          const url = payUrl(subscriptionId, keyId);
          if (tab) tab.location.href = url;
          setWaiting({ subscriptionId, plan, url, blocked: !tab, since: Date.now() });
        },
        (caught: unknown) => {
          tab?.close();
          toast.show(errorMessage(caught));
        },
      )
      .finally(() => {
        setBusy(null);
      });
  };

  const current: PlanId = status?.plan ?? 'free';
  const hasPaid = current !== 'free';
  return (
    <div className="page page--narrow plans">
      <PageHeader
        title="Plans"
        subtitle="Every feature is on every plan, the private space included. Plans only change how much you can store."
        back={{ to: paths.settings, label: 'Settings' }}
      />

      {status && !status.available && (
        <p className="plans__notice" role="status">
          Plans aren’t available yet. You’re on Free, with {storageLine('free')}.
        </p>
      )}

      {hasPaid && status?.paidUntil && (
        <p className="plans__notice" role="status">
          You’re on {PLAN_NAMES[current]}
          {status.renews
            ? `, renewing on ${formatDay(status.paidUntil)}`
            : `, until ${formatDay(status.paidUntil)}`}
          . Changing plans is coming soon. For now you can cancel in Settings and pick a new plan
          once this one ends.
        </p>
      )}

      {waiting && (
        <div className="plans__waiting" role="status">
          <Icon name="info" size={20} />
          <div className="plans__waiting-text">
            <strong>Finish paying in the other tab</strong>
            <span>
              {waiting.blocked
                ? 'Your browser blocked the new tab. Open the payment page, pay there, then come back here.'
                : 'Pay in Razorpay’s window there. This page shows your new plan as soon as Razorpay confirms it.'}
            </span>
          </div>
          <div className="plans__waiting-actions">
            {waiting.blocked && (
              <a
                className="btn btn--primary btn--sm"
                href={waiting.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open payment page
              </a>
            )}
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => {
                confirm(waiting, false);
              }}
            >
              I’ve paid
            </button>
          </div>
        </div>
      )}

      <div className="plans__period" role="radiogroup" aria-label="Billing period">
        {(['monthly', 'yearly'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={period === value}
            className={`plans__period-option${period === value ? ' is-active' : ''}`}
            onClick={() => {
              setPeriod(value);
            }}
          >
            {value === 'monthly' ? 'Monthly' : 'Yearly · 1 month free'}
          </button>
        ))}
      </div>

      <ul className="plans__list">
        {PLAN_IDS.map((plan) => {
          const isCurrent = plan === current;
          const paidPlan = PAID_PLAN_IDS.find((id) => id === plan);
          const sellable =
            paidPlan !== undefined &&
            isSubscribable(paidPlan, period) &&
            status?.available === true &&
            !hasPaid &&
            !waiting;
          return (
            <li key={plan} className={`plan-card${isCurrent ? ' is-current' : ''}`}>
              <div className="plan-card__head">
                <h2 className="plan-card__name">{PLAN_NAMES[plan]}</h2>
                {isCurrent && <span className="plan-card__badge">Your plan</span>}
              </div>
              <p className="plan-card__storage">{storageLine(plan)}</p>
              <p className="plan-card__price">
                {paidPlan === undefined ? 'Free' : priceLine(paidPlan, period)}
              </p>
              {paidPlan !== undefined && period === 'yearly' && (
                <p className="plan-card__note">
                  {formatInr(PLAN_PRICES_INR[paidPlan].monthly * 12)} if paid monthly
                </p>
              )}
              {paidPlan !== undefined && !isSubscribable(paidPlan, period) ? (
                <p className="plan-card__note">Yearly Max is coming soon. Monthly works now.</p>
              ) : (
                sellable && (
                  <button
                    type="button"
                    className="btn btn--primary plan-card__choose"
                    disabled={busy !== null}
                    onClick={() => {
                      choose(paidPlan);
                    }}
                  >
                    {busy === paidPlan ? 'Opening…' : `Choose ${PLAN_NAMES[paidPlan]}`}
                  </button>
                )
              )}
            </li>
          );
        })}
      </ul>

      <p className="plans__fine-print">
        Prices are in rupees and include any taxes. Paid with UPI AutoPay or a card through
        Razorpay, renewing automatically until you cancel. Cancel any time in Settings: your plan
        runs to the end of the time you paid for, and nothing is ever deleted when it ends.
      </p>
    </div>
  );
}
