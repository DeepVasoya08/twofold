import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@arcafold/core/api';
import type * as Api from '@arcafold/core/api';

import type { BackupBlock } from './backup-alert';
import type { BackupResult } from './run-backup';

const notifyFinished = vi.fn();
const notifyBackupProblem = vi.fn();
const clearBackupProblem = vi.fn();
let alerted: BackupBlock | null = null;
let result: BackupResult | null = null;
let seesPhotos = true;
let cookie: string | null = 'session';

vi.mock('@arcafold/core/api', async (original) => ({
  ...(await original<typeof Api>()),
  restoreSessionCookie: vi.fn(),
}));
vi.mock('../../modules/backup-job', () => ({ BackupJob: { cancel: vi.fn() } }));
vi.mock('../../modules/upload-service', () => ({
  UploadService: { notifyFinished, notifyBackupProblem, clearBackupProblem },
}));
vi.mock('../session/kept-session', () => ({ keptSession: () => Promise.resolve(cookie) }));
vi.mock('./backup-runner', () => ({ backUpKept: () => Promise.resolve(result) }));
vi.mock('./backup-state', () => ({ keptBackup: () => Promise.resolve({ lastId: 1 }) }));
vi.mock('./photo-permission', () => ({ canSeePhotos: () => Promise.resolve(seesPhotos) }));
vi.mock('./last-run', () => ({ saveLastRun: () => Promise.resolve() }));
vi.mock('./alerted', () => ({
  alertedBlock: () => Promise.resolve(alerted),
  keepAlertedBlock: (block: BackupBlock | null) => {
    alerted = block;
    return Promise.resolve();
  },
}));

const { backgroundBackup } = await import('./background');

const ran = (added: number, error: unknown = null): BackupResult => ({
  added,
  skipped: 0,
  lastId: 2,
  error,
});

describe('backgroundBackup notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    alerted = null;
    result = null;
    seesPhotos = true;
    cookie = 'session';
  });

  it('stays silent when photos are backed up, run after run', async () => {
    result = ran(1);
    await backgroundBackup();
    result = ran(3);
    await backgroundBackup();
    expect(notifyFinished).not.toHaveBeenCalled();
    expect(notifyBackupProblem).not.toHaveBeenCalled();
  });

  it('stays silent when it is offline or the server hiccups', async () => {
    result = ran(0, new TypeError('Network request failed'));
    await backgroundBackup();
    result = ran(0, new ApiError(503, 'Try again'));
    await backgroundBackup();
    expect(notifyBackupProblem).not.toHaveBeenCalled();
  });

  it('says once that storage is full, not at every run', async () => {
    result = ran(0, new ApiError(413, 'Full'));
    await backgroundBackup();
    await backgroundBackup();
    expect(notifyBackupProblem).toHaveBeenCalledTimes(1);
    expect(notifyBackupProblem.mock.calls[0]?.[0]).toBe('Backup paused');
  });

  it('takes the notice down and can say it again after backup works', async () => {
    result = ran(0, new ApiError(413, 'Full'));
    await backgroundBackup();
    result = ran(2);
    await backgroundBackup();
    expect(clearBackupProblem).toHaveBeenCalledTimes(1);
    expect(alerted).toBeNull();
    result = ran(0, new ApiError(413, 'Full'));
    await backgroundBackup();
    expect(notifyBackupProblem).toHaveBeenCalledTimes(2);
  });

  it('says once when it can no longer see the photos', async () => {
    seesPhotos = false;
    await backgroundBackup();
    await backgroundBackup();
    expect(notifyBackupProblem).toHaveBeenCalledTimes(1);
    expect(alerted).toBe('no-photo-access');
  });

  it('says once when the phone is signed out', async () => {
    cookie = null;
    await backgroundBackup();
    await backgroundBackup();
    expect(notifyBackupProblem).toHaveBeenCalledTimes(1);
    expect(alerted).toBe('signed-out');
  });
});
