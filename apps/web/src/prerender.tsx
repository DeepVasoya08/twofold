import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { MemoryRouter } from './app/router';
import { Help } from './screens/Help';
import { Privacy } from './screens/Privacy';
import { Terms } from './screens/Terms';
import { Welcome } from './screens/Welcome';
import { legalDetails } from './legal/details';
import { SECURITY_TXT_PATH, headTags, robotsTxt, securityTxt, sitemapXml } from './site/head';
import { publicPages } from './site/pages';
import type { PublicRoute } from './site/pages';

export { defaultSiteUrl } from './site/head';

/**
 * Build-time entry (see scripts/prerender.mjs): the public pages as static HTML, so search
 * engines and link previews see real content and tags without running the app.
 */

const screens: Record<PublicRoute, () => ReactNode> = {
  welcome: () => <Welcome />,
  privacy: () => <Privacy />,
  terms: () => <Terms />,
  help: () => <Help />,
};

export interface PrerenderedFile {
  file: string;
  /** Tags for <head>, replacing the shell's <title>. Absent for files that aren't pages. */
  head?: string;
  /** The page's markup inside #root, or the whole file when there's no head. */
  content: string;
}

/** `builtOn` (YYYY-MM-DD) dates security.txt, which runs out a year after each deploy. */
export function prerender(siteUrl: string, builtOn: string): PrerenderedFile[] {
  return [
    ...publicPages.map((page) => ({
      file: page.file,
      head: headTags(page, siteUrl),
      content: renderToStaticMarkup(
        <MemoryRouter initialPath={page.path}>{screens[page.route]()}</MemoryRouter>,
      ),
    })),
    { file: 'sitemap.xml', content: sitemapXml(publicPages, siteUrl) },
    { file: 'robots.txt', content: robotsTxt(siteUrl) },
    // Security reports go to the same address as other notices, once there is one.
    ...(legalDetails.contactEmail === null
      ? []
      : [
          {
            file: SECURITY_TXT_PATH.slice(1),
            content: securityTxt(siteUrl, legalDetails.contactEmail, builtOn),
          },
        ]),
  ];
}
