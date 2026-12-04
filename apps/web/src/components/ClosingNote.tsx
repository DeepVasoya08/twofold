import { closingNote } from '@arcafold/core/deletion';

import { formatDay } from '../lib/billing';

import './deletion-banner.css';

/**
 * In an album or folder someone shared, once its owner asked to delete their account: when
 * it goes, so there's time to download it. The server already refuses anything new there.
 */
export function ClosingNote({ item }: { item: { library?: string; closesAt?: number } }) {
  if (item.library === undefined || item.closesAt === undefined) return null;
  return (
    <p className="deletion-banner deletion-banner__text" role="note">
      {closingNote(item.library, formatDay(item.closesAt))}
    </p>
  );
}
