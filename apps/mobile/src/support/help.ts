import { HELP_TOPICS, SHARED_ANSWERS } from '@arcafold/core/support/help';
import type { HelpAnswer, HelpTopic } from '@arcafold/core/support/help';

/**
 * The phone's help: the shared answers only. The website's answers about plans and payments
 * aren't shown here, since the app never offers buying (docs/mobile.md, "Plans").
 */
export const PHONE_ANSWERS: readonly HelpAnswer[] = SHARED_ANSWERS;

export const PHONE_TOPICS: readonly HelpTopic[] = HELP_TOPICS.filter((topic) =>
  PHONE_ANSWERS.some((answer) => answer.topic === topic.id),
);

export const PHONE_MOST_ASKED: readonly string[] = [
  'backup-locked',
  'backup-waiting',
  'forgot-password',
  'share-not-showing',
];

export function phoneAnswer(id: string): HelpAnswer | null {
  return PHONE_ANSWERS.find((answer) => answer.id === id) ?? null;
}

/**
 * What a ticket says about this phone when asked to: the app and Android's version. The
 * server only takes letters, digits, spaces, dots, dashes and underscores.
 */
export function deviceNote(release: string | number | undefined): string {
  const version = String(release ?? '')
    .replace(/[^A-Za-z0-9._-]/g, '')
    .slice(0, 12);
  return version ? `phone app Android ${version}` : 'phone app Android';
}
