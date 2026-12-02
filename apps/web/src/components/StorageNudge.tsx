import { useState } from 'react';

import { useBilling } from '../app/billing';
import { useStorageLimit, useStorageUsage } from '../app/storage';
import { useStorageOffer } from '../app/storage-offer';
import {
  PLAN_NAMES,
  RECOMMENDED_PLAN,
  photosLine,
  priceLine,
  shouldNudge,
  storageLine,
} from '../lib/billing';
import { Icon } from './Icon';

import './storage-nudge.css';

/** Where "Not now" is remembered, on this browser only: just a time, nothing about photos. */
const DISMISSED_KEY = 'arcafold.storageNudge.until';
/** How long "Not now" hides it. */
export const NUDGE_QUIET_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether "Not now" was pressed less than a week ago. */
function dismissedLately(): boolean {
  try {
    return Number(localStorage.getItem(DISMISSED_KEY) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

/**
 * Offers more storage once Free is 80% used, at the top of the library and in Settings.
 * "Not now" hides it for a week; it comes back regardless once storage is full.
 */
export function StorageNudge() {
  const { status } = useBilling();
  const used = useStorageUsage();
  const limit = useStorageLimit();
  const { offer } = useStorageOffer();
  const [quiet, setQuiet] = useState(dismissedLately);
  const full = used >= limit;
  if (!shouldNudge(status, used, limit) || (!full && quiet)) return null;

  const percent = Math.min(100, Math.floor((used / limit) * 100));
  const plan = RECOMMENDED_PLAN;
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now() + NUDGE_QUIET_MS));
    } catch {
      // Private browsing: it just shows again next time.
    }
    setQuiet(true);
  };

  return (
    <aside className={`storage-nudge${full ? ' is-full' : ''}`} aria-label="Storage">
      <div className="storage-nudge__text">
        <strong>
          {full
            ? `Your ${storageLine('free')} is full`
            : `You’ve used ${String(percent)}% of your ${storageLine('free')}`}
        </strong>
        <span>
          {PLAN_NAMES[plan]} gives you {storageLine(plan)}, {photosLine(plan).toLowerCase()}, for{' '}
          {priceLine(plan, 'monthly')}.
        </span>
      </div>
      <div className="storage-nudge__actions">
        <button type="button" className="btn btn--primary btn--sm" onClick={offer}>
          Get {PLAN_NAMES[plan]}
        </button>
        {!full && (
          <button
            type="button"
            className="storage-nudge__close"
            aria-label="Not now"
            onClick={dismiss}
          >
            <Icon name="x" size={16} />
          </button>
        )}
      </div>
    </aside>
  );
}
