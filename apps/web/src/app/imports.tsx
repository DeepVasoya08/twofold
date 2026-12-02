import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ReactNode } from 'react';

import { importedPhoto } from '@arcafold/core/import/prepare';
import type { ImportItem } from '@arcafold/core/import/takeout';
import { loadThumbnailer } from '../lib/thumbnail-service';
import { Importer } from '@arcafold/core/import/importer';
import type { ImportJob, ImporterDeps, ImporterState } from '@arcafold/core/import/importer';
import { useVault } from './vault';
import { FormError } from '@arcafold/core/errors';
import type { NewPhoto } from '@arcafold/core/library/space-store';

interface ImportsValue extends ImporterState {
  /** Whether an import is going. */
  running: boolean;
  /**
   * Starts an import; `onDone` is called when it ends, including when the vault locks.
   * Returns false, starting nothing, while another one runs.
   */
  start: (jobs: readonly ImportJob[], onDone?: () => void) => boolean;
  stop: () => void;
  /** Clears a finished import, for another. */
  reset: () => void;
}

const ImportsContext = createContext<ImportsValue | null>(null);

/**
 * Makes what the vault stores from an exported photo: a JPEG preview made here, and its date
 * and favorite (see importedPhoto).
 */
async function prepareImport(
  item: ImportItem,
  original: Uint8Array<ArrayBuffer>,
): Promise<NewPhoto> {
  const thumbnail = await (await loadThumbnailer())(new Blob([original], { type: item.type }));
  if (!thumbnail) throw new FormError('Arcafold can’t read this image.');
  return importedPhoto(item, original, {
    thumb: thumbnail.bytes,
    width: thumbnail.width,
    height: thumbnail.height,
  });
}

/**
 * Runs an import into the open space for as long as the vault is open, so moving around the
 * app doesn't stop it. Mounted inside the vault, so locking (which remounts it) drops it.
 */
export function ImportsProvider({ children }: { children: ReactNode }) {
  const {
    fingerprint,
    knownFingerprints,
    importPhoto,
    showUploaded,
    setDetails,
    restorePhotos,
    state: vaultState,
  } = useVault();
  // Recently deleted as it is now, for photos imported again after being deleted.
  const trash = vaultState.trash;
  const deps = useMemo<ImporterDeps>(
    () => ({
      fingerprint,
      known: knownFingerprints,
      trashed: (photoId) => trash?.some((photo) => photo.id === photoId) ?? false,
      restore: async (photoId) => {
        const result = await restorePhotos([photoId]);
        if (result.done.length === 0) {
          throw result.error instanceof Error
            ? result.error
            : new FormError('It couldn’t be brought back from Recently deleted.');
        }
      },
      prepare: prepareImport,
      upload: importPhoto,
      addToAlbums: async (photoId, albums) => {
        for (const album of albums) await setDetails([photoId], { album, included: true });
      },
      onStored: showUploaded,
    }),
    [fingerprint, knownFingerprints, importPhoto, showUploaded, setDetails, restorePhotos, trash],
  );
  const [importer] = useState(() => new Importer(deps));
  useEffect(() => {
    importer.connect(deps);
  }, [importer, deps]);
  useEffect(
    () => () => {
      importer.dispose();
    },
    [importer],
  );

  const state = useSyncExternalStore(importer.subscribe, importer.getState, importer.getState);
  const running = state.phase === 'running';

  // A closed or reloaded page can't keep importing, so ask before leaving mid-import.
  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [running]);

  const value = useMemo<ImportsValue>(
    () => ({
      ...state,
      running,
      start: importer.start,
      stop: importer.stop,
      reset: importer.reset,
    }),
    [importer, state, running],
  );

  return <ImportsContext value={value}>{children}</ImportsContext>;
}

export function useImports(): ImportsValue {
  const imports = useContext(ImportsContext);
  if (!imports) throw new Error('useImports must be used inside ImportsProvider');
  return imports;
}
