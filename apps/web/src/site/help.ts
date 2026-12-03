import { SHARED_ANSWERS } from '@arcafold/core/support/help';
import type { HelpAnswer } from '@arcafold/core/support/help';
import { PLAN_PRICES_INR } from '@arcafold/types';

import { paths } from '../app/routes';
import { formatInr } from '../lib/billing';

/**
 * The help page's answers (screens/Help.tsx): the ones the phone apps share, plus plans and
 * payments, which only the website shows because they say where plans are bought
 * (docs/billing.md).
 */

export interface HelpLink {
  label: string;
  to: string;
  /** Shown as the answer's main button rather than a plain link. */
  primary?: boolean;
}

export interface WebHelpAnswer extends HelpAnswer {
  link?: HelpLink;
}

const plus = formatInr(PLAN_PRICES_INR.plus.monthly);

const WEB_ONLY: readonly WebHelpAnswer[] = [
  {
    id: 'more-storage',
    topic: 'storage',
    question: 'How do I get more storage?',
    answer:
      'Sign in at arcafold.com, open Settings, then Plans, and pick the storage you need. It works in any phone or computer browser, and every device you use Arcafold on gets the new space straight away.',
    keywords: ['storage', 'space', 'more', 'upgrade', 'plan', 'full'],
    link: { label: 'See plans', to: paths.plans, primary: true },
  },
  {
    id: 'plan-in-app',
    topic: 'storage',
    question: 'Can I get a plan from the phone app?',
    answer:
      'Plans are chosen on arcafold.com, in any phone or computer browser. Your plan covers the app and the website together, and the app gets the new space straight away.',
    keywords: ['plan', 'phone', 'app', 'android', 'buy'],
  },
  {
    id: 'plan-prices',
    topic: 'storage',
    question: 'What do the plans cost?',
    answer: `Free has 1 GB, about 250 photos. Plus has 50 GB for ${plus} a month, Pro 200 GB and Max 1 TB. Paying yearly gets you 12 months for the price of 11. Every feature is on every plan, and the price shown is the full price: no GST or other charges are added.`,
    keywords: ['price', 'cost', 'plans', 'free', 'plus', 'pro', 'max', 'gst'],
    link: { label: 'Compare plans', to: `${paths.welcome}#pricing` },
  },
  {
    id: 'storage-full',
    topic: 'storage',
    question: 'What happens when my storage is full?',
    answer:
      'New photos and files stop uploading until there’s room. Nothing you’ve stored is deleted, and you can still view, download and share it. Get a bigger plan or delete what you don’t need, and uploads carry on.',
    keywords: ['full', 'storage', 'limit', 'upload'],
  },
  {
    id: 'change-plan',
    topic: 'storage',
    question: 'Can I change or cancel my plan?',
    answer:
      'Yes, from Plans on arcafold.com. A bigger plan starts at once and you pay only the difference for the rest of the period. A smaller one starts when your paid time ends. If you cancel, your plan keeps working until the end of what you paid for.',
    keywords: ['cancel', 'change', 'downgrade', 'upgrade', 'plan'],
    link: { label: 'Plans and payments in the Terms', to: `${paths.terms}#plans` },
  },
  {
    id: 'plan-ends',
    topic: 'storage',
    question: 'What happens after a plan ends?',
    answer:
      'Your account goes back to Free’s 1 GB. If you store more than that, uploads pause and we email you. If you’re still over three months later, your newest uploads are deleted until you’re under it, so choose a plan or make room before then.',
    keywords: ['ends', 'expired', 'cancelled', 'free', 'deleted'],
  },
  {
    id: 'pay-how',
    topic: 'payments',
    question: 'How can I pay?',
    answer:
      'With UPI AutoPay, a card or netbanking, through Razorpay. Plans renew on their own until you cancel. Razorpay never learns anything about your photos or your account beyond a random reference.',
    keywords: ['pay', 'upi', 'card', 'razorpay', 'netbanking', 'renew'],
  },
  {
    id: 'invoices',
    topic: 'payments',
    question: 'Where are my invoices?',
    answer:
      'On the Payments page at arcafold.com, once you’ve paid for a plan. Open an invoice and choose Print or save as PDF. We also email a receipt for each payment.',
    keywords: ['invoice', 'receipt', 'bill', 'gst', 'payment'],
    link: { label: 'Open Payments', to: paths.payments },
  },
  {
    id: 'refund',
    topic: 'payments',
    question: 'Can I get a refund?',
    answer:
      'We don’t refund unused time, but a mistaken charge, such as a double payment or a charge after you cancelled, is refunded in full if you tell us within 30 days. Raise a ticket and tell us which payment.',
    keywords: ['refund', 'charged', 'twice', 'double', 'money', 'back'],
    link: { label: 'Refunds in the Terms', to: `${paths.terms}#refunds` },
  },
];

/** Links the website adds to shared answers. */
const SHARED_LINKS: Record<string, HelpLink> = {
  'forgot-password': { label: 'Use a recovery key', to: paths.recover },
  'what-we-know': { label: 'Privacy Policy', to: paths.privacy },
  'delete-account': { label: 'Open Settings', to: paths.settings },
};

export const webAnswers: readonly WebHelpAnswer[] = [
  ...SHARED_ANSWERS.map((answer) => {
    const link = SHARED_LINKS[answer.id];
    return link ? { ...answer, link } : answer;
  }),
  ...WEB_ONLY,
];

/** The website's most asked questions, first on the help page. */
export const WEB_MOST_ASKED: readonly string[] = [
  'more-storage',
  'backup-locked',
  'forgot-password',
  'share-not-showing',
  'invoices',
];
