import type { NewPhoto } from '../library/space-store';
import { photoTakenAt } from '../photo-date';
import { sidecarDetails } from './takeout';
import type { ImportItem, SidecarDetails } from './takeout';

/** A photo's preview, made on this device (a JPEG), and the photo's own width and height. */
export interface ImportPreview {
  thumb: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}

/** What Google's details say about a photo, if they're there and readable. */
async function readSidecar(item: ImportItem): Promise<SidecarDetails> {
  if (!item.sidecar) return {};
  try {
    return sidecarDetails(await item.sidecar.read());
  } catch {
    return {};
  }
}

/**
 * What the vault stores for an imported photo, once its preview is made: when it was taken
 * (the photo's own EXIF date first, then the export's records, then the file's date), and
 * whether it was a favorite. The same on the web and on a phone.
 */
export async function importedPhoto(
  item: ImportItem,
  original: Uint8Array<ArrayBuffer>,
  preview: ImportPreview,
  now: number = Date.now(),
): Promise<NewPhoto> {
  const sidecar = await readSidecar(item);
  const fallback = item.takenAt ?? sidecar.takenAt ?? item.source.lastModified ?? 0;
  const photo: NewPhoto = {
    thumb: preview.thumb,
    full: original,
    type: item.type,
    width: preview.width,
    height: preview.height,
    takenAt: photoTakenAt(original, fallback, now),
  };
  if (item.favorite ?? sidecar.favorite) photo.favorite = true;
  return photo;
}
