/**
 * The shapes of the web app's addresses, so the Worker can tell an app screen from an address
 * that names nothing. It only looks at the shape: whether a name in an address still stands
 * for something is known only inside the app, which forgets every name when it locks.
 *
 * Keep in step with `apps/web/src/app/routes.ts`; its tests check every route against this.
 */

/** Addresses without a name in them. */
const STATIC_APP_PATHS: ReadonlySet<string> = new Set([
  '/',
  '/privacy',
  '/terms',
  '/help',
  '/help/ticket',
  '/signup',
  '/signup/recovery-key',
  '/signup/plan',
  '/login',
  '/unlock',
  '/recover',
  '/photos',
  '/albums',
  '/favorites',
  '/files',
  '/recently-deleted',
  '/search',
  '/people',
  '/settings',
  '/settings/plans',
  '/payments',
  '/settings/import',
  '/settings/share',
  '/join',
  '/lab/speed',
  // Pages about one thing people search for (apps/web/src/site/features.ts).
  '/hidden-photo-vault',
  '/move-from-google-photos',
  '/move-from-icloud',
  '/store-id-documents',
  '/share-photos-privately',
  '/arcafold-vs-google-photos',
  '/arcafold-vs-ente',
  '/arcafold-vs-proton-drive',
  '/security',
]);

/** A random name in an address (see `addresses.ts` in the web app): 22 base64url characters. */
const NAME = '[A-Za-z0-9_-]{22}';

/** Addresses that end in a name, or in an invite link's token (128 bits, base64url). */
const NAMED_APP_PATHS: readonly RegExp[] = [
  new RegExp(`^/albums/smart/${NAME}$`),
  new RegExp(`^/albums/${NAME}$`),
  new RegExp(`^/people/${NAME}$`),
  new RegExp(`^/files/folder/${NAME}$`),
  new RegExp(`^/files/${NAME}$`),
  new RegExp(`^/photos/${NAME}$`),
  new RegExp(`^/settings/share/${NAME}$`),
  /^\/join\/[A-Za-z0-9_-]{21}[AQgw]$/,
];

/** True when `pathname` has the shape of one of the app's screens (trailing slashes allowed). */
export function isAppPath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return STATIC_APP_PATHS.has(path) || NAMED_APP_PATHS.some((pattern) => pattern.test(path));
}
