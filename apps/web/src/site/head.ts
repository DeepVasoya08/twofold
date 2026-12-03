import { PAID_PLAN_IDS, PLAN_PRICES_INR } from '@arcafold/types';

import { PLAN_NAMES } from '../lib/billing';
import { faq } from './faq';
import type { PublicPage } from './pages';

/** Where the site is served when SITE_URL isn't set at build time. */
export const defaultSiteUrl = 'https://arcafold.deepvasoya08.workers.dev';

/** The square app icon in public/, which search engines may show beside results. */
export const logoImage = '/icon-512.png';

/** The support address the site already shows in its footer. */
const SUPPORT_EMAIL = 'support@arcafold.com';

/** The social preview card in public/, rendered by scripts/render-images.mjs. */
export const ogImage = { path: '/og-image.png', width: 1200, height: 630 };

/** `https://example.com/` or `https://example.com` → `https://example.com`. */
export function normalizeSiteUrl(siteUrl: string): string {
  const url = new URL(siteUrl);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`SITE_URL must be an http(s) URL, got ${siteUrl}`);
  }
  return url.origin;
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/** JSON that can't close the script element it sits in. */
function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

function structuredData(page: PublicPage, origin: string): unknown[] {
  const url = origin + page.path;
  if (page.route !== 'welcome') {
    return [{ '@context': 'https://schema.org', '@type': 'WebPage', name: page.title, url }];
  }
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Arcafold',
      url,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'Arcafold',
      url,
      logo: origin + logoImage,
      email: SUPPORT_EMAIL,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Arcafold',
      url,
      description: page.description,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Any (runs in a web browser)',
      image: origin + ogImage.path,
      // The same prices the landing page shows, from the shared price list.
      offers: [
        { '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'INR' },
        ...PAID_PLAN_IDS.map((plan) => ({
          '@type': 'Offer',
          name: `${PLAN_NAMES[plan]}, monthly`,
          price: (PLAN_PRICES_INR[plan].monthly / 100).toFixed(2),
          priceCurrency: 'INR',
        })),
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faq.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    },
  ];
}

/** The <head> tags that describe a public page to search engines and link previews. */
export function headTags(page: PublicPage, siteUrl: string): string {
  const origin = normalizeSiteUrl(siteUrl);
  const url = origin + page.path;
  const image = origin + ogImage.path;
  const meta = (attribute: 'name' | 'property', key: string, content: string) =>
    `<meta ${attribute}="${key}" content="${escapeAttribute(content)}" />`;
  return [
    `<title>${escapeAttribute(page.title)}</title>`,
    meta('name', 'description', page.description),
    `<link rel="canonical" href="${escapeAttribute(url)}" />`,
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', 'Arcafold'),
    meta('property', 'og:title', page.title),
    meta('property', 'og:description', page.description),
    meta('property', 'og:url', url),
    meta('property', 'og:image', image),
    meta('property', 'og:image:width', String(ogImage.width)),
    meta('property', 'og:image:height', String(ogImage.height)),
    meta('property', 'og:image:alt', 'Arcafold: your photos, truly private.'),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', page.title),
    meta('name', 'twitter:description', page.description),
    meta('name', 'twitter:image', image),
    ...structuredData(page, origin).map(
      (data) => `<script type="application/ld+json">${jsonForScript(data)}</script>`,
    ),
  ].join('\n    ');
}

/**
 * The public pages for search engines. It gives no <lastmod>: a build date on every page each
 * deploy is wrong for most of them, and Google stops trusting a sitemap's dates once they are.
 */
export function sitemapXml(pages: readonly PublicPage[], siteUrl: string) {
  const origin = normalizeSiteUrl(siteUrl);
  const urls = pages.map(
    (page) => `  <url>\n    <loc>${escapeAttribute(origin + page.path)}</loc>\n  </url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

/** Everything may be crawled except the API; app screens say noindex themselves. */
export function robotsTxt(siteUrl: string): string {
  const origin = normalizeSiteUrl(siteUrl);
  return `User-agent: *\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`;
}

/** Where security.txt is served, as RFC 9116 asks. */
export const SECURITY_TXT_PATH = '/.well-known/security.txt';
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * security.txt (RFC 9116): where to report a security problem. It runs out a little under a
 * year after `builtOn` (a YYYY-MM-DD date), as the RFC advises, so every deploy renews it.
 */
export function securityTxt(siteUrl: string, contactEmail: string, builtOn: string): string {
  const origin = normalizeSiteUrl(siteUrl);
  const built = Date.parse(`${builtOn}T00:00:00Z`);
  if (!Number.isFinite(built)) throw new Error(`Not a date: ${builtOn}`);
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(contactEmail)) {
    throw new Error('security.txt needs a plain email address to point to');
  }
  return [
    `Contact: mailto:${contactEmail}`,
    `Expires: ${new Date(built + 360 * DAY_MS).toISOString()}`,
    'Preferred-Languages: en',
    `Canonical: ${origin}${SECURITY_TXT_PATH}`,
    '',
  ].join('\n');
}
