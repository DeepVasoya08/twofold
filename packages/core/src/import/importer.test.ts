import { describe, expect, it, vi } from 'vitest';

import type { ImportItem } from './takeout';
import { Importer, SHOW_EVERY, importHandled } from './importer';
import type { ImportJob, ImporterDeps } from './importer';
import type { Album, Photo } from '../library/model';
import { FormError } from '../errors';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A photo in an export whose bytes are its name, so equal names are the same photo. */
const album = (id: string): Album => ({ id, title: id });

function job(name: string, albumIds: string[] = [], size = 1000): ImportJob {
  const item: ImportItem = {
    name,
    size,
    type: 'image/jpeg',
    year: 2019,
    albums: [],
    source: {
      path: name,
      size,
      read: () => Promise.resolve(new TextEncoder().encode(name.replace(/^copy of /, ''))),
    },
  };
  return { item, albums: albumIds.map(album) };
}

const stored = (id: string): Photo => ({
  id,
  src: '',
  width: 1,
  height: 1,
  takenAt: '2019-01-01T00:00:00.000Z',
  addedBy: 'me',
  favorite: false,
  albumIds: [],
});

function setup(overrides: Partial<ImporterDeps> = {}, known = new Map<string, string>()) {
  const uploaded: { name: string; albumIds: string[] }[] = [];
  const shown: Photo[][] = [];
  const addToAlbums = vi.fn(() => Promise.resolve());
  const importer = new Importer({
    fingerprint: (original) => Promise.resolve(`fp:${new TextDecoder().decode(original)}`),
    known: () => known,
    trashed: () => false,
    restore: () => Promise.resolve(),
    prepare: (item, original) =>
      Promise.resolve({
        thumb: new Uint8Array(1),
        full: original,
        type: item.type,
        width: 1,
        height: 1,
        takenAt: item.name,
      }),
    upload: (photo, albumIds) => {
      uploaded.push({ name: photo.takenAt, albumIds });
      return Promise.resolve(stored(`id-${photo.takenAt}`));
    },
    addToAlbums,
    onStored: (photos) => {
      shown.push(photos);
    },
    ...overrides,
  });
  return { importer, uploaded, shown, addToAlbums };
}

async function finish(importer: Importer): Promise<void> {
  for (let tries = 0; tries < 50 && importer.running; tries++) await settle();
}

describe('Importer', () => {
  it('imports every photo into its albums and shows them at the end', async () => {
    const { importer, uploaded, shown } = setup();
    const onDone = vi.fn();
    importer.start(
      [job('a.jpg', ['trip']), job('b.jpg'), job('c.jpg', ['trip', 'family'])],
      onDone,
    );
    expect(importer.getState()).toMatchObject({ phase: 'running', total: 3 });
    await finish(importer);
    expect(uploaded).toEqual([
      { name: 'a.jpg', albumIds: ['trip'] },
      { name: 'b.jpg', albumIds: [] },
      { name: 'c.jpg', albumIds: ['trip', 'family'] },
    ]);
    expect(shown.map((batch) => batch.map((photo) => photo.id))).toEqual([
      ['id-a.jpg', 'id-b.jpg', 'id-c.jpg'],
    ]);
    expect(importer.getState()).toMatchObject({ phase: 'done', imported: 3, already: 0 });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('skips photos the space already has, adding them to the albums', async () => {
    const known = new Map([['fp:a.jpg', 'existing-a']]);
    const { importer, uploaded, addToAlbums } = setup({}, known);
    importer.start([job('a.jpg', ['trip']), job('b.jpg'), job('copy of b.jpg')]);
    await finish(importer);
    expect(uploaded.map((photo) => photo.name)).toEqual(['b.jpg']);
    expect(addToAlbums).toHaveBeenCalledWith('existing-a', [album('trip')]);
    expect(importer.getState()).toMatchObject({ imported: 1, already: 2 });
  });

  it('brings photos back from Recently deleted instead of skipping them', async () => {
    const known = new Map([
      ['fp:a.jpg', 'deleted-a'],
      ['fp:b.jpg', 'here-b'],
    ]);
    const restore = vi.fn(() => Promise.resolve());
    const { importer, uploaded, addToAlbums } = setup(
      { trashed: (photoId) => photoId === 'deleted-a', restore },
      known,
    );
    importer.start([job('a.jpg', ['trip']), job('b.jpg'), job('c.jpg')]);
    await finish(importer);
    expect(restore).toHaveBeenCalledTimes(1);
    expect(restore).toHaveBeenCalledWith('deleted-a');
    expect(addToAlbums).toHaveBeenCalledWith('deleted-a', [album('trip')]);
    expect(uploaded.map((photo) => photo.name)).toEqual(['c.jpg']);
    expect(importer.getState()).toMatchObject({ imported: 1, already: 1, restored: 1 });
    expect(importHandled(importer.getState())).toBe(3);
  });

  it('brings a deleted photo back once, even if the export has it twice', async () => {
    const known = new Map([['fp:a.jpg', 'deleted-a']]);
    const restore = vi.fn(() => Promise.resolve());
    const { importer } = setup({ trashed: () => true, restore }, known);
    importer.start([job('a.jpg'), job('a.jpg')]);
    await finish(importer);
    expect(restore).toHaveBeenCalledTimes(1);
    expect(importer.getState()).toMatchObject({ restored: 1, already: 1 });
  });

  it('counts a photo it couldn’t bring back as failed', async () => {
    const known = new Map([['fp:a.jpg', 'deleted-a']]);
    const { importer } = setup(
      { trashed: () => true, restore: () => Promise.reject(new FormError('Not now.')) },
      known,
    );
    importer.start([job('a.jpg')]);
    await finish(importer);
    expect(importer.getState().failures).toEqual([{ name: 'a.jpg', error: 'Not now.' }]);
    expect(importer.photoIds()).toEqual([]);
  });

  it('lists the photos the import brought in, however it got them', async () => {
    const known = new Map([
      ['fp:a.jpg', 'deleted-a'],
      ['fp:b.jpg', 'here-b'],
    ]);
    const { importer } = setup({ trashed: (photoId) => photoId === 'deleted-a' }, known);
    importer.start([job('a.jpg'), job('b.jpg'), job('c.jpg')]);
    await finish(importer);
    expect([...importer.photoIds()].sort()).toEqual(['deleted-a', 'here-b', 'id-c.jpg']);
    importer.reset();
    expect(importer.photoIds()).toEqual([]);
  });

  it('shows photos in batches as it goes', async () => {
    const { importer, shown } = setup();
    importer.start(
      Array.from({ length: SHOW_EVERY + 5 }, (_, index) => job(`${String(index)}.jpg`)),
    );
    await finish(importer);
    expect(shown.map((batch) => batch.length)).toEqual([SHOW_EVERY, 5]);
  });

  it('lists photos it couldn’t import and carries on', async () => {
    const { importer } = setup({
      prepare: (item) => Promise.reject(new FormError(`Arcafold can’t read ${item.name}.`)),
    });
    importer.start([job('broken.jpg'), job('also.jpg')]);
    await finish(importer);
    expect(importer.getState()).toMatchObject({
      phase: 'done',
      imported: 0,
      failures: [
        { name: 'broken.jpg', error: 'Arcafold can’t read broken.jpg.' },
        { name: 'also.jpg', error: 'Arcafold can’t read also.jpg.' },
      ],
    });
  });

  it('stops taking new photos when stopped', async () => {
    let release: () => void = () => undefined;
    const { importer, uploaded } = setup({
      upload: (photo) =>
        new Promise((resolve) => {
          uploaded.push({ name: photo.takenAt, albumIds: [] });
          release = () => {
            resolve(stored(photo.takenAt));
          };
        }),
    });
    importer.start([job('a.jpg', [], 40_000_000), job('b.jpg', [], 40_000_000)]);
    await settle();
    importer.stop();
    release();
    await finish(importer);
    expect(uploaded.map((photo) => photo.name)).toEqual(['a.jpg']);
    expect(importer.getState()).toMatchObject({ phase: 'done', imported: 1, stopped: true });
  });

  it('drops everything when the vault locks, and says the import ended, once', async () => {
    const { importer, shown } = setup();
    const onDone = vi.fn();
    importer.start([job('a.jpg')], onDone);
    importer.dispose();
    await settle();
    await settle();
    expect(importer.getState().phase).toBe('idle');
    expect(shown).toEqual([]);
    expect(onDone).toHaveBeenCalledTimes(1);
    importer.dispose();
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('starts nothing while another import runs, and says so', async () => {
    const { importer } = setup();
    const onDone = vi.fn();
    expect(importer.start([job('a.jpg')])).toBe(true);
    expect(importer.start([job('b.jpg')], onDone)).toBe(false);
    await finish(importer);
    expect(importer.getState()).toMatchObject({ phase: 'done', total: 1 });
    expect(onDone).not.toHaveBeenCalled();
  });
});
