import { formatBytes } from '@arcafold/core/format-bytes';
import { PLAN_PRICES_INR, PLAN_STORAGE } from '@arcafold/types';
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
  if (!status || status.plan === 'free') return `Choose ${name}`;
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
