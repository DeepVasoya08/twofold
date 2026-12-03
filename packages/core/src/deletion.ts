import { ACCOUNT_DELETE_DAYS } from '@arcafold/types';

/**
 * The words web and phone show while an account waits to be deleted
 * (docs/security.md#deleting-an-account). Dates come in already written out ("10 December"),
 * so each app formats them its own way.
 */

/** The quiet banner at the top of every screen. */
export function deletionBanner(day: string): string {
  return `Your account will be deleted on ${day}. You can still view and download everything.`;
}

/** Above the password, before deleting. */
export function deletionWarning(day: string): string[] {
  return [
    `Your account will be deleted in ${String(ACCOUNT_DELETE_DAYS)} days, on ${day}. Until then you can still sign in, look at and download your photos and files, and change your mind with Recover account in Settings. Nothing can be added, changed or shared.`,
    `After ${day}, your account and everything in it, including any private space, is erased for good. Your plan stops renewing. Libraries and folders you share are removed for the people you share them with.`,
  ];
}

export const DELETE_BUTTON = `Delete in ${String(ACCOUNT_DELETE_DAYS)} days`;

/** In Settings, beside the Recover account button. */
export const RECOVER_LINE = 'Recover your account to keep everything as it was, shares included.';

/** Why an action is switched off while the account waits to be deleted. */
export const WHILE_CLOSING = 'Not while your account is being deleted. Recover it to carry on.';

/** In a library, album or folder someone shared, when its owner is deleting their account. */
export function closingNote(owner: string, day: string): string {
  return `${owner} is deleting their account, so this will be removed on ${day}. Download anything you want to keep.`;
}
