import { formatBytes } from '@arcafold/core/format-bytes';
import { PLAN_PRICES_INR, PLAN_STORAGE } from '@arcafold/types';
import type {
  BillingPayment,
  BillingStatus,
  PaidPlanId,
  PaymentStatus,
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
    return `${storageLine('free')} for everything your account stores.`;
  }
  const storage = `${storageLine(status.plan)} for everything your account stores.`;
  if (status.paymentFailed) {
    const until = formatDay(status.graceUntil ?? status.paidUntil);
    return `${storage} The last payment didn’t go through. Your plan keeps working until ${until} while Razorpay tries again.`;
  }
  if (status.renews) return `${storage} Renews on ${formatDay(status.paidUntil)}.`;
  return `${storage} Ends on ${formatDay(status.paidUntil)}, and won’t renew. Nothing is deleted when it ends.`;
}

const PAYMENT_STATUS: Readonly<Record<PaymentStatus, string>> = {
  paid: 'Paid',
  failed: 'Failed',
  refunded: 'Refunded',
};

/** "Plus, monthly · Paid", "Pro, yearly · Refunded ₹100". */
export function paymentLine(payment: BillingPayment): string {
  const what = `${PLAN_NAMES[payment.plan]}, ${payment.period}`;
  if (payment.status === 'paid' && payment.refunded > 0) {
    return `${what} · Paid, ${formatAmount(payment.refunded, payment.currency)} refunded`;
  }
  return `${what} · ${PAYMENT_STATUS[payment.status]}`;
}
