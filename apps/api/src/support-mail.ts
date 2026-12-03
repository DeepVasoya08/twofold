import { SUPPORT_TOPIC_NAMES } from '@arcafold/types';
import type { SupportTopic } from '@arcafold/types';

import type { Mail, MailAttachment } from './mail';
import { MAIL_REPLY_TO } from './mail';
import { compose, mailTime } from './mail-templates';

/** What both emails about a new ticket need to say. */
export interface TicketMailInfo {
  number: string;
  email: string;
  topic: SupportTopic;
  subject: string;
  message: string;
  signedIn: boolean;
  device: string | null;
  createdAt: number;
}

/**
 * The ticket, to the support inbox. Replying answers the person who raised it, and the files
 * they chose ride along as attachments: they're never stored anywhere else.
 */
export function supportInboxMail(ticket: TicketMailInfo, attachments: MailAttachment[]): Mail {
  const details: [string, string][] = [
    ['Ticket', ticket.number],
    ['Topic', SUPPORT_TOPIC_NAMES[ticket.topic]],
    ['From', `${ticket.email}${ticket.signedIn ? '' : ' (signed out, email confirmed)'}`],
    ['Time', mailTime(ticket.createdAt)],
  ];
  if (ticket.device) details.push(['Device', ticket.device]);
  if (attachments.length) details.push(['Files', String(attachments.length)]);
  return {
    ...compose(
      MAIL_REPLY_TO,
      `[${ticket.number}] ${ticket.subject}`,
      [`New ticket: ${ticket.subject}`, ticket.message, 'Reply to this email to answer them.'],
      { details },
    ),
    replyTo: ticket.email,
    attachments,
  };
}

/** The "we got it" email to the person, with their ticket number. Their message isn't repeated. */
export function ticketReceivedMail(ticket: TicketMailInfo): Mail {
  return compose(ticket.email, `We got your ticket ${ticket.number}`, [
    `Thanks for writing to us. Your ticket ${ticket.number}, “${ticket.subject}”, is with our support team.`,
    'We’ll reply to this email, usually within a day. You can see its status in Help in the Arcafold app.',
    'Support can’t unlock your photos or reset your password, so we’ll never ask for your password or recovery key.',
  ]);
}
