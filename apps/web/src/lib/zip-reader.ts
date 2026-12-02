import {
  ZIP_ENTRY_MAX_BYTES,
  ZipError,
  listZip as listArchive,
  readZipEntry as readArchiveEntry,
} from '@arcafold/core/zip/reader';
import type { ZipArchive, ZipFileEntry } from '@arcafold/core/zip/reader';

/**
 * Reads files out of a zip File in the browser (see @arcafold/core/zip/reader): ranges are
 * sliced from the File on disk, and deflate is undone by the browser's own
 * DecompressionStream.
 */

export { ZIP_ENTRY_MAX_BYTES, ZipError };
export type { ZipFileEntry };

/** Collects a stream's chunks, giving up once there are more than `limit` bytes. */
async function collect(
  stream: ReadableStream<Uint8Array>,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new ZipError('This zip file is damaged.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/** A File (or any Blob) as a zip archive. */
export function blobArchive(file: Blob): ZipArchive {
  return {
    size: file.size,
    read: async (start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer()),
    unpack: async (start, end, entry) => {
      const raw = file.slice(start, end);
      if (entry.method === 0) return new Uint8Array(await raw.arrayBuffer());
      return collect(raw.stream().pipeThrough(new DecompressionStream('deflate-raw')), entry.size);
    },
  };
}

/** Lists the files in a zip (folders are left out). Throws ZipError if it can't be read. */
export function listZip(file: Blob): Promise<ZipFileEntry[]> {
  return listArchive(blobArchive(file));
}

/**
 * Reads one file out of the zip, in memory, and checks it. Throws ZipError if it is
 * encrypted, compressed in a way that isn't supported, too big, or damaged.
 */
export function readZipEntry(
  file: Blob,
  entry: ZipFileEntry,
  maxBytes: number = ZIP_ENTRY_MAX_BYTES,
): Promise<Uint8Array<ArrayBuffer>> {
  return readArchiveEntry(blobArchive(file), entry, maxBytes);
}
