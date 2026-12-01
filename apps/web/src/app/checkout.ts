/**
 * Razorpay's payment window runs on its own origin, pay.arcafold.com (apps/api/src/pay),
 * never on this one: its script must not share a page or an origin with decrypted photos,
 * keys or the session. The app opens that page in a new tab, so Arcafold stays unlocked, and
 * asks the server whether the plan is paid (docs/billing.md).
 */
export const PAY_ORIGIN = 'https://pay.arcafold.com';

/**
 * The payment page for one subscription. Its details ride in the fragment, which browsers
 * never send to a server, and the page removes it as soon as it has read it.
 */
export function payUrl(subscriptionId: string, keyId: string, origin = PAY_ORIGIN): string {
  const fragment = new URLSearchParams([
    ['sub', subscriptionId],
    ['key', keyId],
  ]);
  return `${origin}/checkout#${fragment.toString()}`;
}

/**
 * Opens the payment page straight away, while the click still allows a new tab. It says it's
 * getting ready until the subscription exists and `payUrl` is set as the tab's address (only
 * the fragment changes, so the page doesn't reload). The tab is cut off from this one before
 * it leaves this origin, so it can't reach back. Null if the browser blocked it.
 */
export function openPayTab(origin = PAY_ORIGIN): Window | null {
  const tab = window.open('', '_blank');
  if (!tab) return null;
  tab.opener = null;
  tab.location.href = `${origin}/checkout`;
  return tab;
}
