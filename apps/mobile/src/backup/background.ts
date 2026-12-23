import { restoreSessionCookie } from '@arcafold/core/api';

import { BackupJob } from '../../modules/backup-job';
import { UploadService } from '../../modules/upload-service';
import { keptSession } from '../session/kept-session';
import { alertText, blockFor, shouldAlert } from './backup-alert';
import type { BackupBlock } from './backup-alert';
import { alertedBlock, keepAlertedBlock } from './alerted';
import { backUpKept } from './backup-runner';
import { keptBackup } from './backup-state';
import { saveLastRun } from './last-run';
import { canSeePhotos } from './photo-permission';

/**
 * The "ArcafoldBackup" task Android's job runs (modules/backup-job), with Arcafold open,
 * locked or closed. It signs in no further than the kept session and uses only what backup
 * keeps, so it never needs the password and can't read the library.
 */
export async function backgroundBackup(): Promise<void> {
  try {
    await backUpInBackground();
  } catch (error) {
    // Kept so Settings can say why; a code, never anything about the photos.
    const name = error instanceof Error ? error.name : typeof error;
    await saveLastRun({
      at: Date.now(),
      by: 'background',
      added: 0,
      skipped: 0,
      problem: `It stopped with an error (${name}).`,
    });
  }
}

async function backUpInBackground(): Promise<void> {
  const kept = await keptBackup();
  if (!kept) {
    BackupJob.cancel();
    return;
  }
  const gaveUp = async (problem: string, block: BackupBlock) => {
    await saveLastRun({ at: Date.now(), by: 'background', added: 0, skipped: 0, problem });
    await tell(block);
  };
  if (!(await canSeePhotos())) {
    await gaveUp(
      'Arcafold can’t see your photos. Allow it in Android’s settings.',
      'no-photo-access',
    );
    return;
  }
  const cookie = await keptSession();
  if (!cookie) {
    await gaveUp('This phone is signed out.', 'signed-out');
    return;
  }
  restoreSessionCookie(cookie);
  const result = await backUpKept('background');
  if (!result) return;
  if (result.error) {
    const block = blockFor(result.error);
    if (block) await tell(block);
    return;
  }
  // It worked: no notice (backup is silent), and any earlier "needs you" one is out of date.
  if ((await alertedBlock()) !== null) {
    await keepAlertedBlock(null);
    UploadService.clearBackupProblem();
  }
}

/** Posts the "backup needs you" notice for a block, unless it was already posted. */
async function tell(block: BackupBlock): Promise<void> {
  if (!shouldAlert(block, await alertedBlock())) return;
  const { title, text } = alertText(block);
  UploadService.notifyBackupProblem(title, text);
  await keepAlertedBlock(block);
}

/** Sets the jobs again at launch, in case Android dropped them; stops them if backup is off. */
export async function keepBackupScheduled(): Promise<void> {
  const kept = await keptBackup();
  if (kept) BackupJob.schedule(kept.mobileData);
  else BackupJob.cancel();
}
