import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SealDemo } from './SealDemo';
import { SeeCompare, percentAt } from './SeeCompare';

describe('SealDemo', () => {
  it('tells the story in words, with the moving picture hidden from screen readers', () => {
    const html = renderToStaticMarkup(<SealDemo />);
    expect(html).toContain('Locked on your phone');
    expect(html).toContain('We only hold noise');
    expect(html).toContain('Opened only by you');
    expect(html).toContain('class="seal__stage" aria-hidden="true"');
  });

  it('shows the server only random names and sizes, and needs no inline style', () => {
    const html = renderToStaticMarkup(<SealDemo />);
    expect(html).toMatch(/[0-9a-f]{4}…[0-9a-f]{4}<small>\d\.\d MB<\/small>/);
    expect(html).not.toContain('style=');
  });
});

describe('SeeCompare', () => {
  it('renders a labelled slider and picture without inline styles, so the CSP allows it prerendered', () => {
    const html = renderToStaticMarkup(<SeeCompare />);
    expect(html).toContain('Slide to compare');
    expect(html).toContain('type="range"');
    expect(html).toContain('role="img"');
    expect(html).not.toContain('style=');
  });

  it('turns a pointer position into a whole, clamped percentage', () => {
    expect(percentAt(150, 100, 200)).toBe(25);
    expect(percentAt(50, 100, 200)).toBe(0);
    expect(percentAt(400, 100, 200)).toBe(100);
    expect(percentAt(133.3, 100, 100)).toBe(33);
    expect(percentAt(10, 0, 0)).toBe(50);
  });
});
