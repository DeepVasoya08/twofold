import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { billingApi } from '@arcafold/core/api';
import type { BillingPayment, BillingStatus } from '@arcafold/types';

import { onVisibleAgain } from '../lib/when-visible';

export interface Billing {
  /** Null until loaded, or if it couldn't be. */
  status: BillingStatus | null;
  /** Whether asking for the status failed, so it may never come. */
  failed: boolean;
  payments: BillingPayment[] | null;
  reload: () => void;
  /** Shows a status the server just answered with, without asking again. */
  setStatus: (status: BillingStatus) => void;
}

const BillingContext = createContext<Billing | null>(null);

const nothing: Billing = {
  status: null,
  failed: false,
  payments: null,
  reload: () => undefined,
  setStatus: () => undefined,
};

/**
 * The account's plan and payments, from the server (the only source of truth), shared by
 * the sidebar, Settings, Plans and Payments. Asked for once per unlock and again whenever
 * the tab comes back, since a payment may have finished in another window.
 */
export function BillingProvider({
  children,
  remote,
}: {
  children: ReactNode;
  /** Whether a server is behind the vault (not in previews and tests). */
  remote: boolean;
}) {
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [payments, setPayments] = useState<BillingPayment[] | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!remote) return;
    let cancelled = false;
    billingApi.status().then(
      (next) => {
        if (cancelled) return;
        setStatus(next);
        setFailed(false);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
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
  }, [remote, version]);
  const reload = useCallback(() => {
    setVersion((current) => current + 1);
  }, []);
  useEffect(() => (remote ? onVisibleAgain(reload) : undefined), [remote, reload]);
  // A new status may come with a new payment (a plan just bought), so payments follow it.
  const show = useCallback(
    (next: BillingStatus) => {
      setStatus(next);
      reload();
    },
    [reload],
  );
  const value = useMemo(
    () => ({ status, failed, payments, reload, setStatus: show }),
    [status, failed, payments, reload, show],
  );
  return <BillingContext value={value}>{children}</BillingContext>;
}

export function useBilling(): Billing {
  return useContext(BillingContext) ?? nothing;
}
