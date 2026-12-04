import { DISPOSABLE_DOMAINS } from './disposable-domains';

/**
 * Rules for which email addresses can hold an account. The server applies them; the apps
 * only show the server's answer.
 *
 * One inbox, one account: an address's key ignores what mail providers ignore when they
 * deliver, so `sam+1@…` (a "+tag") can't make a second account for `sam@…`. Gmail also
 * ignores dots and treats googlemail.com as gmail.com. The address itself is kept as typed,
 * so mail still goes where its owner asked. `accounts.email_key` (migration 0038) is unique.
 */

/** Domains that deliver dotted and undotted local parts to the same Gmail inbox. */
const GMAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com']);

/**
 * The account key for an already-trimmed, lower-case address. Migration 0038 computes the
 * same thing in SQL for rows made before it; keep the two in step.
 */
export function emailKey(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return email;
  let local = email.slice(0, at);
  let domain = email.slice(at + 1);
  const plus = local.indexOf('+');
  // A local part that starts with "+" has nothing before the tag, so it stays whole.
  if (plus > 0) local = local.slice(0, plus);
  if (GMAIL_DOMAINS.has(domain)) {
    local = local.replaceAll('.', '');
    domain = 'gmail.com';
  }
  return `${local}@${domain}`;
}

let disposable: Set<string> | null = null;

/** Built on first use, so requests that never check an address don't pay for it. */
function disposableDomains(): Set<string> {
  disposable ??= new Set(DISPOSABLE_DOMAINS.split('\n').filter(Boolean));
  return disposable;
}

/**
 * Whether the address is at a throwaway inbox service, or at any subdomain of one
 * (`x.mailinator.com` counts as `mailinator.com`).
 */
export function isDisposableEmail(email: string): boolean {
  const domains = disposableDomains();
  const labels = email.slice(email.lastIndexOf('@') + 1).split('.');
  for (let i = 0; i < labels.length - 1; i += 1) {
    if (domains.has(labels.slice(i).join('.'))) return true;
  }
  return false;
}

/** What sign-up and an email change answer for a throwaway address. */
export const DISPOSABLE_EMAIL_MESSAGE =
  'Temporary email addresses can’t be used. Use an email you’ll keep, so you can always get back into your account.';
