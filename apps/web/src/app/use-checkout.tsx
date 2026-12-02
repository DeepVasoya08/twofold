import { useCallback, useEffect, useRef, useState } from 'react';

import { billingApi } from '@arcafold/core/api';
import { errorMessage } from '@arcafold/core/errors';
import type { PaidPlanId, PlanChange, PlanPeriod } from '@arcafold/types';

import { Icon } from '../components/Icon';
import { PLAN_NAMES, formatDay } from '../lib/billing';
import { useBilling } from './billing';
import { openPayTab, payUrl } from './checkout';
import { useToast } from './toast';

/** How often to ask whether a payment has gone through, while one is open in another tab. */
export const CONFIRM_EVERY_MS = 4_000;
/** How long to keep asking before leaving it to the "I’ve paid" button. */
const CONFIRM_FOR_MS = 10 * 60 * 1000;

export interface Waiting {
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
export function doneMessage(waiting: Waiting): string {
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

export interface Checkout {
  /** The plan whose payment page is being made ready. */
  opening: PaidPlanId | null;
  /** A payment open in another tab, until the server says Razorpay has it. */
  waiting: Waiting | null;
  /** Opens Razorpay for a plan. Call it inside a click, or the browser blocks the new tab. */
  pay: (plan: PaidPlanId, period: PlanPeriod, change: PlanChange | null) => void;
  /** Asks the server now, saying so if Razorpay hasn't confirmed yet. */
  checkNow: () => void;
}

/**
 * Buying or changing a plan: payment happens on pay.arcafold.com in another tab, and the plan
 * shows here only once the server says Razorpay has it. Shared by Plans, the plan picker
 * after sign-up and the storage prompts. `onDone` runs once it's confirmed.
 */
export function useCheckout(onDone?: (waiting: Waiting) => void): Checkout {
  const { setStatus } = useBilling();
  const toast = useToast();
  const [opening, setOpening] = useState<PaidPlanId | null>(null);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const confirming = useRef(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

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
              done.current?.(shown);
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

  const pay = (plan: PaidPlanId, period: PlanPeriod, change: PlanChange | null) => {
    if (opening) return;
    const tab = openPayTab();
    setOpening(plan);
    billingApi
      .subscribe(plan, period)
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
        setOpening(null);
      });
  };

  const checkNow = () => {
    if (waiting) confirm(waiting, false);
  };

  return { opening, waiting, pay, checkNow };
}

/** "Finish paying in the other tab", with a way to open the page if the tab was blocked. */
export function PayWaiting({ checkout }: { checkout: Checkout }) {
  const { waiting } = checkout;
  if (!waiting) return null;
  return (
    <div className="pay-waiting" role="status">
      <Icon name="info" size={20} />
      <div className="pay-waiting__text">
        <strong>Finish paying in the other tab</strong>
        <span>
          {waiting.blocked
            ? 'Your browser blocked the new tab. Open the payment page, pay there, then come back here.'
            : 'Pay in Razorpay’s window there. This page shows your new plan as soon as Razorpay confirms it.'}
        </span>
      </div>
      <div className="pay-waiting__actions">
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
        <button type="button" className="btn btn--secondary btn--sm" onClick={checkNow(checkout)}>
          I’ve paid
        </button>
      </div>
    </div>
  );
}

const checkNow = (checkout: Checkout) => () => {
  checkout.checkNow();
};
