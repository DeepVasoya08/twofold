import { isExportFile } from '@arcafold/core/import/plan';
import type { ImportSource } from '@arcafold/core/import/takeout';
import { ZipError, listZip, readZipEntry } from '@arcafold/core/zip/reader';
import type { ZipArchive } from '@arcafold/core/zip/reader';

/**
 * Turns the files picked on the phone (Google Takeout zips, the zips of an iCloud Photos
 * copy, or photos on their own) into the files of an export, without reading any photo yet.
 * A zip is read where it is, a range at a time: it's never copied, and each photo is undone
 * and checked natively (see PhotoPicker's rangeAsync and unpackAsync).
 */

/** A file picked with Android's file picker. */
export interface PickedExportFile {
  uri: string;
  name: string;
  type: string;
  size: number;
  /** When it was last changed, in ms; 0 when Android doesn't say. */
  modified: number;
}

/** What reads picked files: PhotoPicker. */
export interface ExportReader {
  readAsync: (uri: string) => Promise<ArrayBuffer>;
  sizeAsync: (uri: string) => Promise<number>;
  rangeAsync: (uri: string, start: number, end: number) => Promise<ArrayBuffer>;
  unpackAsync: (
    uri: string,
    start: number,
    end: number,
    method: number,
    size: number,
    crc: number,
  ) => Promise<ArrayBuffer>;
}

export function isZipFile(file: Pick<PickedExportFile, 'name' | 'type'>): boolean {
  return (
    file.name.toLowerCase().endsWith('.zip') ||
    file.type === 'application/zip' ||
    file.type === 'application/x-zip-compressed'
  );
}

/** A picked zip, read in place. */
export function pickedArchive(uri: string, size: number, reader: ExportReader): ZipArchive {
  return {
    size,
    read: async (start, end) => new Uint8Array(await reader.rangeAsync(uri, start, end)),
    unpack: async (start, end, entry) =>
      new Uint8Array(
        await reader.unpackAsync(uri, start, end, entry.method, entry.size, entry.crc),
      ),
    checks: true,
  };
}

/** The files inside one picked zip. Throws ZipError, naming the zip, if it can't be read. */
async function zipSources(file: PickedExportFile, reader: ExportReader): Promise<ImportSource[]> {
  const size = await reader.sizeAsync(file.uri);
  const archive = pickedArchive(file.uri, size, reader);
  let entries;
  try {
    entries = await listZip(archive);
  } catch (error) {
    if (error instanceof ZipError) throw new ZipError(`${file.name}: ${error.message}`);
    throw error;
  }
  return entries
    .filter((entry) => isExportFile(entry.name))
    .map((entry) => ({
      path: entry.name,
      size: entry.size,
      read: () => readZipEntry(archive, entry),
    }));
}

/** Everything picked: zips are opened, other files taken as they are. */
export async function exportSources(
  files: readonly PickedExportFile[],
  reader: ExportReader,
): Promise<ImportSource[]> {
  const zips = files.filter(isZipFile);
  const opened = await Promise.all(zips.map((zip) => zipSources(zip, reader)));
  const loose = files
    .filter((file) => !isZipFile(file) && isExportFile(file.name))
    .map((file) => {
      const source: ImportSource = {
        path: file.name,
        size: file.size,
        read: async () => new Uint8Array(await reader.readAsync(file.uri)),
      };
      if (file.modified > 0) source.lastModified = file.modified;
      return source;
    });
  return [...opened.flat(), ...loose];
}
