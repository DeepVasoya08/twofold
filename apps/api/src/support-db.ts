import type { SupportStatus, SupportTicketSummary, SupportTopic } from '@arcafold/types';

/** A new ticket, before it has a number. */
export interface NewTicket {
  id: string;
  accountId: string | null;
  email: string;
  topic: SupportTopic;
  subject: string;
  message: string;
  device: string | null;
  attachments: number;
  createdAt: number;
}

interface TicketRow {
  number: number;
  topic: SupportTopic;
  subject: string;
  status: SupportStatus;
  created_at: number;
  updated_at: number;
}

/** Ticket numbers start here, so the first is AF-1001. */
const FIRST_NUMBER = 1001;

export function ticketNumber(number: number): string {
  return `AF-${String(number)}`;
}

function toSummary(row: TicketRow): SupportTicketSummary {
  return {
    number: ticketNumber(row.number),
    topic: row.topic,
    subject: row.subject,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const SUMMARY_COLUMNS = 'number, topic, subject, status, created_at, updated_at';

/**
 * Saves a ticket with the next number, in one statement so two tickets at once can't take the
 * same one (the column is UNIQUE besides).
 */
export async function insertTicket(
  db: D1Database,
  ticket: NewTicket,
): Promise<SupportTicketSummary> {
  const row = await db
    .prepare(
      `INSERT INTO support_tickets
         (id, number, account_id, email, topic, subject, message, device, attachments, status, created_at, updated_at)
       SELECT ?1, COALESCE(MAX(number) + 1, ?2), ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'open', ?10, ?10
         FROM support_tickets
       RETURNING ${SUMMARY_COLUMNS}`,
    )
    .bind(
      ticket.id,
      FIRST_NUMBER,
      ticket.accountId,
      ticket.email,
      ticket.topic,
      ticket.subject,
      ticket.message,
      ticket.device,
      ticket.attachments,
      ticket.createdAt,
    )
    .first<TicketRow>();
  if (!row) throw new Error('Ticket not saved');
  return toSummary(row);
}

/** Takes back a ticket whose email to support couldn't be sent. */
export async function deleteTicket(db: D1Database, id: string): Promise<void> {
  await db.prepare('DELETE FROM support_tickets WHERE id = ?').bind(id).run();
}

/** Tickets an account or an email raised since `since`, to hold them to a daily limit. */
export async function countRecentTickets(
  db: D1Database,
  accountId: string | null,
  email: string,
  since: number,
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM support_tickets
        WHERE (account_id = ?1 OR email = ?2) AND created_at > ?3`,
    )
    .bind(accountId, email, since)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Most tickets the list shows. */
export const TICKET_LIST_MAX = 50;

/**
 * An account's tickets, newest first: those it raised, and those raised signed out with its
 * confirmed email (`email` is null while it isn't confirmed).
 */
export async function listTickets(
  db: D1Database,
  accountId: string,
  email: string | null,
): Promise<SupportTicketSummary[]> {
  const { results } = await db
    .prepare(
      `SELECT ${SUMMARY_COLUMNS} FROM support_tickets
        WHERE account_id = ?1 OR (account_id IS NULL AND ?2 IS NOT NULL AND email = ?2)
        ORDER BY created_at DESC, number DESC
        LIMIT ?3`,
    )
    .bind(accountId, email, TICKET_LIST_MAX)
    .all<TicketRow>();
  return results.map(toSummary);
}
