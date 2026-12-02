import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';

import { formatBytes } from '@arcafold/core/format-bytes';
import type { PaidPlanId } from '@arcafold/types';

import { Dialog } from '../components/Dialog';
import { PlanOptions } from '../components/PlanOptions';
import { PLAN_NAMES, RECOMMENDED_PLAN, onFree, priceLine, storageLine } from '../lib/billing';
import { pluralize } from '../lib/format';
import { useBilling } from './billing';
import { useRouter } from './router';
import { paths } from './routes';
import { useStorageLimit, useStorageUsage } from './storage';
import { useUploads } from './uploads';
import { PayWaiting, useCheckout } from './use-checkout';

/** Why more storage is being offered. */
type Reason = 'nearly-full' | 'full';

interface StorageOffer {
  /** Offers more storage, as from the nudge beside the storage meter. */
  offer: () => void;
}

const StorageOfferContext = createContext<StorageOffer>({ offer: () => undefined });

/** The plans offered on Free: the recommended one, and the next for room to grow. */
const OFFERED: readonly PaidPlanId[] = ['plus', 'pro'];

/**
 * Offers more storage at the two moments it's wanted (docs/billing.md, "Offering more
 * storage"): when photos are turned away because storage is full, and from the nudge once
 * it's nearly full. Buying here tries the turned-away photos again. Website only: the phone
 * apps never show prices or a way to buy.
 */
export function StorageOfferProvider({ children }: { children: ReactNode }) {
  const { status } = useBilling();
  const { refusedForSpace, retryFull } = useUploads();
  const { navigate } = useRouter();
  const used = useStorageUsage();
  const limit = useStorageLimit();
  const [reason, setReason] = useState<Reason | null>(null);
  const [plan, setPlan] = useState<PaidPlanId>(RECOMMENDED_PLAN);
  const shownFor = useRef(0);
  const checkout = useCheckout(() => {
    setReason(null);
    retryFull();
  });

  // Photos newly turned away for space: say so, in place of a bare error.
  useEffect(() => {
    if (refusedForSpace > shownFor.current && status?.available === true) setReason('full');
    shownFor.current = refusedForSpace;
  }, [refusedForSpace, status]);

  const offer = useCallback(() => {
    setPlan(RECOMMENDED_PLAN);
    setReason('nearly-full');
  }, []);
  const value = useMemo(() => ({ offer }), [offer]);

  const close = () => {
    setReason(null);
  };
  const free = onFree(status);
  const current = status && !free ? status.plan : 'free';
  const title = reason === 'full' ? `Your ${storageLine(current)} is full` : 'Get more storage';
  const description =
    reason === 'full'
      ? `${pluralize(refusedForSpace, 'photo')} didn’t upload. ${free ? 'Get more space and they’ll upload right away.' : 'A bigger plan makes room, and they’ll upload right away.'}`
      : `You’ve used ${formatBytes(used)} of your ${formatBytes(limit)}.`;

  return (
    <StorageOfferContext value={value}>
      {children}
      <Dialog open={reason !== null} onClose={close} title={title} description={description}>
        {free ? (
          <div className="storage-offer">
            <PlanOptions
              plans={OFFERED}
              period="monthly"
              selected={plan}
              onSelect={setPlan}
              label="Plans"
            />
            <PayWaiting checkout={checkout} />
            <div className="dialog__actions">
              <button type="button" className="btn btn--secondary" onClick={close}>
                Not now
              </button>
              <button
                type="button"
                className="btn btn--primary"
                disabled={checkout.opening !== null || checkout.waiting !== null}
                onClick={() => {
                  checkout.pay(plan, 'monthly', null);
                }}
              >
                {checkout.opening
                  ? 'Opening…'
                  : reason === 'full'
                    ? `Get ${PLAN_NAMES[plan]} and finish uploading`
                    : `Get ${PLAN_NAMES[plan]} · ${priceLine(plan, 'monthly')}`}
              </button>
            </div>
          </div>
        ) : (
          <div className="dialog__actions">
            <button type="button" className="btn btn--secondary" onClick={close}>
              Not now
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                close();
                navigate(paths.plans);
              }}
            >
              See bigger plans
            </button>
          </div>
        )}
      </Dialog>
    </StorageOfferContext>
  );
}

export function useStorageOffer(): StorageOffer {
  return useContext(StorageOfferContext);
}
