import { useState } from 'react';

import { billingApi } from '@arcafold/core/api';
import { errorMessage } from '@arcafold/core/errors';
import { formatBytes } from '@arcafold/core/format-bytes';
import { PAID_PLAN_IDS, PLAN_IDS, PLAN_PRICES_INR, isSubscribable } from '@arcafold/types';
import type { BillingStatus, PaidPlanId, PlanChange, PlanId, PlanPeriod } from '@arcafold/types';

import { useBilling } from '../app/billing';
import { Link } from '../app/router';
import { paths } from '../app/routes';
import { useStorageUsage } from '../app/storage';
import { useToast } from '../app/toast';
import { PayWaiting, useCheckout } from '../app/use-checkout';
import { PageHeader } from '../components/AppShell';
import { Dialog } from '../components/Dialog';
import { PeriodToggle, PriceCard } from '../components/PriceCard';
import {
  PLAN_NAMES,
  RECOMMENDED_PLAN,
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
  // Yearly first for someone choosing a first plan: it's the better price.
  const [period, setPeriod] = useState<PlanPeriod>(status?.period ?? 'yearly');
  const [busy, setBusy] = useState<PaidPlanId | 'cancel' | 'undo' | null>(null);
  const [offer, setOffer] = useState<PlanChange | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const checkout = useCheckout();
  const { waiting } = checkout;

  /** Opens Checkout for a plan. Runs inside a click, or the browser blocks the new tab. */
  const pay = (plan: PaidPlanId, chosenPeriod: PlanPeriod, change: PlanChange | null) => {
    if (busy) return;
    setOffer(null);
    checkout.pay(plan, chosenPeriod, change);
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
    <div className="page plans">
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

      <PayWaiting checkout={checkout} />

      <PeriodToggle period={period} onChange={setPeriod} />

      <ul className="price-grid plans__list">
        {PLAN_IDS.map((plan) => {
          const paidPlan = PAID_PLAN_IDS.find((id) => id === plan);
          const isCurrent = plan === current && (paidPlan === undefined || paid?.period === period);
          const isNext = switching?.plan === plan && switching.period === period;
          const opening = checkout.opening !== null && checkout.opening === paidPlan;
          const button = (() => {
            if (!canChoose || isCurrent || isNext) return null;
            if (paidPlan === undefined) {
              // Free: moving to it is cancelling, once the paid time ends.
              return keepsGoing || switching ? (
                <button
                  type="button"
                  className="btn btn--secondary price-card__action"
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
            const label = chooseLabel(paidPlan, period, status);
            const primary = paid ? label.startsWith('Upgrade') : paidPlan === RECOMMENDED_PLAN;
            return (
              <button
                type="button"
                className={`btn ${primary ? 'btn--primary' : 'btn--secondary'} price-card__action`}
                disabled={busy !== null || checkout.opening !== null}
                onClick={() => {
                  choose(paidPlan, period);
                }}
              >
                {busy === paidPlan || opening ? 'Opening…' : label}
              </button>
            );
          })();
          const badge = isCurrent
            ? paid && !keepsGoing
              ? `Until ${formatDay(paid.paidUntil)}`
              : 'Your plan'
            : switching && isNext
              ? `From ${formatDay(switching.startsAt)}`
              : undefined;
          return (
            <PriceCard
              key={plan}
              plan={plan}
              period={period}
              headingLevel={2}
              current={isCurrent}
              recommended={!paid && plan === RECOMMENDED_PLAN}
              badge={badge}
            >
              {button}
              {paidPlan !== undefined && !isSubscribable(paidPlan, period) && (
                <p className="price-card__note">Yearly Max is coming soon. Monthly works now.</p>
              )}
            </PriceCard>
          );
        })}
      </ul>

      <p className="plans__fine-print">
        Prices are in rupees, with no GST or other charges added. Paid with UPI AutoPay or a card
        through Razorpay, renewing automatically until you cancel. Moving to a bigger plan starts it
        at once: you pay only the difference for the rest of the period. Moving to a smaller plan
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
