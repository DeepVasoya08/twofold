import { describe, expect, it } from 'vitest';

import { isAppPath } from '@arcafold/core/app-paths';

import { matchRoute, paths } from '../app/routes';
import { legalDetails } from '../legal/details';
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
    // Only Arcafold's side of a comparison: the other service's facts are theirs to state.
    ...(page.comparison?.rows.map((row) => row.arcafold) ?? []),
  ].join('\n');
}

describe('feature pages', () => {
  it('each has a route, an address and a place in the sitemap', () => {
    for (const slug of FEATURE_SLUGS) {
      expect(paths.feature(slug)).toBe(`/${slug}`);
      expect(matchRoute(`/${slug}`)).toEqual({ name: 'feature', slug });
      // The Worker answers paths it doesn't know with a 404.
      expect(isAppPath(`/${slug}`)).toBe(true);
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
    expect(allText('security')).toContain('no recovery key');
    expect(allText('security')).toContain('There hasn’t been an independent audit yet');
  });

  it('only points at other feature pages, never itself', () => {
    for (const page of featurePages) {
      expect(page.related).not.toContain(page.slug);
      for (const other of page.related) expect(FEATURE_SLUGS).toContain(other);
    }
  });

  it('sends security reports where security.txt does', () => {
    const report = featurePage('security').sections.find(
      (section) => section.heading === 'Found a problem?',
    );
    expect(report?.link?.href).toBe(`mailto:${legalDetails.contactEmail ?? ''}`);
  });

  it('backs every comparison with sources and a check date', () => {
    const comparisons = featurePages.filter((page) => page.comparison !== undefined);
    expect(comparisons.map((page) => page.slug)).toEqual([
      'arcafold-vs-google-photos',
      'arcafold-vs-ente',
      'arcafold-vs-proton-drive',
    ]);
    for (const { comparison } of comparisons) {
      if (!comparison) continue;
      expect(comparison.checkedOn).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
      expect(comparison.sources.length).toBeGreaterThan(0);
      for (const source of comparison.sources) expect(source.href).toMatch(/^https:\/\//);
      // Arcafold's weak spots are in the table, not left out.
      expect(comparison.rows.map((row) => row.label)).toEqual(
        expect.arrayContaining(['Videos', 'Storage before paying']),
      );
    }
  });
});
