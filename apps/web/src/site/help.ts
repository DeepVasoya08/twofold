import { PLAN_PRICES_INR } from '@arcafold/types';

import { paths } from '../app/routes';
import { formatInr } from '../lib/billing';

/**
 * The help page's questions (screens/Help.tsx), by topic. Website only: the phone apps never
 * point here, because the answers say where plans are bought (docs/billing.md).
 */

export interface HelpLink {
  label: string;
  to: string;
  /** Shown as the page's main button rather than a plain link. */
  primary?: boolean;
}

export interface HelpItem {
  question: string;
  answer: string;
  link?: HelpLink;
  /** Open when the page loads. */
  open?: boolean;
}

export interface HelpTopic {
  id: string;
  title: string;
  items: readonly HelpItem[];
}

const plus = formatInr(PLAN_PRICES_INR.plus.monthly);

export const helpTopics: readonly HelpTopic[] = [
  {
    id: 'storage',
    title: 'Storage and plans',
    items: [
      {
        question: 'How do I get more storage?',
        answer:
          'Sign in at arcafold.com, open Settings, then Plans, and pick the storage you need. It works in any phone or computer browser, and every device you use Arcafold on gets the new space straight away.',
        link: { label: 'See plans', to: paths.plans, primary: true },
        open: true,
      },
      {
        question: 'Can I get a plan from the phone app?',
        answer:
          'Plans are chosen on arcafold.com, in any phone or computer browser. Your plan covers the app and the website together, and the app gets the new space straight away.',
        open: true,
      },
      {
        question: 'What do the plans cost?',
        answer: `Free has 1 GB, about 250 photos. Plus has 50 GB for ${plus} a month, Pro 200 GB and Max 1 TB. Paying yearly gets you 12 months for the price of 11. Every feature is on every plan, and the price shown is the full price: no GST or other charges are added.`,
        link: { label: 'Compare plans', to: `${paths.welcome}#pricing` },
      },
      {
        question: 'What happens when my storage is full?',
        answer:
          'New photos and files stop uploading until there’s room. Nothing you’ve stored is deleted, and you can still view, download and share it. Get a bigger plan or delete what you don’t need, and uploads carry on.',
      },
      {
        question: 'Can I change or cancel my plan?',
        answer:
          'Yes, from Plans on arcafold.com. A bigger plan starts at once and you pay only the difference for the rest of the period. A smaller one starts when your paid time ends. If you cancel, your plan keeps working until the end of what you paid for.',
        link: { label: 'Plans and payments in the Terms', to: `${paths.terms}#plans` },
      },
      {
        question: 'What happens after a plan ends?',
        answer:
          'Your account goes back to Free’s 1 GB. If you store more than that, uploads pause and we email you. If you’re still over three months later, your newest uploads are deleted until you’re under it, so choose a plan or make room before then.',
      },
    ],
  },
  {
    id: 'payments',
    title: 'Payments and invoices',
    items: [
      {
        question: 'How can I pay?',
        answer:
          'With UPI AutoPay, a card or netbanking, through Razorpay. Plans renew on their own until you cancel. Razorpay never learns anything about your photos or your account beyond a random reference.',
      },
      {
        question: 'Where are my invoices?',
        answer:
          'On the Payments page at arcafold.com, once you’ve paid for a plan. Open an invoice and choose Print or save as PDF. We also email a receipt for each payment.',
        link: { label: 'Open Payments', to: paths.payments },
      },
      {
        question: 'Can I get a refund?',
        answer:
          'We don’t refund unused time, but a mistaken charge, such as a double payment or a charge after you cancelled, is refunded in full if you tell us within 30 days. Write to support@arcafold.com.',
        link: { label: 'Refunds in the Terms', to: `${paths.terms}#refunds` },
      },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy and encryption',
    items: [
      {
        question: 'Can Arcafold see my photos?',
        answer:
          'No. Photos, previews, albums, dates and places are encrypted on your device before they’re uploaded, with keys made from your password. Our servers store files they can’t open.',
      },
      {
        question: 'What does Arcafold know about me?',
        answer:
          'Your email address, your name, how much you store and your plan. Not what your photos show, what they’re called or who is in them.',
        link: { label: 'Privacy Policy', to: paths.privacy },
      },
    ],
  },
  {
    id: 'passwords',
    title: 'Passwords and recovery',
    items: [
      {
        question: 'What happens if I forget my password?',
        answer:
          'There’s no password reset, because we never have your password. Use the recovery key you got when you signed up: it’s the only way back into your library.',
        link: { label: 'Use a recovery key', to: paths.recover },
      },
      {
        question: 'And if I forget my private space password?',
        answer:
          'The private space has no recovery key, so it can’t be recovered. That’s part of what keeps it private: nothing else can open it.',
      },
      {
        question: 'Can I get a new recovery key?',
        answer:
          'Yes. In Settings, make a new recovery key. Your old one stops working as soon as you’ve saved the new words.',
      },
    ],
  },
  {
    id: 'sharing',
    title: 'Sharing',
    items: [
      {
        question: 'How do I share photos with someone?',
        answer:
          'Share your library, one album, a folder or a file with an invite link or code. Choose View only or Add and edit, and stop sharing whenever you like.',
      },
      {
        question: 'Can people I share with see my private space?',
        answer:
          'No. Nothing you share includes the private space, and nobody can tell whether you have one.',
      },
    ],
  },
];
