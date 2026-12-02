import { describe, expect, it, vi } from 'vitest';

import { crc32 } from '@arcafold/core/zip/crc32';

import { exportSources, isZipFile } from './export-sources';
import type { ExportReader, PickedExportFile } from './export-sources';

const encoder = new TextEncoder();

/** A zip of stored files, as a Takeout export might hold them. */
function storedZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint32(14, crc32(file.data), true);
    local.setUint32(18, file.data.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, file.data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint32(16, crc32(file.data), true);
    entry.setUint32(20, file.data.length, true);
    entry.setUint32(24, file.data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + file.data.length;
  }
  const size = central.reduce((total, part) => total + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of all) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const buffer = (bytes: Uint8Array): ArrayBuffer => bytes.slice().buffer;

/** Files on the "phone", by uri; stored entries are "unpacked" by slicing. */
function fakeReader(files: Record<string, Uint8Array>) {
  const known = new Map(Object.entries(files));
  const file = (uri: string) => {
    const bytes = known.get(uri);
    if (!bytes) throw new Error(`no ${uri}`);
    return bytes;
  };
  const reader: ExportReader = {
    readAsync: vi.fn((uri: string) => Promise.resolve(buffer(file(uri)))),
    sizeAsync: (uri) => Promise.resolve(file(uri).length),
    rangeAsync: (uri, start, end) => Promise.resolve(buffer(file(uri).slice(start, end))),
    unpackAsync: vi.fn((uri: string, start: number, end: number) =>
      Promise.resolve(buffer(file(uri).slice(start, end))),
    ),
  };
  return reader;
}

const picked = (name: string, extra: Partial<PickedExportFile> = {}): PickedExportFile => ({
  uri: `content://${name}`,
  name,
  type: name.endsWith('.zip') ? 'application/zip' : 'image/jpeg',
  size: 10,
  modified: 0,
  ...extra,
});

describe('exportSources', () => {
  it('tells zips by name or type', () => {
    expect(isZipFile({ name: 'takeout-001.zip', type: 'application/octet-stream' })).toBe(true);
    expect(isZipFile({ name: 'export', type: 'application/zip' })).toBe(true);
    expect(isZipFile({ name: 'a.jpg', type: 'image/jpeg' })).toBe(false);
  });

  it('opens zips where they are and keeps only photos, videos and their details', async () => {
    const photo = encoder.encode('a photo');
    const zip = storedZip([
      { name: 'Takeout/Google Photos/Photos from 2019/a.jpg', data: photo },
      { name: 'Takeout/Google Photos/Photos from 2019/a.jpg.json', data: encoder.encode('{}') },
      { name: 'Takeout/archive_browser.html', data: encoder.encode('<html>') },
    ]);
    const reader = fakeReader({ 'content://takeout.zip': zip });
    const sources = await exportSources([picked('takeout.zip')], reader);
    expect(sources.map((source) => source.path)).toEqual([
      'Takeout/Google Photos/Photos from 2019/a.jpg',
      'Takeout/Google Photos/Photos from 2019/a.jpg.json',
    ]);
    // Nothing is read until the import gets to it, and then natively.
    expect(reader.unpackAsync).not.toHaveBeenCalled();
    expect(await sources[0]?.read()).toEqual(photo);
    expect(reader.unpackAsync).toHaveBeenCalledTimes(1);
  });

  it('takes photos picked on their own as they are, with their date', async () => {
    const reader = fakeReader({ 'content://a.jpg': encoder.encode('photo') });
    const sources = await exportSources(
      [picked('a.jpg', { modified: 1234 }), picked('notes.txt', { type: 'text/plain' })],
      reader,
    );
    expect(sources).toHaveLength(1);
    expect(sources[0]).toMatchObject({ path: 'a.jpg', size: 10, lastModified: 1234 });
    expect(await sources[0]?.read()).toEqual(encoder.encode('photo'));
  });

  it('names the zip that can’t be read', async () => {
    const reader = fakeReader({ 'content://broken.zip': encoder.encode('not a zip at all') });
    await expect(exportSources([picked('broken.zip')], reader)).rejects.toThrow(/^broken\.zip: /);
  });
});
