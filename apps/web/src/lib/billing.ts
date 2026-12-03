import { formatBytes } from '@arcafold/core/format-bytes';
import { PLAN_PRICES_INR, PLAN_STORAGE, isSubscribable } from '@arcafold/types';
import type {
  BillingPayment,
  BillingStatus,
  OverLimit,
  PaidPlanId,
  PaymentStatus,
  PlanChange,
  PlanId,
  PlanPeriod,
} from '@arcafold/types';

/** Words for plans and payments, shared by the Plans page, Settings and invoices. */

export const PLAN_NAMES: Readonly<Record<PlanId, string>> = {
  free: 'Free',
  plus: 'Plus',
  pro: 'Pro',
  max: 'Max',
};

const wholeRupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
const rupeesAndPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
});

/** "₹119", "₹24,739" or "₹49.50", from paise. */
export function formatInr(paise: number): string {
  return (paise % 100 === 0 ? wholeRupees : rupeesAndPaise).format(paise / 100);
}

/** An amount in its own currency; rupees are the only one sold today. */
export function formatAmount(amount: number, currency: string): string {
  if (currency === 'INR') return formatInr(amount);
  return `${currency} ${(amount / 100).toFixed(2)}`;
}

/** "₹119 a month" or "₹1,309 a year". */
export function priceLine(plan: PaidPlanId, period: PlanPeriod): string {
  return `${formatInr(PLAN_PRICES_INR[plan][period])} a ${period === 'monthly' ? 'month' : 'year'}`;
}

/**
 * About how many photos each plan holds, at roughly 4 MB a photo as stored (a phone photo
 * with its preview), rounded down. People think in photos, not gigabytes.
 */
export const PLAN_PHOTOS: Readonly<Record<PlanId, number>> = {
  free: 250,
  plus: 12_000,
  pro: 50_000,
  max: 250_000,
};

/** The plan shown first and picked already: the one that fits most people's camera roll. */
export const RECOMMENDED_PLAN: PaidPlanId = 'plus';

/** "About 12,000 photos". */
export function photosLine(plan: PlanId): string {
  return `About ${PLAN_PHOTOS[plan].toLocaleString('en-IN')} photos`;
}

/**
 * A yearly plan's price spread over 12 months, rounded to whole rupees, in paise: what
 * the landing page and Plans show as "/month" for yearly.
 */
export function yearlyPerMonth(plan: PaidPlanId): number {
  return Math.round(PLAN_PRICES_INR[plan].yearly / 12 / 100) * 100;
}

/**
 * "Less than ₹4 a day": a plan's price spread over the days it pays for, rounded up so it is
 * never less than the real figure.
 */
export function perDayLine(plan: PaidPlanId, period: PlanPeriod): string {
  const paise = PLAN_PRICES_INR[plan][period];
  const yearly = period === 'yearly' ? paise : paise * 12;
  const perDay = yearly / 365 / 100;
  const shown = Math.ceil(perDay);
  return `${shown === perDay ? 'About' : 'Less than'} ${formatInr(shown * 100)} a day`;
}

/** What a yearly plan costs if paid month by month instead, in paise. */
export function twelveMonths(plan: PaidPlanId): number {
  return PLAN_PRICES_INR[plan].monthly * 12;
}

/** One line on who each plan is for, under its button. */
export const PLAN_FITS: Readonly<Record<PlanId, string>> = {
  free: 'To try Arcafold out.',
  plus: 'Fits most phones’ whole camera roll.',
  pro: 'For years of photos, or a whole family’s.',
  max: 'For photographers and very large archives.',
};

/** The next plan up from `plan`, or null on the biggest. */
export function nextPlanUp(plan: PlanId): PaidPlanId | null {
  switch (plan) {
    case 'free':
      return 'plus';
    case 'plus':
      return 'pro';
    case 'pro':
      return 'max';
    case 'max':
      return null;
  }
}

/** From how full the account is (a fraction of its limit) to offer more storage. */
export const NUDGE_FROM = 0.8;

/** Whether the account is on Free, with no paid time left, so a plan is bought outright. */
export function onFree(status: BillingStatus | null): boolean {
  return status === null || status.plan === 'free' || status.paidUntil === null;
}

/**
 * Whether to offer more storage beside the meter: on Free, with plans on sale, from
 * `NUDGE_FROM` of the limit used.
 */
export function shouldNudge(status: BillingStatus | null, used: number, limit: number): boolean {
  return status?.available === true && onFree(status) && limit > 0 && used / limit >= NUDGE_FROM;
}

/** A plan and period picked before paying, carried in the address through sign-up. */
export interface PlanChoice {
  plan: PaidPlanId;
  period: PlanPeriod;
}

const PAID_PLANS: readonly string[] = ['plus', 'pro', 'max'];

/**
 * The plan picked on the landing page, from `?plan=plus&period=yearly`. Anything else, or a
 * pair that isn't sold, is no choice at all. It only preselects a plan: the server prices it.
 */
export function parsePlanChoice(search: string): PlanChoice | null {
  const params = new URLSearchParams(search);
  const plan = params.get('plan');
  const period = params.get('period') ?? 'monthly';
  if (plan === null || !PAID_PLANS.includes(plan)) return null;
  if (period !== 'monthly' && period !== 'yearly') return null;
  const choice: PlanChoice = { plan: plan as PaidPlanId, period };
  return isSubscribable(choice.plan, choice.period) ? choice : null;
}

/** `path` with the plan picked added to its query, keeping what it has. */
export function withPlanChoice(path: string, choice: PlanChoice | null): string {
  if (choice === null) return path;
  const query = `plan=${choice.plan}&period=${choice.period}`;
  return `${path}${path.includes('?') ? '&' : '?'}${query}`;
}

/** "50 GB", "1 TB". */
export function storageLine(plan: PlanId): string {
  return formatBytes(PLAN_STORAGE[plan]);
}

const day = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

/** "1 January 2027". */
export function formatDay(ms: number): string {
  return day.format(new Date(ms));
}

/** One sentence on where the plan stands: renewing, ending, or a failed payment. */
export function planStatusLine(status: BillingStatus): string {
  if (status.plan === 'free' || status.paidUntil === null) {
    const free = `${storageLine('free')} for everything your account stores.`;
    return status.overLimit ? `${free} ${overLimitLine(status.overLimit)}` : free;
  }
  const storage = `${storageLine(status.plan)} for everything your account stores.`;
  if (status.paymentFailed) {
    const until = formatDay(status.graceUntil ?? status.paidUntil);
    return `${storage} The last payment didn’t go through. Your plan keeps working until ${until} while Razorpay tries again.`;
  }
  const next = status.scheduled;
  if (status.renews || (next?.plan === status.plan && next.period === status.period)) {
    return `${storage} Renews on ${formatDay(status.paidUntil)}.`;
  }
  if (next) {
    return `${storage} On ${formatDay(next.startsAt)} it switches to ${PLAN_NAMES[next.plan]}, ${priceLine(next.plan, next.period)}.`;
  }
  return `${storage} Ends on ${formatDay(status.paidUntil)}, and won’t renew.`;
}

/**
 * What being over Free's limit after a plan has ended means (docs/billing.md, "After a plan
 * ends"): uploads are paused, and the newest go from `deleteFrom`.
 */
export function overLimitLine(overLimit: OverLimit): string {
  return `You’re over it, so uploads are paused. Choose a plan or delete enough to get under it before ${formatDay(overLimit.deleteFrom)}, or your newest uploads will be deleted until you are.`;
}

const PAYMENT_STATUS: Readonly<Record<PaymentStatus, string>> = {
  paid: 'Paid',
  failed: 'Failed',
  refunded: 'Refunded',
};

/** What a payment was for: "Plus, monthly", or "Upgrade to Pro" for an upgrade's charge. */
export function paymentFor(payment: BillingPayment): string {
  return payment.kind === 'upgrade'
    ? `Upgrade to ${PLAN_NAMES[payment.plan]}`
    : `${PLAN_NAMES[payment.plan]}, ${payment.period}`;
}

/** "Plus, monthly · Paid", "Pro, yearly · Refunded ₹100". */
export function paymentLine(payment: BillingPayment): string {
  const what = paymentFor(payment);
  if (payment.status === 'paid' && payment.refunded > 0) {
    return `${what} · Paid, ${formatAmount(payment.refunded, payment.currency)} refunded`;
  }
  return `${what} · ${PAYMENT_STATUS[payment.status]}`;
}

/** "a month" or "a year". */
function per(period: PlanPeriod): string {
  return period === 'monthly' ? 'a month' : 'a year';
}

/**
 * What choosing a plan will do, in a sentence or two, for the step before payment. The
 * amounts are the server's (`PlanChange`), never worked out here.
 */
export function changeSummary(change: PlanChange, status: BillingStatus | null): string {
  const name = PLAN_NAMES[change.plan];
  const price = `${formatInr(change.price)} ${per(change.period)}`;
  const current = status && status.plan !== 'free' ? PLAN_NAMES[status.plan] : null;
  switch (change.kind) {
    case 'new':
      return `You pay ${formatInr(change.price)} now, then ${price} until you cancel.`;
    case 'upgrade': {
      const from = change.startsAt === null ? '' : ` on ${formatDay(change.startsAt)}`;
      const upfront = formatInr(change.upfront ?? 0);
      return `${name} starts now. You pay ${upfront} today: ${name} for the rest of this period, less the unused part of ${current ?? 'your plan'}. Then it renews at ${price}${from}.`;
    }
    case 'switch': {
      const until = change.startsAt === null ? '' : ` until ${formatDay(change.startsAt)}`;
      return `Nothing to pay now. You keep ${current ?? 'your plan'}${until}, then ${name} starts at ${price}.`;
    }
    case 'resume': {
      const on = change.startsAt === null ? '' : ` on ${formatDay(change.startsAt)}`;
      return `Nothing to pay now. ${name} carries on and renews${on} at ${price}.`;
    }
  }
}

/** The button that picks a plan, given the one the account has. */
export function chooseLabel(
  plan: PaidPlanId,
  period: PlanPeriod,
  status: BillingStatus | null,
): string {
  const name = PLAN_NAMES[plan];
  if (!status || status.plan === 'free') return `Get ${name}`;
  if (PLAN_STORAGE[plan] > PLAN_STORAGE[status.plan]) return `Upgrade to ${name}`;
  if (plan === status.plan) return `Switch to ${period}`;
  return `Switch to ${name}`;
}

/** Whether the account stores more than `plan` allows, so uploads would pause on it. */
export function overLimitOn(plan: PlanId, used: number): boolean {
  return used > PLAN_STORAGE[plan];
}

/** "Paid", "Failed", "Refunded" or "Paid, ₹100 refunded". */
export function paymentStatusText(payment: BillingPayment): string {
  if (payment.status === 'paid' && payment.refunded > 0) {
    return `Paid, ${formatAmount(payment.refunded, payment.currency)} refunded`;
  }
  return PAYMENT_STATUS[payment.status];
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

/** 0 to 99 in words ("" for 0). */
function underHundred(n: number): string {
  if (n < 20) return ONES[n] ?? '';
  const ones = ONES[n % 10] ?? '';
  return `${TENS[Math.floor(n / 10)] ?? ''}${ones ? ` ${ones}` : ''}`;
}

/** 0 to 999 in words ("" for 0). */
function underThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = underHundred(n % 100);
  if (hundreds === 0) return rest;
  return `${ONES[hundreds] ?? ''} Hundred${rest ? ` ${rest}` : ''}`;
}

/** A whole number in words, counted the Indian way (thousand, lakh, crore). */
function indianWords(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${indianWords(crore)} Crore`);
  if (lakh) parts.push(`${underHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${underHundred(thousand)} Thousand`);
  if (rest) parts.push(underThousand(rest));
  return parts.join(' ');
}

/** "Rupees One Thousand Three Hundred Nine only", from paise, as Indian invoices write it. */
export function rupeesInWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const remainder = paise % 100;
  const words = `Rupees ${indianWords(rupees)}`;
  return remainder === 0 ? `${words} only` : `${words} and ${underHundred(remainder)} Paise only`;
}
