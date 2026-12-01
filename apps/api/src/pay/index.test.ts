import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

import { APP_ORIGIN, PAY_CSP, handlePay } from './index';
import { CHECKOUT_SCRIPT, PAGE_HTML, PAGE_SCRIPT } from './page';

const at = (path: string, method = 'GET') =>
  handlePay(new Request(`https://pay.arcafold.com${path}`, { method }));

describe('the pay Worker', () => {
  it('serves the payment page with a policy that allows only Razorpay', async () => {
    const res = at('/checkout');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('content-security-policy')).toBe(PAY_CSP);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    expect(await res.text()).toBe(PAGE_HTML);
    for (const source of PAY_CSP.split('; ').flatMap((part) => part.split(' ').slice(1))) {
      expect(source).not.toContain('arcafold.com');
      expect(source).not.toBe('*');
    }
    expect(PAY_CSP).toContain("frame-ancestors 'none'");
  });

  it('serves its script and styles, and the script loads only Razorpay Checkout', async () => {
    expect(at('/checkout.js').headers.get('content-type')).toContain('javascript');
    expect(at('/checkout.css').headers.get('content-type')).toContain('text/css');
    expect(await at('/checkout.js').text()).toBe(PAGE_SCRIPT);
    expect(PAGE_SCRIPT).toContain(CHECKOUT_SCRIPT);
    expect(CHECKOUT_SCRIPT.startsWith('https://checkout.razorpay.com/')).toBe(true);
    // No call back to Arcafold: the app asks its own server whether the payment went through.
    expect(PAGE_SCRIPT).not.toMatch(/fetch|XMLHttpRequest|arcafold\.com|localStorage|cookie/);
  });

  it('clears the fragment and checks both ids before using them', () => {
    expect(PAGE_SCRIPT).toContain("history.replaceState(null, '', location.pathname)");
    expect(PAGE_SCRIPT).toContain('^sub_[A-Za-z0-9]{1,40}$');
    expect(PAGE_SCRIPT).toContain('^rzp_(test|live)_[A-Za-z0-9]{1,40}$');
  });

  it('sends every other address, and every other method, to Arcafold', () => {
    for (const res of [at('/'), at('/api/account'), at('/settings'), at('/checkout', 'POST')]) {
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(`${APP_ORIGIN}/`);
    }
  });

  it('moves plain http to https', () => {
    const res = handlePay(new Request('http://pay.arcafold.com/checkout'));
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://pay.arcafold.com/checkout');
  });
});

describe('the payment page script', () => {
  /** Runs PAGE_SCRIPT against a tiny stand-in for the browser. */
  function run(hash: string) {
    const elements = {
      title: { textContent: '' },
      message: { textContent: '' },
      again: { hidden: true, addEventListener: () => undefined },
    };
    const listeners: Record<string, () => void> = {};
    const appended: { src?: string; onload?: () => void }[] = [];
    const opened: Record<string, unknown>[] = [];
    const location = { hash, pathname: '/checkout' };
    class Razorpay {
      constructor(options: Record<string, unknown>) {
        opened.push(options);
      }
      open() {
        return undefined;
      }
    }
    const win = {
      Razorpay,
      addEventListener: (type: string, fn: () => void) => {
        listeners[type] = fn;
      },
      close: () => undefined,
    };
    const doc = {
      getElementById: (id: keyof typeof elements) => elements[id],
      createElement: () => ({}),
      head: { appendChild: (el: { src?: string; onload?: () => void }) => appended.push(el) },
    };
    const history = {
      replaceState: () => {
        location.hash = '';
      },
    };
    const timers: (() => void)[] = [];
    runInNewContext(PAGE_SCRIPT, {
      window: win,
      document: doc,
      location,
      history,
      URLSearchParams,
      setTimeout: (fn: () => void) => timers.push(fn),
    });
    return { elements, listeners, appended, opened, location, timers };
  }

  it('says it is getting ready until Arcafold adds the payment to the fragment', () => {
    const page = run('');
    expect(page.elements.title.textContent).toBe('Getting your payment ready…');
    expect(page.appended[0]?.src).toBe(CHECKOUT_SCRIPT);
    page.appended[0]?.onload?.();
    expect(page.opened).toEqual([]);

    page.location.hash = '#sub=sub_Abc123&key=rzp_test_Key1';
    page.listeners.hashchange?.();
    expect(page.location.hash).toBe('');
    expect(page.opened[0]).toMatchObject({ key: 'rzp_test_Key1', subscription_id: 'sub_Abc123' });
  });

  it('opens Razorpay once its script loads when the details came with the page', () => {
    const page = run('#sub=sub_Abc123&key=rzp_test_Key1');
    expect(page.opened).toEqual([]);
    page.appended[0]?.onload?.();
    expect(page.opened).toHaveLength(1);
  });

  it('refuses details that aren’t a subscription and a key, and gives up after a minute', () => {
    const bad = run('#sub=evil&key=rzp_test_Key1');
    bad.appended[0]?.onload?.();
    expect(bad.opened).toEqual([]);
    expect(bad.elements.title.textContent).toBe('This payment link isn’t complete');

    const late = run('');
    late.timers.forEach((fn) => {
      fn();
    });
    expect(late.elements.title.textContent).toBe('This payment link isn’t complete');
  });
});
