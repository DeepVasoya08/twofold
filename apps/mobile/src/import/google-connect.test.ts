import { describe, expect, it, vi } from 'vitest';

import { PickerError } from '@arcafold/core/import/google-picker';
import type { PickerClient, PickerSession } from '@arcafold/core/import/google-picker';

import { connectGooglePhotos, connectMessage, isCancelled } from './google-connect';
import type { ConnectStep } from './google-connect';

const session: PickerSession = {
  id: 'session-1',
  pickerUri: 'https://photos.google.com/picker/abc',
  mediaItemsSet: false,
  pollIntervalMs: 1000,
  timeoutMs: 60_000,
};

function fakeClient(change: Partial<PickerClient> = {}) {
  const client = {
    createSession: vi.fn(() => Promise.resolve(session)),
    getSession: vi.fn(() => Promise.resolve({ ...session, mediaItemsSet: true })),
    listPicked: vi.fn(() =>
      Promise.resolve({
        photos: [
          {
            id: 'm1',
            filename: 'IMG_1.jpg',
            mimeType: 'image/jpeg',
            baseUrl: 'https://lh3.googleusercontent.com/m1',
            createTime: Date.UTC(2021, 5, 1),
          },
        ],
        videos: 2,
      }),
    ),
    download: vi.fn(() => Promise.resolve(new Uint8Array([1]))),
    deleteSession: vi.fn(() => Promise.resolve()),
    signOut: vi.fn(() => Promise.resolve()),
    ...change,
  };
  return client as typeof client & PickerClient;
}

function deps(client: PickerClient, authorize = () => Promise.resolve('token')) {
  return {
    authorize: vi.fn(authorize),
    openPicker: vi.fn(() => Promise.resolve()),
    client: vi.fn(() => client),
    sleep: () => Promise.resolve(),
  };
}

describe('connectGooglePhotos', () => {
  it('signs in, opens Google Photos, and turns the picks into import items', async () => {
    const client = fakeClient();
    const connect = deps(client);
    const steps: ConnectStep['kind'][] = [];
    const picked = await connectGooglePhotos(connect, new AbortController().signal, (step) => {
      steps.push(step.kind);
    });
    expect(connect.client).toHaveBeenCalledWith('token');
    expect(connect.openPicker).toHaveBeenCalledWith(session.pickerUri);
    expect(steps).toEqual(['signing-in', 'picking', 'reading']);
    expect(picked?.videos).toBe(2);
    expect(picked?.items).toHaveLength(1);
    expect(picked?.items[0]).toMatchObject({ name: 'IMG_1.jpg', year: 2021 });
    // The token is kept for the import, until it says it's done.
    expect(client.signOut).not.toHaveBeenCalled();
    picked?.signOut();
    expect(client.signOut).toHaveBeenCalledWith('session-1');
  });

  it('signs out when stopped while picking', async () => {
    const controller = new AbortController();
    const client = fakeClient({
      getSession: vi.fn(() => {
        controller.abort();
        return Promise.resolve(session);
      }),
    });
    const picked = await connectGooglePhotos(deps(client), controller.signal, () => undefined);
    expect(picked).toBeNull();
    expect(client.signOut).toHaveBeenCalledWith('session-1');
  });

  it('signs out when Google fails, and passes the failure on', async () => {
    const client = fakeClient({
      createSession: vi.fn(() =>
        Promise.reject(new PickerError('Google Photos couldn’t be reached.')),
      ),
    });
    await expect(
      connectGooglePhotos(deps(client), new AbortController().signal, () => undefined),
    ).rejects.toThrow(PickerError);
    expect(client.signOut).toHaveBeenCalledWith(null);
  });

  it('has nothing to sign out of when sign-in itself fails', async () => {
    const client = fakeClient();
    const failed = Object.assign(new Error('nope'), { code: 'ERR_CANCELLED' });
    await expect(
      connectGooglePhotos(
        deps(client, () => Promise.reject(failed)),
        new AbortController().signal,
        () => undefined,
      ),
    ).rejects.toBe(failed);
    expect(client.signOut).not.toHaveBeenCalled();
  });
});

describe('connectMessage', () => {
  it('says nothing when the person said no', () => {
    const cancelled = Object.assign(new Error('x'), { code: 'ERR_CANCELLED' });
    expect(isCancelled(cancelled)).toBe(true);
    expect(connectMessage(cancelled)).toBeNull();
  });

  it('passes on messages written for people, and hides the rest', () => {
    const notSetUp = Object.assign(new Error('Not set up for this build.'), {
      code: 'ERR_NOT_SET_UP',
    });
    expect(connectMessage(notSetUp)).toBe('Not set up for this build.');
    expect(connectMessage(new PickerError('Picking took too long.'))).toBe(
      'Picking took too long.',
    );
    expect(connectMessage(new Error('java.lang.NullPointerException'))).toBe(
      'Google Photos couldn’t be connected. Try again.',
    );
  });
});
