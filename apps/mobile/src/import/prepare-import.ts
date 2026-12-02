import { FormError } from '@arcafold/core/errors';
import { importedPhoto } from '@arcafold/core/import/prepare';
import type { ImportItem } from '@arcafold/core/import/takeout';
import type { NewPhoto } from '@arcafold/core/library/space-store';

import { PREVIEW_MAX_SIDE, PREVIEW_QUALITY } from '../library/prepare';

/** Makes previews of bytes already in memory: MemoryImages. */
export interface MemoryPreviews {
  put: (bytes: Uint8Array) => string;
  release: (id: string) => void;
  previewAsync: (
    id: string,
    maxSide: number,
    quality: number,
  ) => Promise<{ thumb: ArrayBuffer; width: number; height: number }>;
}

/**
 * Makes what the vault stores from an imported photo: a JPEG preview made natively, in
 * memory, the same size and quality as a picked photo's, and its date and favorite from the
 * photo and the export (see importedPhoto). The copy handed over for the preview is wiped
 * as soon as it's made.
 */
export async function prepareImport(
  item: ImportItem,
  original: Uint8Array<ArrayBuffer>,
  images: MemoryPreviews,
): Promise<NewPhoto> {
  const id = images.put(original);
  let preview;
  try {
    preview = await images.previewAsync(id, PREVIEW_MAX_SIDE, PREVIEW_QUALITY);
  } catch {
    throw new FormError('Arcafold can’t read this image.');
  } finally {
    images.release(id);
  }
  return importedPhoto(item, original, {
    thumb: new Uint8Array(preview.thumb),
    width: preview.width,
    height: preview.height,
  });
}
