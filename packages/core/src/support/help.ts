import type { SupportTopic } from '@arcafold/types';

/**
 * Answers to common questions, shown before anyone can raise a ticket (docs/support.md). The
 * web and phone apps share these; the website adds its own about plans and payments, which
 * the phone apps never show (docs/billing.md).
 */

export type HelpTopicId = 'uploads' | 'signin' | 'sharing' | 'privacy' | 'storage' | 'payments';

export interface HelpTopic {
  id: HelpTopicId;
  title: string;
  /** What a ticket raised from this topic is about. */
  ticketTopic: SupportTopic;
}

export const HELP_TOPICS: readonly HelpTopic[] = [
  { id: 'uploads', title: 'Uploads and backup', ticketTopic: 'uploads' },
  { id: 'signin', title: 'Passwords and recovery', ticketTopic: 'signin' },
  { id: 'sharing', title: 'Sharing', ticketTopic: 'sharing' },
  { id: 'privacy', title: 'Privacy and encryption', ticketTopic: 'other' },
  { id: 'storage', title: 'Storage and plans', ticketTopic: 'storage' },
  { id: 'payments', title: 'Payments and invoices', ticketTopic: 'storage' },
];

export interface HelpAnswer {
  /** Stable, used in addresses and to pick related answers. */
  id: string;
  topic: HelpTopicId;
  question: string;
  answer: string;
  /** More words people might search with, besides those in the question and answer. */
  keywords: readonly string[];
}

export const SHARED_ANSWERS: readonly HelpAnswer[] = [
  {
    id: 'backup-locked',
    topic: 'uploads',
    question: 'Does backup keep going when Arcafold is locked or closed?',
    answer:
      'Yes, in the phone app. Turn on Back up new photos in Settings, and new photos on the phone go to your library by themselves, encrypted, even while Arcafold is locked or closed. It runs when the battery isn’t low, and on Wi-Fi only unless you turn on Use mobile data.',
    keywords: ['backup', 'stops', 'stopped', 'background', 'lock', 'closed', 'battery', 'wifi'],
  },
  {
    id: 'backup-waiting',
    topic: 'uploads',
    question: 'Why haven’t my newest photos backed up yet?',
    answer:
      'Your phone decides when background work runs, so backup can wait a while, more so on low battery or without Wi-Fi. To send them straight away, open Settings and tap Back up now.',
    keywords: ['backup', 'slow', 'missing', 'new', 'photos', 'waiting', 'not', 'uploading'],
  },
  {
    id: 'backup-skipped',
    topic: 'uploads',
    question: 'Why were some photos skipped?',
    answer:
      'After Back up now, Settings says how many photos couldn’t be backed up. Usually the phone couldn’t read them right then. Tap Back up now again. If the same photos are skipped every time, raise a ticket and tell us what kind of photos they are.',
    keywords: ['skipped', 'failed', 'error', 'backup', 'missing'],
  },
  {
    id: 'uploads-stopped',
    topic: 'uploads',
    question: 'Why did my uploads stop?',
    answer:
      'Uploads stop when your storage is full. Nothing you’ve stored is deleted. Delete photos or files you don’t need, and uploads carry on.',
    keywords: ['upload', 'stopped', 'full', 'storage', 'space', 'stuck'],
  },
  {
    id: 'forgot-password',
    topic: 'signin',
    question: 'What happens if I forget my password?',
    answer:
      'There’s no password reset, because we never have your password. Use the recovery key you got when you signed up: it’s the only way back into your library.',
    keywords: ['forgot', 'reset', 'lost', 'password', 'locked', 'out', 'sign', 'login'],
  },
  {
    id: 'support-reset',
    topic: 'signin',
    question: 'Can support reset my password or open my account?',
    answer:
      'No. We never have your password or keys, so nobody at Arcafold can open your photos or reset your password. Your recovery key is the only way back in, and we’ll never ask you for it.',
    keywords: ['reset', 'support', 'unlock', 'access', 'recover', 'account'],
  },
  {
    id: 'private-password',
    topic: 'signin',
    question: 'And if I forget my private space password?',
    answer:
      'The private space has no recovery key, so it can’t be recovered. That’s part of what keeps it private: nothing else can open it.',
    keywords: ['private', 'second', 'password', 'forgot'],
  },
  {
    id: 'new-recovery-key',
    topic: 'signin',
    question: 'Can I get a new recovery key?',
    answer:
      'Yes. In Settings, make a new recovery key. Your old one stops working as soon as you’ve saved the new words.',
    keywords: ['recovery', 'key', 'words', 'new', 'lost'],
  },
  {
    id: 'no-code',
    topic: 'signin',
    question: 'I didn’t get my code email',
    answer:
      'Codes come from no-reply@arcafold.com within a minute or two. Look in spam or promotions, and check the email is typed right. You can ask for a new code after a minute.',
    keywords: ['code', 'email', 'not', 'received', 'confirm', 'verify', 'spam'],
  },
  {
    id: 'share-how',
    topic: 'sharing',
    question: 'How do I share photos with someone?',
    answer:
      'Share your library, one album, a folder or a file with an invite link or code. Choose View only or Add and edit, and stop sharing whenever you like.',
    keywords: ['share', 'invite', 'link', 'code', 'partner', 'family', 'album'],
  },
  {
    id: 'share-not-showing',
    topic: 'sharing',
    question: 'Why can’t someone see what I shared?',
    answer:
      'They open your invite link, or type the code, in their own Arcafold account. Then you both check that the words on your screens match and confirm. Until both of you have done that, nothing is shared. If you stopped sharing, send a new invite.',
    keywords: ['share', 'not', 'showing', 'see', 'invite', 'partner', 'missing', 'album'],
  },
  {
    id: 'share-private',
    topic: 'sharing',
    question: 'Can people I share with see my private space?',
    answer:
      'No. Nothing you share includes the private space, and nobody can tell whether you have one.',
    keywords: ['private', 'space', 'share', 'see'],
  },
  {
    id: 'see-photos',
    topic: 'privacy',
    question: 'Can Arcafold see my photos?',
    answer:
      'No. Photos, previews, albums, dates and places are encrypted on your device before they’re uploaded, with keys made from your password. Our servers store files they can’t open.',
    keywords: ['privacy', 'encrypted', 'see', 'read', 'secure'],
  },
  {
    id: 'what-we-know',
    topic: 'privacy',
    question: 'What does Arcafold know about me?',
    answer:
      'Your email address, your name, how much you store and your plan. Not what your photos show, what they’re called or who is in them.',
    keywords: ['data', 'privacy', 'know', 'collect'],
  },
  {
    id: 'ticket-privacy',
    topic: 'privacy',
    question: 'Can support read what I send in a ticket?',
    answer:
      'Yes. A ticket and its files go to our support inbox so we can help, so they aren’t end-to-end encrypted like your library. Never include your password or recovery key, and crop private photos out of screenshots.',
    keywords: ['ticket', 'support', 'screenshot', 'attachment', 'privacy'],
  },
  {
    id: 'delete-account',
    topic: 'privacy',
    question: 'How do I delete my account?',
    answer:
      'Open Settings, choose Delete account at the bottom and enter your password. Your account waits 7 days: you can still sign in and download everything, and Recover account in Settings takes it back. After that, your account and every photo, album and file in it, your private space included, are erased for good, and people you share with lose what you shared. Your plan stops renewing straight away.',
    keywords: ['delete', 'remove', 'close', 'erase', 'account', 'leave', 'data', 'gdpr'],
  },
];

/** The most asked questions, shown first. */
export const MOST_ASKED: readonly string[] = [
  'backup-locked',
  'forgot-password',
  'share-not-showing',
  'uploads-stopped',
  'see-photos',
];

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);
}

/** Words too common to tell answers apart. */
const STOP_WORDS = new Set([
  'the',
  'and',
  'can',
  'how',
  'why',
  'what',
  'does',
  'with',
  'my',
  'not',
  'when',
  'this',
  'that',
  'for',
  'are',
  'arcafold',
  'photo',
  'photos',
  'some',
  'all',
  'get',
]);

function score(answer: HelpAnswer, query: readonly string[]): number {
  const question = new Set(words(answer.question));
  const keywords = new Set(answer.keywords);
  const body = new Set(words(answer.answer));
  let total = 0;
  for (const word of query) {
    if (STOP_WORDS.has(word)) continue;
    const stem = word.replace(/(ing|ed|s)$/, '');
    const hit = (set: Set<string>) =>
      [...set].some(
        (candidate) => candidate === word || (stem.length > 3 && candidate.startsWith(stem)),
      );
    if (hit(question)) total += 3;
    if (hit(keywords)) total += 2;
    if (hit(body)) total += 1;
  }
  return total;
}

/** Answers that match what someone typed, best first. Nothing for an empty query. */
export function searchAnswers(
  answers: readonly HelpAnswer[],
  query: string,
  limit = 8,
): HelpAnswer[] {
  const typed = words(query);
  if (typed.length === 0) return [];
  return answers
    .map((answer) => ({ answer, score: score(answer, typed) }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((match) => match.answer);
}

/** Other answers on the same topic, to try after one didn't help. */
export function relatedAnswers(
  answers: readonly HelpAnswer[],
  id: string,
  limit = 2,
): HelpAnswer[] {
  const from = answers.find((answer) => answer.id === id);
  if (!from) return [];
  const sameTopic = answers.filter((answer) => answer.topic === from.topic && answer.id !== id);
  const byWords = searchAnswers(sameTopic, `${from.question} ${from.keywords.join(' ')}`, limit);
  const rest = sameTopic.filter((answer) => !byWords.includes(answer));
  return [...byWords, ...rest].slice(0, limit);
}

export function helpTopic(id: HelpTopicId): HelpTopic {
  const topic = HELP_TOPICS.find((candidate) => candidate.id === id);
  if (!topic) throw new Error(`No help topic ${id}`);
  return topic;
}
