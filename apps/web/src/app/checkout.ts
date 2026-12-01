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
 * Opens a tab straight away, while the click still allows it, and shows a waiting message in
 * it until the subscription exists and the caller sends it to `payUrl`. It stays on its blank
 * page until then: both origins send `Cross-Origin-Opener-Policy: same-origin`, so once the
 * tab reaches pay.arcafold.com this one can no longer move it. The tab can't reach back into
 * this one. Null if the browser blocked it.
 */
export function openPayTab(): Window | null {
  const tab = window.open('', '_blank');
  if (!tab) return null;
  tab.opener = null;
  try {
    showWaiting(tab.document);
  } catch {
    // Only the message is lost; the tab still goes to the payment page.
  }
  return tab;
}

/** Fills the blank tab, styled through the DOM: the app's CSP allows no inline styles. */
function showWaiting(doc: Document): void {
  doc.title = 'Arcafold · Payment';
  const root = doc.documentElement.style;
  root.colorScheme = 'light dark';
  root.fontFamily = 'system-ui, sans-serif';
  const body = doc.body.style;
  body.display = 'grid';
  body.placeContent = 'center';
  body.minHeight = '100vh';
  body.margin = '0';
  body.textAlign = 'center';
  const heading = doc.createElement('h1');
  heading.textContent = 'Getting your payment ready…';
  heading.style.fontSize = '1.25rem';
  const note = doc.createElement('p');
  note.textContent = 'This takes a few seconds.';
  doc.body.replaceChildren(heading, note);
}
