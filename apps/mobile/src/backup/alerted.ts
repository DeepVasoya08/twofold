import { File, Paths } from 'expo-file-system';

import { parseBlock } from './backup-alert';
import type { BackupBlock } from './backup-alert';

/**
 * Which block the last "backup needs you" notice was about, so the same one isn't posted
 * again at every run. Only the block's name is kept, nothing about the photos.
 */
const file = () => new File(Paths.document, 'backup-alerted.txt');

export async function alertedBlock(): Promise<BackupBlock | null> {
  try {
    const saved = file();
    return saved.exists ? parseBlock(await saved.text()) : null;
  } catch {
    return null;
  }
}

/** Keeps the block just notified about, or forgets it (null) once backup works again. */
export async function keepAlertedBlock(block: BackupBlock | null): Promise<void> {
  try {
    const saved = file();
    if (block) await saved.write(block);
    else if (saved.exists) saved.delete();
  } catch {
    // Only stops a repeat notice; backup works without it.
  }
}
