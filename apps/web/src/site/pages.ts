import { paths } from '../app/routes';
import type { Route } from '../app/routes';
import { featurePages } from './features';
import type { FeatureSlug } from './features';

/** A page anyone can read without an account, which search engines may index. */
export type PublicRoute = Extract<
  Route['name'],
  'welcome' | 'privacy' | 'terms' | 'help' | 'feature'
>;

/** The public pages there is only one of, which can be looked up by route. */
type SinglePublicRoute = Exclude<PublicRoute, 'feature'>;

export interface PublicPage {
  route: PublicRoute;
  /** Which feature page, for route `feature` (`site/features.ts`). */
  feature?: FeatureSlug;
  path: string;
  /** The tab and search result title. */
  title: string;
  /** The search result snippet and link preview text: about 150 characters. */
  description: string;
  /** The file the page is prerendered to, served at `path` (see scripts/prerender.mjs). */
  file: string;
}

export const publicPages: readonly PublicPage[] = [
  {
    route: 'welcome',
    path: paths.welcome,
    title: 'Private photo backup, end-to-end encrypted · Arcafold',
    description:
      'Back up your photos in original quality with end-to-end encryption. No ads, no scanning. A second password opens a separate private space.',
    file: 'index.html',
  },
  {
    route: 'privacy',
    path: paths.privacy,
    title: 'Privacy Policy · Arcafold',
    description:
      'What Arcafold can and can’t see, what we store to run your account, and how to delete it. Your photos are encrypted on your device before upload.',
    file: 'privacy.html',
  },
  {
    route: 'terms',
    path: paths.terms,
    title: 'Terms of Use · Arcafold',
    description:
      'The terms for using Arcafold, including how your encryption keys, recovery key and storage work, and what you agree not to use it for.',
    file: 'terms.html',
  },
  {
    route: 'help',
    path: paths.help,
    title: 'Help with storage, plans, passwords and sharing · Arcafold',
    description:
      'Answers about Arcafold: getting more storage, plans and payments, invoices, privacy, passwords, recovery keys and sharing.',
    file: 'help.html',
  },
  ...featurePages.map((page): PublicPage => ({
    route: 'feature',
    feature: page.slug,
    path: page.path,
    title: page.title,
    description: page.description,
    file: `${page.slug}.html`,
  })),
];

export function publicPage(route: SinglePublicRoute): PublicPage {
  const page = publicPages.find((candidate) => candidate.route === route);
  if (!page) throw new Error(`No public page for ${route}`);
  return page;
}

/** Pages anyone can read, shown while the account is still loading, as they were prerendered. */
export function isPublicRoute(route: Route['name']): route is PublicRoute {
  return (
    route === 'welcome' ||
    route === 'privacy' ||
    route === 'terms' ||
    route === 'help' ||
    route === 'feature'
  );
}
