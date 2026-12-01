import { useCallback, useEffect, useState } from 'react';

import { billingApi } from '@arcafold/core/api';
import type { BillingPayment, BillingStatus } from '@arcafold/types';

import { onVisibleAgain } from '../lib/when-visible';

export interface Billing {
  /** Null until loaded, or if it couldn't be. */
  status: BillingStatus | null;
  payments: BillingPayment[] | null;
  reload: () => void;
  /** Shows a status the server just answered with, without asking again. */
  setStatus: (status: BillingStatus) => void;
}

/**
 * The account's plan and payments, from the server (the only source of truth). Asked for
 * again whenever the tab comes back, since a payment may have finished in another window.
 */
export function useBilling(): Billing {
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [payments, setPayments] = useState<BillingPayment[] | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    billingApi.status().then(
      (next) => {
        if (!cancelled) setStatus(next);
      },
      () => undefined,
    );
    billingApi.payments().then(
      (next) => {
        if (!cancelled) setPayments(next.payments);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [version]);
  const reload = useCallback(() => {
    setVersion((current) => current + 1);
  }, []);
  useEffect(() => onVisibleAgain(reload), [reload]);
  return { status, payments, reload, setStatus };
}
