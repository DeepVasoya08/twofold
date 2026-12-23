import { ApiError } from '@arcafold/core/api';

/** Why automatic backup stopped in a way only the person can fix. */
export type BackupBlock = 'storage-full' | 'no-photo-access' | 'signed-out';

const STORAGE_FULL = 413;
const SIGNED_OUT = 401;

/**
 * Whether a run's error needs the person. No connection, a server hiccup and the like fix
 * themselves at the next run, so they never notify.
 */
export function blockFor(error: unknown): BackupBlock | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === STORAGE_FULL) return 'storage-full';
  if (error.status === SIGNED_OUT) return 'signed-out';
  return null;
}

/**
 * Backup is silent: a run that backs photos up never notifies. Only a block notifies, once,
 * and not again for the same block on later runs (the job runs often, and a repeat would
 * nag). `before` is the block the last notice was about, if any.
 */
export function shouldAlert(block: BackupBlock | null, before: BackupBlock | null): boolean {
  return block !== null && block !== before;
}

/** The notice for a block: counts and steps only, never anything about the photos. */
export function alertText(block: BackupBlock): { title: string; text: string } {
  switch (block) {
    case 'storage-full':
      return {
        title: 'Backup paused',
        text: 'Your Arcafold storage is full. Free up space to keep backing up.',
      };
    case 'no-photo-access':
      return {
        title: 'Backup paused',
        text: 'Arcafold can’t see your photos. Allow it in Android’s settings.',
      };
    case 'signed-out':
      return {
        title: 'Backup stopped',
        text: 'This phone was signed out. Open Arcafold to sign in and turn backup on again.',
      };
  }
}

export function parseBlock(text: string | null): BackupBlock | null {
  return text === 'storage-full' || text === 'no-photo-access' || text === 'signed-out'
    ? text
    : null;
}
