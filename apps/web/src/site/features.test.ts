import { describe, expect, it } from 'vitest';

import { matchRoute, paths } from '../app/routes';
import { FEATURE_SLUGS, featurePage, featurePages } from './features';
import { publicPages } from './pages';

/** Words the site never uses as claims: plans have storage limits and cost money. */
const OVERCLAIMS = /\b(free|unlimited|limitless|no limits?|without limits?)\b/i;

function allText(slug: (typeof FEATURE_SLUGS)[number]): string {
  const page = featurePage(slug);
  return [
    page.title,
    page.description,
    page.heading,
    page.lede,
    ...page.sections.flatMap((section) => [
      section.heading,
      ...section.paragraphs,
      ...(section.bullets ?? []),
    ]),
    ...page.goodToKnow,
  ].join('\n');
}

describe('feature pages', () => {
  it('each has a route, an address and a place in the sitemap', () => {
    for (const slug of FEATURE_SLUGS) {
      expect(paths.feature(slug)).toBe(`/${slug}`);
      expect(matchRoute(`/${slug}`)).toEqual({ name: 'feature', slug });
      expect(publicPages.some((page) => page.feature === slug && page.path === `/${slug}`)).toBe(
        true,
      );
    }
  });

  it('has titles and descriptions that fit in a search result', () => {
    for (const page of featurePages) {
      expect(page.title.endsWith(' · Arcafold')).toBe(true);
      expect(page.title.length).toBeLessThanOrEqual(60);
      expect(page.description.length).toBeLessThanOrEqual(160);
    }
  });

  it('never claims free, unlimited or no limits', () => {
    for (const slug of FEATURE_SLUGS) expect(allText(slug)).not.toMatch(OVERCLAIMS);
  });

  it('says what each one can’t do', () => {
    for (const page of featurePages) expect(page.goodToKnow.length).toBeGreaterThan(0);
    expect(allText('hidden-photo-vault')).toContain('no recovery key');
    expect(allText('move-from-google-photos')).toContain('can’t store videos yet');
    expect(allText('move-from-icloud')).toContain('can’t store videos yet');
    expect(allText('store-id-documents')).toContain('doesn’t replace DigiLocker');
  });

  it('only points at other feature pages, never itself', () => {
    for (const page of featurePages) {
      expect(page.related).not.toContain(page.slug);
      for (const other of page.related) expect(FEATURE_SLUGS).toContain(other);
    }
  });
});
