/**
 * When accounts on Free hear that their storage is filling up (docs/billing.md, "Offering
 * more storage"). Each email is sent once per account, recorded in billing_notices.
 */

/** Share of the limit at which the "80% used" email goes. */
export const NEARLY_FULL_FROM = 0.8;
/**
 * Share of the limit an account must already use for a refused upload to count as "full":
 * a big upload refused at 50% used isn't a full account.
 */
export const FULL_FROM = 0.9;
/** How long after the "full" email its one reminder goes, if still full. */
export const FULL_REMINDER_MS = 7 * 24 * 60 * 60 * 1000;

export const STORAGE_NEARLY_FULL_KEY = 'storage:nearly-full';
export const STORAGE_FULL_KEY = 'storage:full';
export const STORAGE_FULL_REMINDER_KEY = 'storage:full-reminder';
