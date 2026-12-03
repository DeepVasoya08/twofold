import { describe, expect, it } from 'vitest';

import { isAppPath } from './app-paths';

const NAME = 'AbCdEfGhIjKlMnOpQrStUv';

describe('isAppPath', () => {
  it.each([
    '/',
    '/photos',
    '/photos/',
    '/help/ticket',
    `/albums/${NAME}`,
    `/albums/smart/${NAME}`,
    `/files/folder/${NAME}`,
    `/settings/share/${NAME}`,
    '/join/AAAAAAAAAAAAAAAAAAAAAA',
  ])('accepts the app address %s', (path) => {
    expect(isAppPath(path)).toBe(true);
  });

  it.each([
    '/blog',
    '/pricing',
    '/security',
    '/photos/kyoto',
    `/photos/${NAME}/extra`,
    '/join/short',
    '/join/AAAAAAAAAAAAAAAAAAAAAB',
    '//',
    '/Photos',
  ])('refuses %s, which no screen has', (path) => {
    expect(isAppPath(path)).toBe(false);
  });
});
