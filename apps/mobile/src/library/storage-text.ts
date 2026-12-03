import { formatBytes } from '@arcafold/core/format-bytes';
import type { BillingStatus } from '@arcafold/types';
import { PLAN_STORAGE } from '@arcafold/types';

/**
 * The storage line on the Settings card: the account's total across both spaces, the same
 * in either one, as on the web, and how full the bar is (0 to 1).
 */
export function storageShown(used: number, limit: number): { label: string; fraction: number } {
  const fraction = limit > 0 ? Math.min(1, Math.max(0, used / limit)) : 0;
  return { label: `${formatBytes(used)} of ${formatBytes(limit)}`, fraction };
}

const PLAN_NAMES = { free: 'Free', plus: 'Plus', pro: 'Pro', max: 'Max' } as const;

const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

/** "10 December 2026", as the web writes plan and deletion dates. */
export function formatLongDay(ms: number): string {
  return day.format(new Date(ms));
}

/**
 * The plan under the storage bar, and a note when something about it needs knowing. The phone
 * apps never show prices, ways to buy, or links to buy (docs/mobile.md, "Plans"): plans are
 * bought on the web only, so this only says where the account stands.
 */
export function planShown(status: BillingStatus): { plan: string; note: string | null } {
  const plan = `${PLAN_NAMES[status.plan]} plan`;
  if (status.overLimit) {
    return {
      plan,
      note: `Your account is over the Free plan’s ${formatBytes(PLAN_STORAGE.free)}, so uploads are paused. If it’s still over on ${day.format(new Date(status.overLimit.deleteFrom))}, your newest uploads will be deleted until it’s under.`,
    };
  }
  if (status.plan !== 'free' && status.paidUntil !== null) {
    if (status.paymentFailed) {
      const until = day.format(new Date(status.graceUntil ?? status.paidUntil));
      return {
        plan,
        note: `The last payment didn’t go through. Your plan keeps working until ${until}.`,
      };
    }
    if (!status.renews && status.scheduled === null) {
      return { plan, note: `Ends on ${day.format(new Date(status.paidUntil))}.` };
    }
  }
  return { plan, note: null };
}
