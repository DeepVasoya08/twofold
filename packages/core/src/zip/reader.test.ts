import { describe, expect, it } from 'vitest';

import { crc32 } from './crc32';
import { ZipError, listZip, readZipEntry } from './reader';
import type { ZipArchive } from './reader';

const encoder = new TextEncoder();

/** A zip of stored files, with the CRC-32s given (or the right ones). */
function storedZip(files: { name: string; data: Uint8Array; crc?: number }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = file.crc ?? crc32(file.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, file.data.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, file.data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, file.data.length, true);
    entry.setUint32(24, file.data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + file.data.length;
  }
  const centralSize = central.reduce((total, part) => total + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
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

/** An archive held in memory; `unpack` is the stored data unless replaced. */
function memoryArchive(bytes: Uint8Array, overrides: Partial<ZipArchive> = {}): ZipArchive {
  return {
    size: bytes.length,
    read: (start, end) => Promise.resolve(bytes.slice(start, end)),
    unpack: (start, end) => Promise.resolve(bytes.slice(start, end)),
    ...overrides,
  };
}

describe('zip reader over any archive', () => {
  const photo = encoder.encode('not really a jpeg');

  it('lists and reads files through the archive’s own read and unpack', async () => {
    const archive = memoryArchive(storedZip([{ name: 'Takeout/a.jpg', data: photo }]));
    const [entry] = await listZip(archive);
    expect(entry?.name).toBe('Takeout/a.jpg');
    if (!entry) throw new Error('no entry');
    expect(await readZipEntry(archive, entry)).toEqual(photo);
  });

  it('turns away a file whose CRC-32 doesn’t match', async () => {
    const archive = memoryArchive(storedZip([{ name: 'a.jpg', data: photo, crc: 1234 }]));
    const [entry] = await listZip(archive);
    if (!entry) throw new Error('no entry');
    await expect(readZipEntry(archive, entry)).rejects.toThrow(ZipError);
  });

  it('leaves the CRC-32 to an archive that checks it itself', async () => {
    const archive = memoryArchive(storedZip([{ name: 'a.jpg', data: photo, crc: 1234 }]), {
      checks: true,
    });
    const [entry] = await listZip(archive);
    if (!entry) throw new Error('no entry');
    expect(await readZipEntry(archive, entry)).toEqual(photo);
  });

  it('turns away data of the wrong size, even from an archive that checks', async () => {
    const bytes = storedZip([{ name: 'a.jpg', data: photo }]);
    const archive = memoryArchive(bytes, {
      checks: true,
      unpack: () => Promise.resolve(new Uint8Array(3)),
    });
    const [entry] = await listZip(archive);
    if (!entry) throw new Error('no entry');
    await expect(readZipEntry(archive, entry)).rejects.toThrow('This zip file is damaged.');
  });

  it('says a file is damaged when the platform can’t unpack it', async () => {
    const archive = memoryArchive(storedZip([{ name: 'a.jpg', data: photo }]), {
      unpack: () => Promise.reject(new Error('inflate failed')),
    });
    const [entry] = await listZip(archive);
    if (!entry) throw new Error('no entry');
    await expect(readZipEntry(archive, entry)).rejects.toThrow('This zip file is damaged.');
  });

  it('turns away an archive that reads short', async () => {
    const bytes = storedZip([{ name: 'a.jpg', data: photo }]);
    const archive = memoryArchive(bytes, {
      read: (start, end) => Promise.resolve(bytes.slice(start, Math.max(start, end - 1))),
    });
    await expect(listZip(archive)).rejects.toThrow(ZipError);
  });
});
