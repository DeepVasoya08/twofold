import { describe, expect, it } from 'vitest';

import { parseDomainList, renderModule } from './update-disposable-domains';

describe('update-disposable-domains', () => {
  it('keeps plain domains, sorted, lower-case and once each', () => {
    const text = 'zz.com\n# comment\nMailinator.com\n\n  aa.org \nzz.com\nnot a domain\n../x\n';
    expect(parseDomainList(text)).toEqual(['aa.org', 'mailinator.com', 'zz.com']);
  });

  it('writes a module with one domain a line', () => {
    const module = renderModule(['a.com', 'b.org']);
    expect(module).toContain('export const DISPOSABLE_DOMAINS = `\na.com\nb.org\n`;');
    expect(module).toContain('2 domains.');
  });
});
