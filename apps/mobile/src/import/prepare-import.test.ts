import { describe, expect, it, vi } from 'vitest';

import type { ImportItem } from '@arcafold/core/import/takeout';

import { prepareImport } from './prepare-import';
import type { MemoryPreviews } from './prepare-import';

const original = new TextEncoder().encode('photo bytes');

const item: ImportItem = {
  name: 'a.jpg',
  size: original.length,
  type: 'image/jpeg',
  year: 2020,
  albums: [],
  takenAt: Date.UTC(2020, 1, 2),
  source: { path: 'a.jpg', size: original.length, read: () => Promise.resolve(original) },
};

function images(preview: MemoryPreviews['previewAsync']) {
  return { put: vi.fn(() => 'memory:1'), release: vi.fn(), previewAsync: vi.fn(preview) };
}

describe('prepareImport', () => {
  it('makes the preview natively, then lets go of the copy', async () => {
    const native = images(() =>
      Promise.resolve({ thumb: new Uint8Array([9, 9]).buffer, width: 30, height: 20 }),
    );
    const photo = await prepareImport(item, original, native);
    expect(native.put).toHaveBeenCalledWith(original);
    expect(native.previewAsync).toHaveBeenCalledWith('memory:1', 640, 82);
    expect(native.release).toHaveBeenCalledWith('memory:1');
    expect(photo).toMatchObject({ width: 30, height: 20, full: original, type: 'image/jpeg' });
    expect(photo.thumb).toEqual(new Uint8Array([9, 9]));
    expect(photo.takenAt).toBe(new Date(Date.UTC(2020, 1, 2)).toISOString());
  });

  it('says so when the picture can’t be read, and still lets go of the copy', async () => {
    const native = images(() => Promise.reject(new Error('decode failed')));
    await expect(prepareImport(item, original, native)).rejects.toThrow(
      'Arcafold can’t read this image.',
    );
    expect(native.release).toHaveBeenCalledWith('memory:1');
  });
});
