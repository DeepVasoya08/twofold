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
  function fakeTab() {
    const element = () => ({ textContent: '', style: {} as Record<string, string> });
    const children: { textContent: string }[] = [];
    const tab = {
      opener: {} as unknown,
      location: { href: 'about:blank' },
      document: {
        title: '',
        documentElement: { style: {} as Record<string, string> },
        body: {
          style: {} as Record<string, string>,
          replaceChildren: (...nodes: { textContent: string }[]) => children.push(...nodes),
        },
        createElement: element,
      },
    };
    return { tab, children };
  }

  it('cuts the tab off and shows a waiting message, without leaving the blank page', () => {
    const { tab, children } = fakeTab();
    const open = vi.fn(() => tab);
    vi.stubGlobal('window', { open });
    expect(openPayTab()).toBe(tab);
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.opener).toBeNull();
    // Leaving now would cut this tab off from it (COOP), so the fragment could never follow.
    expect(tab.location.href).toBe('about:blank');
    expect(children.map((node) => node.textContent)).toEqual([
      'Getting your payment ready…',
      'This takes a few seconds.',
    ]);
    vi.unstubAllGlobals();
  });

  it('still returns the tab when its page can’t be written', () => {
    const tab = {
      opener: {} as unknown,
      get document(): never {
        throw new Error('blocked');
      },
    };
    vi.stubGlobal('window', { open: () => tab });
    expect(openPayTab()).toBe(tab);
    expect(tab.opener).toBeNull();
    vi.unstubAllGlobals();
  });

  it('is null when the browser blocks the tab', () => {
    vi.stubGlobal('window', { open: () => null });
    expect(openPayTab()).toBeNull();
    vi.unstubAllGlobals();
  });
});
