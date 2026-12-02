import { fitsAlbum, withAlbum } from '@arcafold/core/library/albums';
import type { Photo } from '@arcafold/core/library/model';
import type { SpaceStore } from '@arcafold/core/library/space-store';
import { Importer } from '@arcafold/core/import/importer';
import type { ImporterDeps, ImporterState } from '@arcafold/core/import/importer';

import type { WatchedCounts } from '../library/background-uploads';
import { prepareImport } from './prepare-import';
import type { MemoryPreviews } from './prepare-import';

/** What an import does once the library has closed: nothing works. */
export const CLOSED_IMPORT: ImporterDeps = {
  fingerprint: () => Promise.reject(new Error('The library is closed.')),
  known: () => new Map(),
  trashed: () => false,
  restore: () => Promise.reject(new Error('The library is closed.')),
  prepare: () => Promise.reject(new Error('The library is closed.')),
  upload: () => Promise.reject(new Error('The library is closed.')),
  addToAlbums: () => Promise.reject(new Error('The library is closed.')),
  onStored: () => undefined,
};

/** A fresh importer for one opening of the library (which the arguments name). */
export function newImporter(...opening: unknown[]): Importer {
  if (opening.length === 0) throw new Error('Name the opening an importer is for.');
  return new Importer(CLOSED_IMPORT);
}

/** How an import reaches the open library. */
export interface ImportInto {
  store: Pick<SpaceStore, 'fingerprint' | 'fingerprints' | 'add' | 'update'>;
  images: MemoryPreviews;
  /** The photo with this id, as the library has it now. */
  photo: (photoId: string) => Photo | undefined;
  /** Whether a photo the library has is in Recently deleted. */
  trashed: (photoId: string) => boolean;
  /** Brings a photo back from Recently deleted, and shows it. */
  restore: (photoId: string) => Promise<void>;
  /** Shows photos stored since the last time. */
  onStored: (photos: Photo[]) => void;
  /** Shows a photo already here that was put in an album. */
  onChanged: (photo: Photo) => void;
}

/**
 * The importer's link to the open library: each photo is fingerprinted and skipped if it's
 * already here (it's still put in the export's albums), otherwise its preview is made on the
 * phone and it's encrypted and stored like any other.
 */
export function importDeps({
  store,
  images,
  photo,
  trashed,
  restore,
  onStored,
  onChanged,
}: ImportInto): ImporterDeps {
  return {
    fingerprint: (original) => store.fingerprint(original),
    known: () => store.fingerprints(),
    trashed,
    restore,
    prepare: (item, original) => prepareImport(item, original, images),
    upload: (newPhoto, albumIds) => store.add(newPhoto, albumIds),
    addToAlbums: async (photoId, albums) => {
      for (const album of albums) {
        const current = photo(photoId);
        if (!current || !fitsAlbum(current, album)) continue;
        const changed = withAlbum(current, album.id, true);
        if (changed === current) continue;
        await store.update(changed);
        onChanged(changed);
      }
    },
    onStored,
  };
}

/** An import's counts: photos still to go, and those done (stored or already here) or failed. */
export function importCounts(state: ImporterState): {
  running: number;
  done: number;
  failed: number;
} {
  const done = state.imported + state.already + state.restored;
  const failed = state.failures.length;
  return {
    running: state.phase === 'running' ? Math.max(0, state.total - done - failed) : 0,
    done,
    failed,
  };
}

/** An importer, as the background uploads notification follows it. */
export function watchedImport(importer: Importer): WatchedCounts {
  return {
    subscribe: importer.subscribe,
    getCounts: () => importCounts(importer.getState()),
  };
}
