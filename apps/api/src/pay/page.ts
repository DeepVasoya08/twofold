/**
 * The payment page's HTML and script (docs/billing.md). It holds nothing of Arcafold's: no
 * session, no keys, no photos. It reads a subscription id and Razorpay's public key id from
 * the fragment, opens Razorpay Checkout for it, and tells the buyer to go back to Arcafold,
 * which asks the server whether the payment went through.
 */

/** Razorpay Checkout's script. */
export const CHECKOUT_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

export const PAGE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <title>Pay · Arcafold</title>
    <link rel="stylesheet" href="/checkout.css" />
  </head>
  <body>
    <main>
      <p class="brand">Arcafold</p>
      <h1 id="title">Opening Razorpay…</h1>
      <p id="message">Pay in the window that opens. When you’re done, go back to your Arcafold tab.</p>
      <button id="again" type="button" hidden>Open payment window again</button>
    </main>
    <script src="/checkout.js"></script>
  </body>
</html>
`;

export const PAGE_CSS = `:root { color-scheme: light dark; --accent: #2f4bf0; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center;
  font: 16px/1.5 system-ui, sans-serif; background: #f6f6f3; color: #15171c; }
@media (prefers-color-scheme: dark) { body { background: #111317; color: #eceef2; } }
main { max-width: 420px; padding: 24px; text-align: center; }
.brand { margin: 0 0 8px; font-weight: 800; color: var(--accent); }
h1 { margin: 0 0 8px; font-size: 22px; }
p { margin: 0 0 16px; }
button { padding: 10px 18px; border: 0; border-radius: 999px; background: var(--accent);
  color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
`;

/**
 * Plain browser JavaScript, served as /checkout.js. Ids are checked against the same shapes
 * the server makes before they go anywhere, and the fragment is cleared from the address bar
 * and history straight away.
 */
export const PAGE_SCRIPT = `(function () {
  'use strict';
  var title = document.getElementById('title');
  var message = document.getElementById('message');
  var again = document.getElementById('again');
  var sub = '';
  var key = '';
  var loaded = false;
  var started = false;
  function show(heading, text, retry) {
    title.textContent = heading;
    message.textContent = text;
    again.hidden = !retry;
  }
  function open() {
    var checkout = new window.Razorpay({
      key: key,
      subscription_id: sub,
      name: 'Arcafold',
      description: 'Arcafold plan',
      theme: { color: '#2f4bf0' },
      handler: function () {
        show('Payment done', 'Go back to your Arcafold tab: your new plan shows there in a moment. You can close this tab.', false);
        setTimeout(function () { window.close(); }, 3000);
      },
      modal: {
        ondismiss: function () {
          show('Payment not finished', 'Nothing was charged. Open the window again, or close this tab.', true);
        }
      }
    });
    checkout.open();
  }
  function startWhenReady() {
    if (loaded && sub && !started) {
      started = true;
      open();
    }
  }
  // Arcafold opens this tab at once and adds the payment's details to the fragment a moment
  // later, once its server has set the payment up. The fragment never reaches a server, and
  // is cleared from the address bar as soon as it is read.
  function readFragment() {
    if (!location.hash) return false;
    var params = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, '', location.pathname);
    var nextSub = params.get('sub') || '';
    var nextKey = params.get('key') || '';
    if (!/^sub_[A-Za-z0-9]{1,40}$/.test(nextSub) || !/^rzp_(test|live)_[A-Za-z0-9]{1,40}$/.test(nextKey)) {
      show('This payment link isn’t complete', 'Go back to Arcafold and choose your plan again.', false);
      return true;
    }
    if (started) return true;
    sub = nextSub;
    key = nextKey;
    startWhenReady();
    return true;
  }
  if (!readFragment()) {
    show('Getting your payment ready…', 'This takes a few seconds.', false);
    window.addEventListener('hashchange', readFragment);
    setTimeout(function () {
      if (!sub) show('This payment link isn’t complete', 'Go back to Arcafold and choose your plan again.', false);
    }, 60000);
  }
  again.addEventListener('click', open);
  // Razorpay's script loads while Arcafold sets the payment up.
  var script = document.createElement('script');
  script.src = '${CHECKOUT_SCRIPT}';
  script.onload = function () {
    loaded = true;
    startWhenReady();
  };
  script.onerror = function () {
    show('Razorpay can’t be reached', 'Check your connection, then reload this page.', false);
  };
  document.head.appendChild(script);
})();
`;
