import type { Context } from 'hono';

import { PLAN_STORAGE } from '@arcafold/types';

import { storageFullMail, storageNearlyFullMail } from './billing-mail';
import { notify } from './billing-sweep';
import { mailSetup } from './mail';
import type { AppEnv } from './session';
import {
  FULL_FROM,
  NEARLY_FULL_FROM,
  STORAGE_FULL_KEY,
  STORAGE_NEARLY_FULL_KEY,
} from './storage-notice-keys';

export type StorageNotice = 'nearly-full' | 'full';

/**
 * Which storage email an upload calls for, if any: "nearly full" when it takes an account on
 * Free past 80%, "full" when one already 90% full is turned away. Plans other than Free get
 * neither: their way to more room is on Plans.
 */
export function storageNoticeFor(
  limit: number,
  bytes: number,
  result: { ok: boolean; stored: number },
): StorageNotice | null {
  if (limit !== PLAN_STORAGE.free) return null;
  if (!result.ok) return result.stored >= limit * FULL_FROM ? 'full' : null;
  const before = result.stored - bytes;
  return before < limit * NEARLY_FULL_FROM && result.stored >= limit * NEARLY_FULL_FROM
    ? 'nearly-full'
    : null;
}

/**
 * Sends a storage email for the signed-in account, once ever, without holding up the
 * answer. Does nothing while email isn't set up.
 */
export function sendStorageNotice(
  c: Context<AppEnv>,
  notice: StorageNotice,
  used: number,
  now: number,
): void {
  const setup = mailSetup(c.env);
  if (!setup) return;
  const accountId = c.get('account').id;
  const sending =
    notice === 'full'
      ? notify(c.env, setup, accountId, STORAGE_FULL_KEY, now, (to) => storageFullMail(to, false))
      : notify(c.env, setup, accountId, STORAGE_NEARLY_FULL_KEY, now, (to) =>
          storageNearlyFullMail(to, used),
        );
  const done = sending.catch((error: unknown) => {
    console.error('Storage email failed', error instanceof Error ? error.name : 'unknown');
  });
  try {
    c.executionCtx.waitUntil(done);
  } catch {
    // No Worker context (tests): it finishes on its own.
  }
}
