import { SUPPORT_ATTACHMENT_TYPES, SUPPORT_LIMITS } from '@arcafold/types';
import type { SupportAttachmentType, SupportStatus } from '@arcafold/types';

/** What the apps call each status, and what it means for the person who raised it. */
export const SUPPORT_STATUS_NAMES: Record<SupportStatus, string> = {
  open: 'Open',
  done: 'Done',
  closed: 'Closed',
};

/** A file picked for a ticket, before it's read. */
export interface PickedFile {
  type: string;
  size: number;
}

/** File extensions read as the types they name, for files picked without a type. */
const EXTENSION_TYPES: Record<string, SupportAttachmentType> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  pdf: 'application/pdf',
};

/**
 * The type a picked file goes with a ticket as: its own type, or for a file picked without a
 * useful one (browsers often send HEIC with none), the one its extension names. The server
 * checks the bytes either way.
 */
export function attachmentTypeOf(file: { type: string; name: string }): string {
  const type = file.type.toLowerCase();
  if (type !== '' && type !== 'application/octet-stream') return type;
  const dot = file.name.lastIndexOf('.');
  const extension = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : '';
  return EXTENSION_TYPES[extension] ?? type;
}

/** Why a picked file can't go with a ticket, or null if it can. */
export function attachmentProblem(file: PickedFile, already: readonly PickedFile[]): string | null {
  if (already.length >= SUPPORT_LIMITS.attachments) return 'You can attach up to 3 files.';
  if (!(SUPPORT_ATTACHMENT_TYPES as readonly string[]).includes(file.type)) {
    return 'Attach photos (JPEG, PNG, WebP or HEIC) or PDFs.';
  }
  if (file.size === 0) return 'That file is empty.';
  if (file.size > SUPPORT_LIMITS.attachmentBytes) return 'Each file can be up to 5 MB.';
  const total = already.reduce((sum, picked) => sum + picked.size, file.size);
  if (total > SUPPORT_LIMITS.totalAttachmentBytes) return 'Files can add up to 10 MB in all.';
  return null;
}

export function isAttachmentType(type: string): type is SupportAttachmentType {
  return (SUPPORT_ATTACHMENT_TYPES as readonly string[]).includes(type);
}

/** Standard base64 of a file's bytes, as tickets send attachments. */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

/** "3 Dec" in the person's own calendar. */
export function ticketDate(ms: number, locale?: string): string {
  return new Date(ms).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}
