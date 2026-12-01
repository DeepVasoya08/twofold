import { describe, expect, it } from 'vitest';

import { PAY_ORIGIN, payUrl } from './checkout';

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
