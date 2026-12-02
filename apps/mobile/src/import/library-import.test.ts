import { describe, expect, it, vi } from 'vitest';

import type { Album, Photo } from '@arcafold/core/library/model';

import { CLOSED_IMPORT, importCounts, importDeps, newImporter } from './library-import';

const album = { id: 'album-1', title: 'Trip' } as Album;
const photo = { id: 'p1', albumIds: [] as string[] } as unknown as Photo;

function into(current: Photo | undefined) {
  const store = {
    fingerprint: vi.fn(() => Promise.resolve('fp')),
    fingerprints: vi.fn(() => new Map([['fp', 'p1']])),
    add: vi.fn(),
    update: vi.fn(() => Promise.resolve()),
  };
  const onChanged = vi.fn();
  const restore = vi.fn(() => Promise.resolve());
  const deps = importDeps({
    store,
    images: { put: () => 'id', release: () => undefined, previewAsync: vi.fn() },
    photo: () => current,
    trashed: (photoId: string) => photoId === 'deleted',
    restore,
    onStored: () => undefined,
    onChanged,
  });
  return { deps, store, onChanged, restore };
}

describe('library import', () => {
  it('fingerprints and finds photos through the open store', async () => {
    const { deps, store } = into(photo);
    expect(await deps.fingerprint(new Uint8Array([1]))).toBe('fp');
    expect(deps.known().get('fp')).toBe('p1');
    expect(store.fingerprints).toHaveBeenCalled();
  });

  it('puts a photo already here into the export’s albums', async () => {
    const { deps, store, onChanged } = into(photo);
    await deps.addToAlbums('p1', [album]);
    expect(store.update).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
  });

  it('passes Recently deleted through to the library', async () => {
    const { deps, restore } = into(photo);
    expect(deps.trashed('deleted')).toBe(true);
    expect(deps.trashed('p1')).toBe(false);
    await deps.restore('deleted');
    expect(restore).toHaveBeenCalledWith('deleted');
  });

  it('leaves a photo that has gone', async () => {
    const { deps, store } = into(undefined);
    await deps.addToAlbums('p1', [album]);
    expect(store.update).not.toHaveBeenCalled();
  });

  it('counts what’s left, done and failed', () => {
    const base = {
      phase: 'running' as const,
      total: 5,
      imported: 1,
      already: 1,
      restored: 1,
      failures: [{ name: 'x', error: 'y' }],
      stopped: false,
    };
    expect(importCounts(base)).toEqual({ running: 1, done: 3, failed: 1 });
    expect(importCounts({ ...base, phase: 'done' })).toEqual({ running: 0, done: 3, failed: 1 });
  });

  it('starts each opening with an importer that does nothing', async () => {
    expect(() => newImporter()).toThrow();
    expect(newImporter('keys', 0).getState().phase).toBe('idle');
    await expect(CLOSED_IMPORT.upload({} as never, [])).rejects.toThrow('closed');
  });
});
