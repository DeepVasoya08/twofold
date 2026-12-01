import { PAGE_CSS, PAGE_HTML, PAGE_SCRIPT } from './page';

/**
 * The arcafold-pay Worker, on pay.arcafold.com only (wrangler.pay.jsonc). It serves the one
 * page that loads Razorpay Checkout, so Razorpay's script never runs on arcafold.com, where
 * decrypted photos, keys and the session live. It has no bindings, sees no cookie of
 * Arcafold's (those belong to arcafold.com alone) and stores nothing. See docs/billing.md.
 */

export const APP_ORIGIN = 'https://arcafold.com';

/**
 * Only Razorpay's hosts, and only what Checkout needs: its script, its frames and the calls
 * they make. Nothing of Arcafold's is on this page for it to reach.
 */
export const PAY_CSP = [
  "default-src 'none'",
  "script-src 'self' https://checkout.razorpay.com",
  "style-src 'self' 'unsafe-inline'",
  'img-src https://*.razorpay.com data:',
  'connect-src https://*.razorpay.com',
  'frame-src https://*.razorpay.com',
  'form-action https://*.razorpay.com',
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join('; ');

const COMMON_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const FILES: Record<string, { body: string; type: string }> = {
  '/checkout': { body: PAGE_HTML, type: 'text/html; charset=utf-8' },
  '/checkout.js': { body: PAGE_SCRIPT, type: 'text/javascript; charset=utf-8' },
  '/checkout.css': { body: PAGE_CSS, type: 'text/css; charset=utf-8' },
};

export function handlePay(request: Request): Response {
  const url = new URL(request.url);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
    url.protocol = 'https:';
    return Response.redirect(url.toString(), 308);
  }
  const file = FILES[url.pathname];
  if (!file || (request.method !== 'GET' && request.method !== 'HEAD')) {
    // Anything else here is someone looking for Arcafold itself.
    return Response.redirect(APP_ORIGIN, 302);
  }
  return new Response(request.method === 'HEAD' ? null : file.body, {
    headers: { ...COMMON_HEADERS, 'Content-Security-Policy': PAY_CSP, 'Content-Type': file.type },
  });
}

export default {
  fetch(request) {
    return handlePay(request);
  },
} satisfies ExportedHandler;
