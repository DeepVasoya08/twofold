import { PickerError, pickedItems, waitForPicks } from '@arcafold/core/import/google-picker';
import type { PickerClient, PickerSession } from '@arcafold/core/import/google-picker';
import type { ImportItem } from '@arcafold/core/import/takeout';

/**
 * Connecting Google Photos on the phone: Google's own sign-in sheet gives an access token,
 * a Picker session is started, Google Photos opens for the person to pick, and once they're
 * done the picked photos become import items that download straight from Google to this
 * phone. The token stays in memory and is revoked at Google (signOut) as soon as nothing
 * needs it: when picking is cancelled or fails, or once the import that uses it ends.
 */

export type ConnectStep =
  | { kind: 'signing-in' }
  /** Waiting for the person to pick photos in Google Photos. */
  | { kind: 'picking'; session: PickerSession }
  | { kind: 'reading' };

export interface Picked {
  items: ImportItem[];
  /** Videos picked, which are skipped. */
  videos: number;
  /** Ends the Picker session and revokes the token: call once the import is done with it. */
  signOut: () => void;
}

export interface ConnectDeps {
  /** Google's sign-in sheet: an access token for the Picker's one scope. */
  authorize: () => Promise<string>;
  /** Opens Google Photos at the session's picker page. */
  openPicker: (uri: string) => Promise<void>;
  /** The Picker API as the signed-in person. */
  client: (token: string) => PickerClient;
  /** Waits between checks on the session (tests make it instant). */
  sleep?: (ms: number) => Promise<void>;
}

/** Codes the native sign-in rejects with whose message is written for people. */
const SAID_FOR_PEOPLE = new Set(['ERR_NOT_SET_UP', 'ERR_AUTH']);

/** Whether a failure is the person saying no, which needs no message. */
export function isCancelled(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'ERR_CANCELLED';
}

/** What to tell the person about a failure, or null when there's nothing to say. */
export function connectMessage(error: unknown): string | null {
  if (isCancelled(error)) return null;
  if (error instanceof PickerError) return error.message;
  const coded = error as { code?: unknown; message?: unknown } | null;
  if (typeof coded?.code === 'string' && SAID_FOR_PEOPLE.has(coded.code)) {
    if (typeof coded.message === 'string') return coded.message;
  }
  return 'Google Photos couldn’t be connected. Try again.';
}

/**
 * Runs the connection up to the picked photos, telling `onStep` where it is. Resolves with
 * null if `signal` aborts first (having signed out); rejects if anything fails (having
 * signed out too).
 */
export async function connectGooglePhotos(
  deps: ConnectDeps,
  signal: AbortSignal,
  onStep: (step: ConnectStep) => void,
): Promise<Picked | null> {
  // A function, so each check reads the signal afresh after an await.
  const stopped = () => signal.aborted;
  onStep({ kind: 'signing-in' });
  const token = await deps.authorize();
  const client = deps.client(token);
  let sessionId: string | null = null;
  const signOut = () => {
    void client.signOut(sessionId);
  };
  try {
    if (stopped()) {
      signOut();
      return null;
    }
    const session = await client.createSession();
    sessionId = session.id;
    if (stopped()) {
      signOut();
      return null;
    }
    onStep({ kind: 'picking', session });
    // On a phone, Google Photos closes itself once picking is done; no "/autoclose".
    await deps.openPicker(session.pickerUri);
    const picked = await waitForPicks(client, session, signal, deps.sleep);
    if (!picked || stopped()) {
      signOut();
      return null;
    }
    onStep({ kind: 'reading' });
    const { photos, videos } = await client.listPicked(session.id);
    if (stopped()) {
      signOut();
      return null;
    }
    return { items: pickedItems(photos, client.download), videos, signOut };
  } catch (error) {
    signOut();
    throw error;
  }
}
