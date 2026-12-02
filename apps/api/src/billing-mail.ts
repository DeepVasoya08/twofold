import type { PaidPlanId, PaymentKind, PlanPeriod } from '@arcafold/types';
import { PLAN_PRICES_INR, PLAN_STORAGE } from '@arcafold/types';

import type { Mail } from './mail';
import { compose } from './mail-templates';

/**
 * Billing emails (docs/billing.md, "Emails"). Like every Arcafold email they are about the
 * account as a whole: storage is the account's total, never a space's.
 */

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const PLANS_URL = 'arcafold.com/settings/plans';
const PAYMENTS_URL = 'arcafold.com/payments';
/** Where the storage emails' buttons go: Plans, after signing in on the site. */
export const PLANS_LINK = 'https://arcafold.com/settings/plans';
const HELP_URL = 'arcafold.com/help';

const PLAN_NAMES: Readonly<Record<PaidPlanId, string>> = {
  plus: 'Plus',
  pro: 'Pro',
  max: 'Max',
};

/** "₹119" or "₹170.32", from paise. */
export function rupees(paise: number): string {
  const whole = Math.floor(paise / 100);
  const rest = paise % 100;
  const grouped = whole.toLocaleString('en-IN');
  return rest === 0 ? `₹${grouped}` : `₹${grouped}.${String(rest).padStart(2, '0')}`;
}

/** "2 Mar 2027", in India's time, where plans are sold. */
export function mailDate(when: number): string {
  const date = new Date(when + IST_OFFSET_MS);
  const month = date.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
  return `${String(date.getUTCDate())} ${month} ${String(date.getUTCFullYear())}`;
}

/** "3.4 GB": storage the way the app shows it (1 GB = 1024³ bytes). */
export function gigabytes(bytes: number): string {
  const gb = bytes / PLAN_STORAGE.free;
  return `${gb >= 10 ? gb.toFixed(0) : gb.toFixed(1)} GB`;
}

export interface Receipt {
  amount: number;
  plan: PaidPlanId;
  period: PlanPeriod;
  kind: PaymentKind;
  invoiceNumber: string;
  at: number;
}

/** Sent once for each paid payment. The invoice itself is on the Payments page. */
export function paymentReceivedMail(to: string, receipt: Receipt): Mail {
  const plan = PLAN_NAMES[receipt.plan];
  const what =
    receipt.kind === 'upgrade'
      ? `the upgrade to Arcafold ${plan} for the rest of your billing period`
      : `Arcafold ${plan}, ${receipt.period}`;
  return compose(
    to,
    `Payment received: ${rupees(receipt.amount)}`,
    [
      `Thanks, we’ve received your payment for ${what}.`,
      `Your invoice is on the Payments page in Arcafold (${PAYMENTS_URL}).`,
    ],
    {
      details: [
        ['Amount', rupees(receipt.amount)],
        ['Invoice', receipt.invoiceNumber],
        ['Date', mailDate(receipt.at)],
      ],
    },
  );
}

/** Sent once when a renewal fails and the plan goes into grace. */
export function renewalFailedMail(to: string, plan: PaidPlanId, graceUntil: number): Mail {
  return compose(to, `We couldn’t renew your Arcafold ${PLAN_NAMES[plan]} plan`, [
    `The renewal payment for your Arcafold ${PLAN_NAMES[plan]} plan didn’t go through. Razorpay will try again over the next few days, so make sure your UPI or card can be charged.`,
    `Your plan keeps working until ${mailDate(graceUntil)}. If it still can’t be charged by then, choose your plan again from Plans (${PLANS_URL}).`,
  ]);
}

/** What happens to an account over the Free plan's 1 GB once its plan has ended. */
function afterEnding(used: number, deleteFrom: number): string {
  return `You’re using ${gigabytes(used)}, and the Free plan has 1 GB. Without a plan, nothing new can be uploaded, but everything stays and you can still view, download and delete. If you’re still over 1 GB on ${mailDate(deleteFrom)}, your newest uploads will be deleted until you’re under it.`;
}

/** Sent a week before a plan that won't renew ends, only if the account is over 1 GB. */
export function planEndingMail(
  to: string,
  plan: PaidPlanId,
  endsAt: number,
  used: number,
  deleteFrom: number,
): Mail {
  return compose(to, `Your Arcafold ${PLAN_NAMES[plan]} plan ends on ${mailDate(endsAt)}`, [
    `Your Arcafold ${PLAN_NAMES[plan]} plan won’t renew, so it ends on ${mailDate(endsAt)}.`,
    afterEnding(used, deleteFrom),
    `To keep your plan, open Plans (${PLANS_URL}) and choose Keep ${PLAN_NAMES[plan]}.`,
  ]);
}

/** Sent when the last paid plan has ended and the account is over 1 GB: the clock starts. */
export function planEndedMail(
  to: string,
  plan: PaidPlanId,
  used: number,
  deleteFrom: number,
): Mail {
  return compose(to, `Your Arcafold ${PLAN_NAMES[plan]} plan has ended`, [
    `Your Arcafold ${PLAN_NAMES[plan]} plan has ended, and your account is on the Free plan.`,
    afterEnding(used, deleteFrom),
    `To get your storage back, choose a plan from Plans (${PLANS_URL}). Or delete enough to get under 1 GB.`,
  ]);
}

/** Sent two months, one month and a week before the newest uploads go. */
export function overLimitWarningMail(
  to: string,
  daysLeft: number,
  used: number,
  deleteFrom: number,
): Mail {
  const left =
    daysLeft >= 28 ? `${String(Math.round(daysLeft / 30))} month` : `${String(daysLeft)} day`;
  const plural = left.startsWith('1 ') ? left : `${left}s`;
  return compose(to, `${plural} until your newest Arcafold uploads are deleted`, [
    `Your account is still over the Free plan’s 1 GB: you’re using ${gigabytes(used)}. If it’s still over on ${mailDate(deleteFrom)}, your newest uploads will be deleted until you’re under 1 GB.`,
    `To keep everything, choose a plan from Plans (${PLANS_URL}), or delete enough to get under 1 GB. Either one stops this.`,
  ]);
}

/** Sent after the newest uploads were deleted, with what's left. */
export function uploadsDeletedMail(to: string, photos: number, bytes: number, left: number): Mail {
  const what = photos === 1 ? '1 photo' : `${String(photos)} photos`;
  const after =
    left <= PLAN_STORAGE.free
      ? 'Your account is now within the Free plan’s 1 GB, and you can upload again.'
      : `Your account still stores ${gigabytes(left)}, which includes photos we can’t remove this way, so uploads stay paused until you’re under 1 GB.`;
  return compose(to, 'We deleted your newest Arcafold uploads', [
    `Your account stayed over the Free plan’s 1 GB for three months after your plan ended, so we deleted your ${what} uploaded most recently (${gigabytes(bytes)}), as we said we would. They can’t be brought back.`,
    after,
    `To store more, choose a plan from Plans (${PLANS_URL}).`,
  ]);
}

/** What Plus gives, for the emails that offer more storage. Prices from the shared list. */
function plusLine(): string {
  return `Plus gives you 50 GB, about 12,000 photos, for ${rupees(PLAN_PRICES_INR.plus.monthly)} a month.`;
}

/** Sent once, right after sign-up on the website or a phone. */
export function welcomeMail(to: string, name: string): Mail {
  const hello = name.trim() ? `Hi ${name.trim()}, your` : 'Your';
  return compose(
    to,
    'Welcome to Arcafold',
    [
      `${hello} account is ready. Photos are encrypted on your device before they’re uploaded, so only you can open them.`,
      'Keep your recovery key somewhere safe. It’s the only way back in if you forget your password.',
      `The Free plan has 1 GB, about 250 photos, with every feature. When you need more room, ${plusLine()}`,
      `You can choose a plan any time at arcafold.com. Questions? ${HELP_URL}`,
    ],
    { button: { label: 'See plans', url: PLANS_LINK, after: 2 } },
  );
}

/** Sent once, when an account on Free passes 80% of its 1 GB. */
export function storageNearlyFullMail(to: string, used: number): Mail {
  return compose(
    to,
    'You’ve used 80% of your Arcafold storage',
    [
      `Your account is using ${gigabytes(used)} of the Free plan’s 1 GB. Once it’s full, new photos won’t upload until there’s room.`,
      `${plusLine()} Cancel any time.`,
      'Or delete photos and files you don’t need.',
    ],
    { button: { label: 'Get more storage', url: PLANS_LINK, after: 1 } },
  );
}

/**
 * Sent when an account on Free is turned away for lack of space, and once more a week later
 * if it still is.
 */
export function storageFullMail(to: string, reminder: boolean): Mail {
  return compose(
    to,
    reminder ? 'Your Arcafold storage is still full' : 'Your Arcafold storage is full',
    [
      'Your account has used all of the Free plan’s 1 GB, so new photos and files can’t upload. Everything already stored is safe.',
      `${plusLine()} Photos waiting on your devices upload as soon as you have it.`,
      'Or delete photos and files you don’t need to make room.',
    ],
    { button: { label: 'Get more storage', url: PLANS_LINK, after: 1 } },
  );
}
