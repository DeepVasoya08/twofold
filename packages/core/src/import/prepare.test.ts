import { describe, expect, it } from 'vitest';

import { importedPhoto } from './prepare';
import type { ImportItem } from './takeout';

const encoder = new TextEncoder();
const NOW = Date.UTC(2026, 11, 1);
const preview = { thumb: new Uint8Array([1, 2, 3]), width: 4000, height: 3000 };
/** Bytes with no EXIF date in them, so the export's records decide. */
const original = encoder.encode('no exif here');

function item(extra: Partial<ImportItem> = {}): ImportItem {
  return {
    name: 'a.jpg',
    size: original.length,
    type: 'image/jpeg',
    year: 2019,
    albums: [],
    source: { path: 'a.jpg', size: original.length, read: () => Promise.resolve(original) },
    ...extra,
  };
}

const sidecar = (json: string) => ({
  path: 'a.jpg.json',
  size: json.length,
  read: () => Promise.resolve(encoder.encode(json)),
});

describe('importedPhoto', () => {
  it('keeps the preview, the original and its type', async () => {
    const photo = await importedPhoto(item(), original, preview, NOW);
    expect(photo).toMatchObject({ thumb: preview.thumb, full: original, type: 'image/jpeg' });
    expect(photo).toMatchObject({ width: 4000, height: 3000 });
    expect(photo.favorite).toBeUndefined();
  });

  it('dates it from the export’s records, then Google’s details, then the file', async () => {
    const taken = Date.UTC(2019, 4, 3);
    const fromItem = await importedPhoto(item({ takenAt: taken }), original, preview, NOW);
    expect(fromItem.takenAt).toBe(new Date(taken).toISOString());

    const json = `{"photoTakenTime":{"timestamp":"${String(taken / 1000)}"},"favorited":true}`;
    const fromSidecar = await importedPhoto(
      item({ sidecar: sidecar(json) }),
      original,
      preview,
      NOW,
    );
    expect(fromSidecar.takenAt).toBe(new Date(taken).toISOString());
    expect(fromSidecar.favorite).toBe(true);

    const fromFile = await importedPhoto(
      item({
        source: {
          path: 'a.jpg',
          size: 1,
          lastModified: taken,
          read: () => Promise.resolve(original),
        },
      }),
      original,
      preview,
      NOW,
    );
    expect(fromFile.takenAt).toBe(new Date(taken).toISOString());
  });

  it('carries a favorite over, and shrugs off details it can’t read', async () => {
    const broken = { ...sidecar('{}'), read: () => Promise.reject(new Error('gone')) };
    const photo = await importedPhoto(
      item({ favorite: true, sidecar: broken }),
      original,
      preview,
      NOW,
    );
    expect(photo.favorite).toBe(true);
    expect(photo.takenAt).toBe(new Date(NOW).toISOString());
  });
});
