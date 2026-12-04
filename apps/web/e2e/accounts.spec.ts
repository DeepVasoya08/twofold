import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import {
  MAIN_PASSWORD,
  PRIVATE_PASSWORD,
  goTo,
  lock,
  logIn,
  setUpPrivateSpace,
  signOut,
  signUp,
  unlockWith,
  uploadPhotos,
} from './helpers';

const NEW_PASSWORD = 'my-changed-password-3';
const decryptedTiles = (page: Page) => page.locator('.photo-tile img');

/** Resets the main password with recovery words, from the sign-in side. */
async function recover(page: Page, email: string, words: string, password: string) {
  await page.goto('/recover');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Word 1', { exact: true }).fill(words);
  await page.getByLabel('New password').fill(password);
  await page.getByRole('button', { name: 'Reset password' }).click();
}

/**
 * After a reset from /recover: the new words show before anything changes; saving them makes
 * the reset and opens the library. Returns the new words.
 */
async function saveWordsAfterReset(page: Page): Promise<string> {
  await expect(page).toHaveURL('/signup/recovery-key');
  await expect(
    page.getByText(/the ones you just entered stop working once you continue/),
  ).toBeVisible();
  const wordList = page.getByRole('list', { name: 'Recovery key' }).getByRole('listitem');
  await expect(wordList).toHaveCount(12);
  const words = (await wordList.allTextContents()).join(' ');
  await page.getByLabel("I've saved my recovery key somewhere safe").check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Password reset. Welcome back.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Photos' })).toBeVisible();
  return words;
}

/** Ticks the box on the new recovery words screen and continues; returns the words. */
async function saveNewWords(page: Page): Promise<string> {
  await expect(page).toHaveURL('/signup/recovery-key');
  const wordList = page.getByRole('list', { name: 'Recovery key' }).getByRole('listitem');
  await expect(wordList).toHaveCount(12);
  const words = (await wordList.allTextContents()).join(' ');
  await page.getByLabel("I've saved my recovery key somewhere safe").check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL('/settings');
  return words;
}

/** Changes the main password from Settings, in either space; returns the new words. */
async function changeMainPassword(page: Page, current: string, next: string): Promise<string> {
  await goTo(page, 'Settings');
  await page.getByRole('button', { name: 'Change' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Change main password' });
  await dialog.getByLabel(/^Current/).fill(current);
  await dialog.getByLabel('New password').fill(next);
  await dialog.getByRole('button', { name: 'Next' }).click();
  const words = await saveNewWords(page);
  await expect(page.getByText('Password changed', { exact: true })).toBeVisible();
  return words;
}

/** A private password box asks 1Password, LastPass, Bitwarden and Dashlane to leave it alone. */
async function expectKeptFromPasswordManagers(field: Locator): Promise<void> {
  await expect(field).toHaveAttribute('autocomplete', 'off');
  await expect(field).toHaveAttribute('data-1p-ignore', 'true');
  await expect(field).toHaveAttribute('data-lpignore', 'true');
  await expect(field).toHaveAttribute('data-bwignore', 'true');
  await expect(field).toHaveAttribute('data-form-type', 'other');
}

/** Fills the sign-up form and presses Continue. */
async function trySignUp(page: Page, email: string) {
  await page.goto('/signup');
  await page.getByLabel('Your name').fill('Sam');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(MAIN_PASSWORD);
  await page.getByLabel('Confirm password').fill(MAIN_PASSWORD);
  await page.getByRole('button', { name: 'Continue' }).click();
}

test('sign-up refuses throwaway inboxes and +tag copies of an account', async ({ page }) => {
  await trySignUp(page, `qa-${String(Date.now())}@mailinator.com`);
  await expect(page.getByText('Temporary email addresses can’t be used.')).toBeVisible();
  await expect(page).toHaveURL('/signup');

  const { email } = await signUp(page);
  await signOut(page);
  await trySignUp(page, email.replace('@', '+1@'));
  // Locally the server sends no email, so the taken inbox is said when the account would be
  // made. With email on, the owner's inbox gets a note instead and no code ever arrives.
  await expect(page).toHaveURL('/signup/recovery-key');
  await page.getByLabel("I've saved my recovery key somewhere safe").check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('An account with this email already exists.')).toBeVisible();
});

test('reloading locks Arcafold; the password opens it again', async ({ page }) => {
  await signUp(page);
  await page.reload();
  await expect(page).toHaveURL('/unlock');
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome back, Sam' })).toBeVisible();

  await unlockWith(page, 'not my password at all');
  await expect(page.getByText('That password isn’t right.')).toBeVisible();
  await unlockWith(page, MAIN_PASSWORD);
  await expect(page.getByRole('heading', { level: 1, name: 'Photos' })).toBeVisible();
});

test('one password box opens the library or the private space', async ({ page }) => {
  const { email } = await signUp(page);
  await expect(page.getByText('Private', { exact: true })).toHaveCount(0);

  // Set up a private space from the main library.
  await goTo(page, 'Settings');
  await page.getByRole('button', { name: 'Set up' }).click();
  const setup = page.getByRole('dialog', { name: 'Set up a private space' });
  // Password managers are asked to leave the private password alone, and the dialog says
  // never to let one save it.
  await expect(setup.getByText(/Never let a browser or password manager save it/)).toBeVisible();
  for (const field of [
    setup.getByLabel('Private password', { exact: true }),
    setup.getByLabel('Confirm private password'),
  ]) {
    await expectKeptFromPasswordManagers(field);
  }
  await setup.getByLabel('Private password', { exact: true }).fill(MAIN_PASSWORD);
  await setup.getByLabel('Confirm private password').fill(MAIN_PASSWORD);
  await setup.getByRole('button', { name: 'Create private space' }).click();
  await expect(setup.getByText(/don’t already use/)).toBeVisible();
  await setup.getByLabel('Private password', { exact: true }).fill(PRIVATE_PASSWORD);
  await setup.getByLabel('Confirm private password').fill(PRIVATE_PASSWORD);
  await setup.getByRole('button', { name: 'Create private space' }).click();
  await expect(page.getByText('Private space ready')).toBeVisible();
  // The main library still offers "Set up", as it always does.
  await expect(page.getByRole('button', { name: 'Set up' })).toBeVisible();

  // Just created here, so its keys are in memory: photos move in without asking.
  await goTo(page, 'Photos');
  await uploadPhotos(page, 1);
  await page.locator('.photo-tile').first().click();
  await page.getByRole('button', { name: 'Move to private space' }).click();
  await expect(page.getByText('Moved to your private space')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // After locking, the main library can't reach it, so the first move asks once. A wrong
  // password gets the same answer as no space.
  await lock(page);
  await unlockWith(page, MAIN_PASSWORD);
  await uploadPhotos(page, 2);
  await page.locator('.photo-tile').first().click();
  await page.getByRole('button', { name: 'Move to private space' }).click();
  const move = page.getByRole('dialog', { name: 'Move to private space' });
  await expectKeptFromPasswordManagers(move.getByLabel('Private password'));
  await move.getByLabel('Private password').fill(MAIN_PASSWORD);
  await move.getByRole('button', { name: 'Move' }).click();
  await expect(move.getByText(/doesn't open a private space/)).toBeVisible();
  await move.getByLabel('Private password').fill(PRIVATE_PASSWORD);
  await move.getByRole('button', { name: 'Move' }).click();
  await expect(page.getByText('Moved to your private space')).toBeVisible();
  await expect(page.getByText('1 / 1')).toBeVisible();
  await page.getByRole('button', { name: 'Move to private space' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL('/photos');

  // Lock, then the private password opens the private space.
  await goTo(page, 'Photos');
  await lock(page);
  await unlockWith(page, PRIVATE_PASSWORD);
  await expect(page.getByRole('heading', { level: 1, name: 'Private space' })).toBeVisible();
  await expect(page.getByText('Private', { exact: true }).first()).toBeVisible();

  // And the main password opens the library, with no trace of the private space.
  await lock(page);
  await unlockWith(page, MAIN_PASSWORD);
  await expect(page.getByRole('heading', { level: 1, name: 'Photos' })).toBeVisible();
  await expect(page.getByText('Private', { exact: true })).toHaveCount(0);

  // Logging in on a fresh visit works with the private password too.
  await signOut(page);
  await logIn(page, email, PRIVATE_PASSWORD);
  await expect(page.getByRole('heading', { level: 1, name: 'Private space' })).toBeVisible();
});

test('the recovery key resets the main password and is replaced by new words', async ({ page }) => {
  const { email, words } = await signUp(page);
  await uploadPhotos(page, 1);
  await signOut(page);

  await recover(page, email, words, 'a-brand-new-password-7');
  const newWords = await saveWordsAfterReset(page);
  expect(newWords).not.toBe(words);
  // The library moved to a new id on the way, with everything in it.
  await expect(decryptedTiles(page)).toHaveCount(1);

  await signOut(page);
  await logIn(page, email, MAIN_PASSWORD);
  await expect(page.getByText('That email and password don’t match.')).toBeVisible();
  await logIn(page, email, 'a-brand-new-password-7');
  await expect(page.getByRole('heading', { level: 1, name: 'Photos' })).toBeVisible();

  // The words that were typed in stopped working; the new ones work.
  await signOut(page);
  await recover(page, email, words, 'a-third-password-8');
  await expect(page.getByRole('alert')).toContainText('doesn’t match this account');
  await recover(page, email, newWords, 'a-third-password-8');
  await saveWordsAfterReset(page);
  await expect(decryptedTiles(page)).toHaveCount(1);
});

test('leaving the new words unsaved after /recover changes nothing', async ({ page }) => {
  const { email, words } = await signUp(page);
  await signOut(page);
  await recover(page, email, words, 'a-brand-new-password-7');
  await expect(page).toHaveURL('/signup/recovery-key');
  // Walk away: the old password and words still work.
  await page.goto('/login');
  await logIn(page, email, MAIN_PASSWORD);
  await expect(page.getByRole('heading', { level: 1, name: 'Photos' })).toBeVisible();
  await signOut(page);
  await recover(page, email, words, 'a-brand-new-password-7');
  await saveWordsAfterReset(page);
});

test('a wrong recovery key is refused', async ({ page }) => {
  const { email, words } = await signUp(page);
  await signOut(page);

  const list = words.split(' ');
  const other = [...list.slice(0, 11), list[11] === 'zoo' ? 'abandon' : 'zoo'].join(' ');
  await page.goto('/recover');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Word 1', { exact: true }).fill(other);
  await page.getByLabel('New password').fill('a-brand-new-password-7');
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL('/recover');
});

test('recovery words go in twelve boxes, typed with spaces or pasted anywhere', async ({
  page,
}) => {
  await page.goto('/recover');
  const box = (n: number) => page.getByLabel(`Word ${String(n)}`, { exact: true });
  const words = page.getByRole('group', { name: 'Recovery key' });
  await expect(words.getByRole('textbox')).toHaveCount(12);

  // A space moves on to the next box. No word is ever singled out as wrong.
  await box(1).click();
  await page.keyboard.type('Legal winnr thank ');
  await expect(box(1)).toHaveValue('legal');
  await expect(box(2)).toHaveValue('winnr');
  await expect(box(4)).toBeFocused();
  await expect(page.getByText('3 of 12 words')).toBeVisible();
  await expect(words.locator('[aria-invalid="true"]')).toHaveCount(0);

  // A whole key pasted into any box fills all twelve, from the first.
  const key = 'legal winner thank year wave sausage worth useful legal winner thank yellow';
  await box(5).fill(key);
  await expect(page.getByText('12 of 12 words')).toBeVisible();
  for (const [index, word] of key.split(' ').entries()) {
    await expect(box(index + 1)).toHaveValue(word);
  }

  // Backspace in an empty box goes back to the one before.
  await box(12).fill('');
  await page.keyboard.press('Backspace');
  await expect(box(11)).toBeFocused();
});

test('a new recovery key replaces the old one', async ({ page }) => {
  const { email, words: oldWords } = await signUp(page);
  await goTo(page, 'Settings');
  await page.getByRole('button', { name: 'New key' }).click();
  // The main password first: the library moves to a new id along with the new key.
  const dialog = page.getByRole('dialog', { name: 'Make a new recovery key' });
  await dialog.getByLabel('Main password').fill('not my password at all');
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(dialog.getByLabel('Main password')).toHaveAccessibleDescription(
    'That password isn’t right.',
  );
  await dialog.getByLabel('Main password').fill(MAIN_PASSWORD);
  await dialog.getByRole('button', { name: 'Next' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Save your recovery key' }),
  ).toBeVisible();
  await expect(page.getByText(/replace your old recovery key/)).toBeVisible();
  const wordList = page.getByRole('list', { name: 'Recovery key' }).getByRole('listitem');
  await expect(wordList).toHaveCount(12);
  const words = await wordList.allTextContents();

  // Ticking the box also saves the words to this device, once.
  const downloading = page.waitForEvent('download');
  await page.getByLabel("I've saved my recovery key somewhere safe").check();
  const saved = await downloading;
  expect(saved.suggestedFilename()).toBe('arcafold-recovery-key.txt');
  const text = await readFile(await saved.path(), 'utf8');
  for (const [index, word] of words.entries()) {
    expect(text).toContain(`${String(index + 1)}. ${word}\n`);
  }
  await expect(page.getByText('Also downloaded to this device')).toBeVisible();

  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('New recovery key saved')).toBeVisible();
  await expect(page).toHaveURL('/settings');

  // The main password stays the same; the old words open nothing and the new ones do.
  await lock(page);
  await unlockWith(page, MAIN_PASSWORD);
  await expect(page.getByRole('heading', { level: 1, name: 'Photos' })).toBeVisible();
  await signOut(page);
  await recover(page, email, oldWords, 'a-brand-new-password-7');
  await expect(page.getByRole('alert')).toContainText('doesn’t match this account');
  await recover(page, email, words.join(' '), 'a-brand-new-password-7');
  await saveWordsAfterReset(page);
});

test('changing the main password comes with new recovery words', async ({ page }) => {
  const { email, words: oldWords } = await signUp(page);
  await uploadPhotos(page, 1);
  await goTo(page, 'Settings');
  await page.getByRole('button', { name: 'Change' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Change main password' });
  await dialog.getByLabel('Current password').fill('not my password at all');
  await dialog.getByLabel('New password').fill(NEW_PASSWORD);
  await dialog.getByRole('button', { name: 'Next' }).click();
  // The error sits under the current password, the field to fix.
  await expect(dialog.getByLabel('Current password')).toHaveAccessibleDescription(
    'That password isn’t right.',
  );
  await expect(dialog.getByLabel('New password')).not.toHaveAttribute('aria-invalid');
  await dialog.getByLabel('Current password').fill(MAIN_PASSWORD);
  await dialog.getByRole('button', { name: 'Next' }).click();

  // Nothing has changed until the new words are saved.
  await expect(
    page.getByText(/Your new main password comes with a new recovery key/),
  ).toBeVisible();
  const words = await saveNewWords(page);
  expect(words).not.toBe(oldWords);
  await expect(page.getByText('Password changed')).toBeVisible();
  // The library moved to a new id, and everything in it came along.
  await goTo(page, 'Photos');
  await expect(decryptedTiles(page)).toHaveCount(1);

  await lock(page);
  await unlockWith(page, MAIN_PASSWORD);
  await expect(page.getByText('That password isn’t right.')).toBeVisible();
  await unlockWith(page, NEW_PASSWORD);
  await expect(page.getByRole('heading', { level: 1, name: 'Photos' })).toBeVisible();
  await expect(decryptedTiles(page)).toHaveCount(1);

  // The old words stopped working with the old password; the new ones open the library.
  await signOut(page);
  await recover(page, email, oldWords, 'a-brand-new-password-7');
  await expect(page.getByRole('alert')).toContainText('doesn’t match this account');
  await recover(page, email, words, 'a-brand-new-password-7');
  await saveWordsAfterReset(page);
  await expect(decryptedTiles(page)).toHaveCount(1);
});

test('a tab left open with the old keys locks once the main password changes', async ({
  page,
  context,
}) => {
  await signUp(page);
  await uploadPhotos(page, 1);
  // Another tab in the same browser shares the session, and opens the library too.
  const other = await context.newPage();
  await other.goto('/photos');
  await unlockWith(other, MAIN_PASSWORD);
  await expect(decryptedTiles(other)).toHaveCount(1);

  await changeMainPassword(page, MAIN_PASSWORD, NEW_PASSWORD);

  // Its regular check for changes now goes to the old id, which the server refuses: so it
  // locks, rather than add photos where nobody would find them.
  await other.bringToFront();
  await expect(other).toHaveURL('/unlock', { timeout: 20_000 });
  await expect(
    other.getByText('Your password or recovery key changed. Unlock to keep going.'),
  ).toBeVisible();
  await unlockWith(other, MAIN_PASSWORD);
  await expect(other.getByText('That password isn’t right.')).toBeVisible();
  await unlockWith(other, NEW_PASSWORD);
  await expect(decryptedTiles(other)).toHaveCount(1);
});

test('the main password can change from the private space, which stays open', async ({ page }) => {
  await signUp(page);
  await uploadPhotos(page, 1);
  await setUpPrivateSpace(page);
  await lock(page);
  await unlockWith(page, PRIVATE_PASSWORD);
  await expect(page.getByRole('heading', { level: 1, name: 'Private space' })).toBeVisible();

  await changeMainPassword(page, MAIN_PASSWORD, NEW_PASSWORD);
  await goTo(page, 'Photos');
  await expect(page.getByRole('heading', { level: 1, name: 'Private space' })).toBeVisible();

  await lock(page);
  await unlockWith(page, NEW_PASSWORD);
  await expect(page.getByRole('heading', { level: 1, name: 'Photos' })).toBeVisible();
  await expect(decryptedTiles(page)).toHaveCount(1);
  await lock(page);
  await unlockWith(page, PRIVATE_PASSWORD);
  await expect(page.getByRole('heading', { level: 1, name: 'Private space' })).toBeVisible();
});

test('deleting the account waits 7 days, read-only, and can be recovered', async ({ page }) => {
  await signUp(page);
  await uploadPhotos(page, 1);
  await goTo(page, 'Settings');
  await page.getByRole('button', { name: 'Delete account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await expect(dialog.getByText(/deleted in 7 days/)).toBeVisible();
  await dialog.getByLabel('Your password').fill('not my password at all');
  await dialog.getByRole('button', { name: 'Delete in 7 days' }).click();
  await expect(dialog.getByText('That password isn’t right.')).toBeVisible();
  await dialog.getByLabel('Your password').fill(MAIN_PASSWORD);
  await dialog.getByRole('button', { name: 'Delete in 7 days' }).click();
  await expect(dialog).toBeHidden();

  // Still signed in and able to look, with a quiet note and the way back.
  const banner = page.getByRole('status').filter({ hasText: 'Your account will be deleted on' });
  await expect(banner).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Account deletion' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete account' })).toBeHidden();
  await goTo(page, 'Photos');
  await expect(decryptedTiles(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Upload', exact: true })).toBeDisabled();

  await banner.getByRole('button', { name: 'Recover account' }).click();
  await expect(banner).toBeHidden();
  await expect(page.getByRole('button', { name: 'Upload', exact: true })).toBeEnabled();
});

test('the password is hashed in a Web Worker, so the page keeps responding', async ({ page }) => {
  await signUp(page);
  await lock(page);

  // A slower CPU, like a mid-range phone, where hashing takes about a second.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  // Record the longest gap between animation frames while the password is hashed.
  await page.evaluate(() => {
    const record = window as unknown as { longestFrameGap: number };
    record.longestFrameGap = 0;
    let last = performance.now();
    const tick = (now: number) => {
      record.longestFrameGap = Math.max(record.longestFrameGap, now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const worker = page.waitForEvent('worker');
  await unlockWith(page, MAIN_PASSWORD);
  const hashWorker = await worker;
  expect(hashWorker.url()).toContain('password-worker');
  // The worker is shut down as soon as it answers.
  await new Promise<void>((resolve) => {
    hashWorker.once('close', () => {
      resolve();
    });
  });
  const longestGap = await page.evaluate(
    () => (window as unknown as { longestFrameGap: number }).longestFrameGap,
  );
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  await expect(page.getByRole('heading', { level: 1, name: 'Photos' })).toBeVisible();
  // On the main thread this would freeze the page for about a second.
  expect(longestGap).toBeLessThan(400);
});

test('signing out while unlocking does not open the library', async ({ page }) => {
  await signUp(page);
  await lock(page);

  // Hold the worker's script back so the unlock is still working when the person signs out.
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/assets/password-worker-*.js', async (route) => {
    await held;
    await route.continue();
  });

  const worker = page.waitForEvent('worker');
  await unlockWith(page, MAIN_PASSWORD);
  await page.getByRole('button', { name: 'Use another account' }).click();
  await expect(page).toHaveURL('/login');

  release?.();
  const hashWorker = await worker;
  await new Promise<void>((resolve) => {
    hashWorker.once('close', () => {
      resolve();
    });
  });
  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('heading', { level: 1, name: 'Photos' })).toHaveCount(0);
});
