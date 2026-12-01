import { describe, expect, it, vi } from 'vitest';

import { PAY_ORIGIN, openPayTab, payUrl } from './checkout';

describe('payUrl', () => {
  it('sends the subscription to the payment page only in the fragment', () => {
    const url = new URL(payUrl('sub_Abc123', 'rzp_test_Key1'));
    expect(url.origin).toBe(PAY_ORIGIN);
    expect(url.pathname).toBe('/checkout');
    expect(url.search).toBe('');
    expect(new URLSearchParams(url.hash.slice(1)).get('sub')).toBe('sub_Abc123');
    expect(new URLSearchParams(url.hash.slice(1)).get('key')).toBe('rzp_test_Key1');
  });

  it('is never this app’s own origin', () => {
    expect(PAY_ORIGIN).not.toBe('https://arcafold.com');
  });
});

describe('openPayTab', () => {
  it('cuts the tab off from Arcafold, then sends it to the payment page at once', () => {
    const steps: string[] = [];
    const tab = {
      set opener(value: null) {
        steps.push(`opener=${String(value)}`);
      },
      location: {
        set href(value: string) {
          steps.push(`href=${value}`);
        },
      },
    };
    const open = vi.fn(() => tab);
    vi.stubGlobal('window', { open });
    expect(openPayTab()).toBe(tab);
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(steps).toEqual(['opener=null', `href=${PAY_ORIGIN}/checkout`]);
    vi.unstubAllGlobals();
  });

  it('is null when the browser blocks the tab', () => {
    vi.stubGlobal('window', { open: () => null });
    expect(openPayTab()).toBeNull();
    vi.unstubAllGlobals();
  });
});
