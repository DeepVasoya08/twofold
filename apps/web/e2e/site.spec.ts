import { expect, test } from '@playwright/test';

test.describe('without JavaScript, as a crawler sees it', () => {
  test.use({ javaScriptEnabled: false });

  test('the landing page is prerendered with its tags', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle('Private photo backup, end-to-end encrypted · Arcafold');
    await expect(page.getByRole('heading', { level: 1, name: /Your photos/ })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'One unlock screen. Two separate spaces.' }),
    ).toBeVisible();
    await expect(page.getByText('Shared with Estrella').first()).toBeVisible();
    await expect(
      page.getByText('Your library looks the same with or without a private space.'),
    ).toBeVisible();
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /encryption/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      /\/og-image\.png$/,
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/$/);
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(4);
  });

  test('the legal pages are prerendered at their own paths', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page).toHaveTitle('Privacy Policy · Arcafold');
    await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
    // It claims no more than the server keeps: shared albums' contents are visible to it, and
    // the storage total covers every space.
    await expect(page.getByText(/for an album or folder you share, we can see/)).toBeVisible();
    await expect(page.getByText(/storage total does count every space/)).toBeVisible();
    await expect(page.getByText(/whether you have a private space/)).toHaveCount(0);

    await expect(
      page.getByText(/Razorpay knows your subscription only by a random reference/),
    ).toBeVisible();

    await page.goto('/terms');
    await expect(page).toHaveTitle('Terms of Use · Arcafold');
    await expect(page.getByRole('heading', { level: 1, name: 'Terms of Use' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Plans and payments' })).toBeVisible();
    await expect(page.getByText(/We don’t refund the unused part of a period/)).toBeVisible();
  });

  test('the legal pages name Arcafold and its support address, not a person', async ({ page }) => {
    for (const path of ['/privacy', '/terms']) {
      await page.goto(path);
      const main = page.getByRole('main');
      await expect(main.getByText('support@arcafold.com').first()).toBeVisible();
      await expect(main).not.toContainText('Vasoya');
      await expect(main).not.toContainText('@gmail.com');
    }
    await expect(
      page.getByText(/agreement between you and Arcafold \(“we”, “us”\)\./),
    ).toBeVisible();
  });

  test('the landing page lists the plans and their prices', async ({ page }) => {
    await page.goto('/');
    const pricing = page.locator('#pricing');
    await expect(
      pricing.getByRole('heading', { level: 2, name: 'Keep every photo. Privately.' }),
    ).toBeVisible();
    const cards = pricing.locator('.price-card');
    await expect(cards).toHaveCount(4);
    const plus = cards.filter({ hasText: 'Plus' });
    // Yearly first, spread over its months, with Plus recommended and in photos too.
    await expect(plus).toContainText('Recommended');
    await expect(plus).toContainText('About 12,000 photos');
    await expect(plus).toContainText('₹109 /month');
    await expect(plus).toContainText('₹1,309 billed yearly');
    await expect(cards.filter({ hasText: 'Max' })).toContainText('Monthly only, for now.');
    // Each plan's button goes to sign-up with that plan picked.
    await expect(plus.getByRole('link', { name: 'Get Plus' })).toHaveAttribute(
      'href',
      '/signup?plan=plus&period=yearly',
    );
    await expect(cards.filter({ hasText: 'Max' }).getByRole('link')).toHaveAttribute(
      'href',
      '/signup?plan=max&period=monthly',
    );
    await expect(cards.filter({ hasText: 'Free' }).getByRole('link')).toHaveAttribute(
      'href',
      '/signup',
    );
  });

  test('each guide page is prerendered with its own title and heading', async ({ page }) => {
    const guides = [
      ['/hidden-photo-vault', 'A hidden photo vault that’s backed up'],
      ['/move-from-google-photos', 'Move from Google Photos'],
      ['/move-from-icloud', 'Move from iCloud and Apple Photos'],
      ['/store-id-documents', 'Keep ID documents encrypted, and easy to find'],
      ['/share-photos-privately', 'Share photos with only the people you choose'],
      ['/arcafold-vs-google-photos', 'Arcafold vs Google Photos'],
      ['/arcafold-vs-ente', 'Arcafold vs Ente Photos'],
      ['/arcafold-vs-proton-drive', 'Arcafold vs Proton Drive for photos'],
      ['/security', 'How Arcafold keeps your photos private'],
    ] as const;
    for (const [path, heading] of guides) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(page.getByRole('heading', { level: 2, name: 'Good to know' })).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        new RegExp(`${path}$`),
      );
      await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    }
  });

  test('app screens get the plain shell, kept out of search results', async ({ page }) => {
    const res = await page.goto('/photos');

    expect(res?.status()).toBe(200);
    expect(res?.headers()['content-security-policy']).toContain("default-src 'self'");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    await expect(page.locator('#root')).toBeEmpty();
  });
});

test('the tab icon, app icons and manifest are served', async ({ page, request }) => {
  await page.goto('/');

  const icons = await page
    .locator('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  expect(icons).toEqual([
    '/favicon.ico',
    '/favicon.svg',
    '/apple-touch-icon.png',
    '/site.webmanifest',
  ]);
  for (const path of [...icons, '/icon-192.png', '/icon-512.png', '/og-image.png']) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
});

test('robots.txt and the sitemap list the public pages', async ({ request }) => {
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Disallow: /api/');
  expect(robots).toMatch(/Sitemap: https?:\/\/.+\/sitemap\.xml/);

  const sitemap = await (await request.get('/sitemap.xml')).text();
  for (const path of [
    '/',
    '/privacy',
    '/terms',
    '/help',
    '/hidden-photo-vault',
    '/move-from-google-photos',
    '/move-from-icloud',
    '/store-id-documents',
    '/share-photos-privately',
    '/arcafold-vs-google-photos',
    '/arcafold-vs-ente',
    '/arcafold-vs-proton-drive',
    '/security',
  ]) {
    expect(sitemap).toMatch(new RegExp(`<loc>https?://[^<]+${path}</loc>`));
  }
});

test('an address no screen has answers 404 and shows the not-found page', async ({
  page,
  request,
}) => {
  for (const path of ['/blog', '/pricing', '/photos/kyoto']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  // App screens still answer 200, so links and reloads keep working.
  for (const path of ['/photos', '/settings/share', '/join']) {
    expect((await request.get(path)).status(), path).toBe(200);
  }

  const response = await page.goto('/blog');
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole('heading', { level: 1, name: 'This page wandered off' }),
  ).toBeVisible();
});

test('the help page says where plans are bought, and Plans asks to sign in first', async ({
  page,
}) => {
  await page.goto('/help');
  await expect(page).toHaveTitle('Help with storage, plans, passwords and sharing · Arcafold');
  await expect(page.getByRole('heading', { level: 1, name: 'How can we help?' })).toBeVisible();
  const more = page.locator('details').filter({ hasText: 'How do I get more storage?' });
  await more.getByText('How do I get more storage?').click();
  await expect(more).toHaveAttribute('open', '');
  await page.getByText('Can I get a plan from the phone app?').click();
  await expect(page.getByText('Plans are chosen on arcafold.com')).toBeVisible();
  // Signed out, Plans goes through log in and comes back.
  await more.getByRole('link', { name: 'See plans' }).click();
  await expect(page).toHaveURL('/login?next=%2Fsettings%2Fplans');
  await page.goto('/');
  await expect(
    page.getByRole('contentinfo').getByRole('link', { name: 'Help and questions' }),
  ).toHaveAttribute('href', '/help');
});

test('security.txt says where to report a problem, and hasn’t run out', async ({ request }) => {
  const res = await request.get('/.well-known/security.txt');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toMatch(/^text\/plain/);
  const text = await res.text();
  expect(text).toMatch(/^Contact: mailto:\S+@\S+$/m);
  expect(text).toMatch(/^Canonical: https?:\/\/.+\/\.well-known\/security\.txt$/m);
  const expires = Date.parse(/^Expires: (.+)$/m.exec(text)?.[1] ?? '');
  expect(expires).toBeGreaterThan(Date.now());
  expect(expires).toBeLessThan(Date.now() + 366 * 24 * 60 * 60 * 1000);
});

test('a missing file is a 404, not the app shell', async ({ request }) => {
  const res = await request.get('/assets/missing.js');

  expect(res.status()).toBe(404);
});

test('the landing page links to the legal pages and sign-up', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy Policy' }).click();
  await expect(page).toHaveURL('/privacy');
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
  await expect(page).toHaveTitle('Privacy Policy · Arcafold');

  await page.getByRole('link', { name: 'Terms of Use' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Terms of Use' })).toBeVisible();

  await page.getByRole('link', { name: 'Arcafold home' }).click();
  await expect(page).toHaveURL('/');
  await page.getByRole('link', { name: 'Get started' }).first().click();
  await expect(page).toHaveURL('/signup');
});

test('the landing page’s plans switch to monthly prices', async ({ page }) => {
  await page.goto('/');
  const pricing = page.locator('#pricing');
  const plus = pricing.locator('.price-card').filter({ hasText: 'Plus' });
  await expect(plus).toContainText('₹109 /month');
  await pricing.getByRole('radio', { name: 'Monthly' }).click();
  await expect(plus).toContainText('₹119 /month');
  await expect(plus).toContainText('Less than ₹4 a day');
  await expect(plus.getByRole('link', { name: 'Get Plus' })).toHaveAttribute(
    'href',
    '/signup?plan=plus&period=monthly',
  );
});

test('the FAQ opens', async ({ page }) => {
  await page.goto('/');

  await page.getByText('What happens if I forget my password?').click();
  await expect(page.getByText(/There’s no password reset/)).toBeVisible();
});

test('the landing page leads to the guides, and a guide leads on to sign-up', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'How the private space works' }).click();
  await expect(page).toHaveURL(/\/hidden-photo-vault$/);
  await expect(page).toHaveTitle('Hidden photo vault with a second password · Arcafold');

  await page
    .getByRole('contentinfo')
    .getByRole('link', { name: 'Move from Google Photos' })
    .click();
  await expect(page).toHaveURL(/\/move-from-google-photos$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Move from Google Photos' }),
  ).toBeVisible();

  await page.getByRole('main').getByRole('link', { name: 'Get started' }).first().click();
  await expect(page).toHaveURL(/\/signup$/);
});

test('the menu’s Apps link leads to the note that the phone apps are coming', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Apps Soon' })
    .click();
  await expect(page).toHaveURL(/#apps$/);
  await expect(
    page.locator('#apps').getByText('Android and iPhone apps are coming soon.'),
  ).toBeInViewport();
});

test('the landing page and footer lead to the security page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'How we keep it secure' }).click();
  await expect(page).toHaveURL(/\/security$/);
  await expect(page).toHaveTitle('Security: how Arcafold encrypts your photos · Arcafold');
  await expect(page.getByRole('link', { name: 'Email us' })).toHaveAttribute(
    'href',
    /^mailto:.+@.+/,
  );

  await page.goto('/hidden-photo-vault');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Security' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'How Arcafold keeps your photos private' }),
  ).toBeVisible();
});

test('a comparison page shows the table and where the other service is better', async ({
  page,
}) => {
  await page.goto('/arcafold-vs-google-photos');
  const table = page.getByRole('table');
  await expect(table.getByRole('columnheader', { name: 'Google Photos' })).toBeVisible();
  await expect(table.getByRole('rowheader', { name: 'Videos' })).toBeVisible();
});

test('the landing page shows encryption at a glance, and the compare slider works on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');

  const steps = page.locator('.seal__steps');
  await expect(steps.getByText('Locked on your phone')).toBeVisible();
  await expect(steps.getByText('We only hold noise')).toBeVisible();
  await expect(steps.getByText('Opened only by you')).toBeVisible();

  const slider = page.getByRole('slider', { name: 'Slide to compare' });
  await slider.scrollIntoViewIfNeeded();
  await expect(slider).toHaveValue('50');
  await slider.fill('10');
  await expect(slider).toHaveValue('10');
  await expect(page.locator('.compare__view')).toHaveAttribute('style', /--pos: ?10%/);

  // Dragging across the picture moves the divider too.
  const view = page.getByRole('img', { name: /scrambled files with random names/ });
  const box = await view.boundingBox();
  if (!box) throw new Error('compare picture not laid out');
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
  await page.mouse.up();
  await expect(slider).toHaveValue('80');

  // Nothing on the page is wider than the phone.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});
