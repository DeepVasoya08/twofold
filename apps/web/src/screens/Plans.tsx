import { useCallback, useEffect, useRef, useState } from 'react';

import { billingApi } from '@arcafold/core/api';
import { errorMessage } from '@arcafold/core/errors';
import { formatBytes } from '@arcafold/core/format-bytes';
import { PAID_PLAN_IDS, PLAN_IDS, PLAN_PRICES_INR, isSubscribable } from '@arcafold/types';
import type { BillingStatus, PaidPlanId, PlanChange, PlanId, PlanPeriod } from '@arcafold/types';

import { useBilling } from '../app/billing';
import { openPayTab, payUrl } from '../app/checkout';
import { Link } from '../app/router';
import { paths } from '../app/routes';
import { useStorageUsage } from '../app/storage';
import { useToast } from '../app/toast';
import { PageHeader } from '../components/AppShell';
import { Dialog } from '../components/Dialog';
import { Icon } from '../components/Icon';
import {
  PLAN_NAMES,
  changeSummary,
  chooseLabel,
  formatDay,
  formatInr,
  overLimitLine,
  overLimitOn,
  priceLine,
  storageLine,
} from '../lib/billing';

import './plans.css';

/** How often to ask whether a payment has gone through, while one is open in another tab. */
export const CONFIRM_EVERY_MS = 4_000;
/** How long to keep asking before leaving it to the "I’ve paid" button. */
const CONFIRM_FOR_MS = 10 * 60 * 1000;

interface Waiting {
  subscriptionId: string;
  plan: PaidPlanId;
  kind: PlanChange['kind'];
  /** When the plan starts, for a switch or keeping a plan. */
  startsAt: number | null;
  /** The payment page, for when the browser blocked the new tab. */
  url: string;
  blocked: boolean;
  since: number;
}

/** What to say once Razorpay has the payment or mandate. */
function doneMessage(waiting: Waiting): string {
  const name = PLAN_NAMES[waiting.plan];
  const on = waiting.startsAt === null ? '' : ` on ${formatDay(waiting.startsAt)}`;
  switch (waiting.kind) {
    case 'new':
    case 'upgrade':
      return `You’re on ${name} now`;
    case 'switch':
      return `${name} starts${on}`;
    case 'resume':
      return `${name} will renew${on}`;
  }
}

/** Whether the account has a plan that is paid for now (in grace too). */
function hasPlan(
  status: BillingStatus | null,
): status is BillingStatus & { plan: PaidPlanId; paidUntil: number } {
  return status !== null && status.plan !== 'free' && status.paidUntil !== null;
}

/**
 * The plans, and buying, changing, keeping or cancelling one. Payment happens on
 * pay.arcafold.com in another tab; this page only shows a change once the server says
 * Razorpay has it. Every amount shown comes from the server.
 */
export function Plans() {
  const billing = useBilling();
  const toast = useToast();
  const used = useStorageUsage();
  const { status, setStatus } = billing;
  const [period, setPeriod] = useState<PlanPeriod>(status?.period ?? 'monthly');
  const [busy, setBusy] = useState<PaidPlanId | 'cancel' | 'undo' | null>(null);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [offer, setOffer] = useState<PlanChange | null>(null);
  const [cancelling, setCancelling] = useState(false);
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
            if (next.confirmed) {
              setWaiting(null);
              toast.show(doneMessage(shown));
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

  /** Opens Checkout for a plan. Runs inside a click, or the browser blocks the new tab. */
  const pay = (plan: PaidPlanId, chosenPeriod: PlanPeriod, change: PlanChange | null) => {
    if (busy && busy !== plan) return;
    const tab = openPayTab();
    setBusy(plan);
    setOffer(null);
    billingApi
      .subscribe(plan, chosenPeriod)
      .then(
        ({ subscriptionId, keyId }) => {
          const url = payUrl(subscriptionId, keyId);
          if (tab) tab.location.href = url;
          setWaiting({
            subscriptionId,
            plan,
            kind: change?.kind ?? 'new',
            startsAt: change?.startsAt ?? null,
            url,
            blocked: !tab,
            since: Date.now(),
          });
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

  /**
   * Picks a plan: a first plan opens Checkout at once; a change first shows what it will do
   * (and cost), as the server works it out.
   */
  const choose = (plan: PaidPlanId, chosenPeriod: PlanPeriod) => {
    if (busy) return;
    if (!hasPlan(status)) {
      pay(plan, chosenPeriod, null);
      return;
    }
    setBusy(plan);
    billingApi
      .change(plan, chosenPeriod)
      .then(setOffer, (caught: unknown) => {
        toast.show(errorMessage(caught));
      })
      .finally(() => {
        setBusy(null);
      });
  };

  const cancel = () => {
    if (busy) return;
    setBusy('cancel');
    billingApi
      .cancel()
      .then(
        (next) => {
          setStatus(next);
          setCancelling(false);
          toast.show(
            next.paidUntil === null
              ? 'Plan cancelled'
              : `Plan cancelled. It keeps working until ${formatDay(next.paidUntil)}.`,
          );
        },
        (caught: unknown) => {
          toast.show(errorMessage(caught));
        },
      )
      .finally(() => {
        setBusy(null);
      });
  };

  const undoSwitch = () => {
    if (busy) return;
    setBusy('undo');
    billingApi
      .cancelScheduled()
      .then(
        (next) => {
          setStatus(next);
          toast.show('Switch cancelled');
        },
        (caught: unknown) => {
          toast.show(errorMessage(caught));
        },
      )
      .finally(() => {
        setBusy(null);
      });
  };

  const current: PlanId = status?.plan ?? 'free';
  const paid = hasPlan(status) ? status : null;
  const next = paid?.scheduled ?? null;
  const keepsGoing =
    paid !== null &&
    (paid.renews || (next !== null && next.plan === paid.plan && next.period === paid.period));
  const switching = paid !== null && next !== null && !keepsGoing ? next : null;
  const canChoose = status?.available === true && !waiting;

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

      {status?.overLimit && (
        <p className="plans__notice plans__notice--warning" role="status">
          Your account stores {formatBytes(used)}, more than Free’s {storageLine('free')}.{' '}
          {overLimitLine(status.overLimit)}
        </p>
      )}

      {paid?.paymentFailed && (
        <p className="plans__notice plans__notice--warning" role="status">
          The last payment for {PLAN_NAMES[paid.plan]} didn’t go through. It keeps working until{' '}
          {formatDay(paid.graceUntil ?? paid.paidUntil)} while Razorpay tries again, or you can pick
          a plan below.
        </p>
      )}

      {paid && !paid.paymentFailed && keepsGoing && (
        <div className="plans__current" role="status">
          <p className="plans__current-text">
            <strong>You’re on {PLAN_NAMES[paid.plan]}</strong>, renewing on{' '}
            {formatDay(paid.paidUntil)}
            {paid.period ? ` for ${formatInr(PLAN_PRICES_INR[paid.plan][paid.period])}` : ''}.
          </p>
          <button
            type="button"
            className="btn btn--secondary btn--sm plans__danger"
            disabled={busy !== null || waiting !== null}
            onClick={() => {
              setCancelling(true);
            }}
          >
            Cancel plan
          </button>
        </div>
      )}

      {paid && !paid.paymentFailed && switching && (
        <div className="plans__current" role="status">
          <p className="plans__current-text">
            <strong>
              You’re on {PLAN_NAMES[paid.plan]} until {formatDay(paid.paidUntil)}
            </strong>
            , then {PLAN_NAMES[switching.plan]} starts at{' '}
            {priceLine(switching.plan, switching.period)}.
          </p>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={busy !== null || waiting !== null}
            onClick={undoSwitch}
          >
            {busy === 'undo' ? 'Cancelling…' : 'Cancel the switch'}
          </button>
        </div>
      )}

      {paid && !paid.paymentFailed && !keepsGoing && !switching && (
        <div className="plans__current plans__current--ending" role="status">
          <p className="plans__current-text">
            <strong>
              {PLAN_NAMES[paid.plan]} ends on {formatDay(paid.paidUntil)}
            </strong>{' '}
            and won’t renew. Keep it going, or pick another plan below.
          </p>
          {canChoose && paid.period && (
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={busy !== null}
              onClick={() => {
                if (paid.period) choose(paid.plan, paid.period);
              }}
            >
              Keep {PLAN_NAMES[paid.plan]}
            </button>
          )}
        </div>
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
          const paidPlan = PAID_PLAN_IDS.find((id) => id === plan);
          const isCurrent = plan === current && (paidPlan === undefined || paid?.period === period);
          const isNext = switching?.plan === plan && switching.period === period;
          const button = (() => {
            if (!canChoose || isCurrent || isNext) return null;
            if (paidPlan === undefined) {
              // Free: moving to it is cancelling, once the paid time ends.
              return keepsGoing || switching ? (
                <button
                  type="button"
                  className="btn btn--secondary plan-card__choose"
                  disabled={busy !== null}
                  onClick={() => {
                    setCancelling(true);
                  }}
                >
                  Switch to Free
                </button>
              ) : null;
            }
            if (!isSubscribable(paidPlan, period)) return null;
            const upgrade = chooseLabel(paidPlan, period, status).startsWith('Upgrade');
            return (
              <button
                type="button"
                className={`btn ${upgrade || !paid ? 'btn--primary' : 'btn--secondary'} plan-card__choose`}
                disabled={busy !== null}
                onClick={() => {
                  choose(paidPlan, period);
                }}
              >
                {busy === paidPlan ? 'Opening…' : chooseLabel(paidPlan, period, status)}
              </button>
            );
          })();
          return (
            <li key={plan} className={`plan-card${isCurrent ? ' is-current' : ''}`}>
              <div className="plan-card__head">
                <h2 className="plan-card__name">{PLAN_NAMES[plan]}</h2>
                {isCurrent && (
                  <span className="plan-card__badge">
                    {paid && !keepsGoing ? `Until ${formatDay(paid.paidUntil)}` : 'Your plan'}
                  </span>
                )}
                {switching && isNext && (
                  <span className="plan-card__badge">From {formatDay(switching.startsAt)}</span>
                )}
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
              {paidPlan !== undefined && !isSubscribable(paidPlan, period) && (
                <p className="plan-card__note">Yearly Max is coming soon. Monthly works now.</p>
              )}
              {button}
            </li>
          );
        })}
      </ul>

      <p className="plans__fine-print">
        Prices are in rupees and include any taxes. Paid with UPI AutoPay or a card through
        Razorpay, renewing automatically until you cancel. Moving to a bigger plan starts it at
        once: you pay only the difference for the rest of the period. Moving to a smaller plan
        starts it when the time you paid for ends. Cancel any time: your plan runs to the end of the
        time you paid for.
      </p>
      {status?.hasPayments && (
        <p className="plans__fine-print">
          <Link to={paths.payments}>Payment history and invoices</Link>
        </p>
      )}

      <Dialog
        open={offer !== null}
        onClose={() => {
          setOffer(null);
        }}
        title={offer ? offerTitle(offer) : ''}
        description={offer ? changeSummary(offer, status) : undefined}
      >
        {offer && (
          <>
            {offer.kind === 'switch' && overLimitOn(offer.plan, used) && (
              <p className="plans__dialog-warning">
                You store {formatBytes(used)}, more than {PLAN_NAMES[offer.plan]}’s{' '}
                {storageLine(offer.plan)}. Nothing is deleted, but once {PLAN_NAMES[offer.plan]}{' '}
                starts, uploads pause until you’re under it.
              </p>
            )}
            {offer.upfront === null && (
              <p className="plans__dialog-note">
                Razorpay asks you to approve the new plan’s automatic payments. It may take a small
                amount to check them and gives it straight back.
              </p>
            )}
            <div className="dialog__actions">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => {
                  setOffer(null);
                }}
              >
                Not now
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  pay(offer.plan, offer.period, offer);
                }}
              >
                {offer.upfront === null
                  ? 'Continue to Razorpay'
                  : `Pay ${formatInr(offer.upfront)}`}
              </button>
            </div>
          </>
        )}
      </Dialog>

      <Dialog
        open={cancelling}
        onClose={() => {
          setCancelling(false);
        }}
        title="Cancel your plan?"
        description={
          paid
            ? `It won’t renew. You keep ${PLAN_NAMES[paid.plan]} until ${formatDay(paid.paidUntil)}, then move to Free.`
            : 'It won’t renew.'
        }
      >
        {overLimitOn('free', used) ? (
          <p className="plans__dialog-warning">
            You store {formatBytes(used)}, more than Free’s {storageLine('free')}. Once your plan
            ends, uploads pause until you’re under it. If you’re still over three months after it
            ends, your newest uploads are deleted until you’re under it. We’ll email you first.
          </p>
        ) : (
          <p className="plans__dialog-note">Nothing is deleted.</p>
        )}
        <div className="dialog__actions">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => {
              setCancelling(false);
            }}
          >
            Keep plan
          </button>
          <button
            type="button"
            className="btn btn--danger"
            disabled={busy !== null}
            onClick={cancel}
          >
            {busy === 'cancel' ? 'Cancelling…' : 'Cancel plan'}
          </button>
        </div>
      </Dialog>
    </div>
  );
}

function offerTitle(offer: PlanChange): string {
  const name = PLAN_NAMES[offer.plan];
  switch (offer.kind) {
    case 'new':
      return `Choose ${name}`;
    case 'upgrade':
      return `Upgrade to ${name}`;
    case 'switch':
      return `Switch to ${name}, ${offer.period}`;
    case 'resume':
      return `Keep ${name}`;
  }
}
