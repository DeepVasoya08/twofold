import { SUPPORT_LIMITS } from '@arcafold/types';
import type { SupportAttachment, SupportAttachmentType } from '@arcafold/types';

import type { MailAttachment } from './mail';

const EXTENSIONS: Record<SupportAttachmentType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
};

/** The brands an HEIC or HEIF photo's "ftyp" box can open with. */
const HEIF_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1']);

function startsWith(bytes: Uint8Array, prefix: readonly number[], at = 0): boolean {
  return prefix.every((value, index) => bytes[at + index] === value);
}

/** Whether the file really is what its type says, from its first bytes. */
export function looksLike(type: SupportAttachmentType, bytes: Uint8Array): boolean {
  switch (type) {
    case 'image/png':
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/jpeg':
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case 'image/webp':
      return (
        startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
        startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
      );
    case 'image/heic':
    case 'image/heif':
      return (
        startsWith(bytes, [0x66, 0x74, 0x79, 0x70], 4) &&
        HEIF_BRANDS.has(String.fromCharCode(...bytes.subarray(8, 12)))
      );
    case 'application/pdf':
      return startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]);
  }
}

function decodeBase64(data: string): Uint8Array | null {
  try {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * The attachments as files for the support email, named by position and type (never by what
 * the person's file was called), or null if any isn't the type it says, is empty, or the
 * files are too big.
 */
export function readAttachments(
  attachments: readonly SupportAttachment[],
): MailAttachment[] | null {
  const files: MailAttachment[] = [];
  let total = 0;
  for (const [index, attachment] of attachments.entries()) {
    const bytes = decodeBase64(attachment.data);
    if (!bytes || bytes.length === 0 || bytes.length > SUPPORT_LIMITS.attachmentBytes) return null;
    if (!looksLike(attachment.type, bytes)) return null;
    total += bytes.length;
    files.push({
      filename: `attachment-${String(index + 1)}.${EXTENSIONS[attachment.type]}`,
      type: attachment.type,
      content: bytes,
    });
  }
  return total <= SUPPORT_LIMITS.totalAttachmentBytes ? files : null;
}
