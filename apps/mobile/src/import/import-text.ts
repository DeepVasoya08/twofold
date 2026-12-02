import { formatBytes } from '@arcafold/core/format-bytes';
import { importHandled } from '@arcafold/core/import/importer';
import type { ImporterState } from '@arcafold/core/import/importer';
import type { YearGroup } from '@arcafold/core/import/selection';

/** Wording for the phone's Import photos screen, the same as the web's where it can be. */

/** "1 photo", "1,204 photos". */
export function count(n: number, noun: string): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? noun : `${noun}s`}`;
}

/** What was found in the export, and what will be left out. */
export function foundText({
  photos,
  albums,
  videos,
  hidden,
}: {
  photos: number;
  albums: number;
  videos: number;
  hidden: number;
}): string {
  let text = `Found ${count(photos, 'photo')}`;
  if (albums > 0) text += ` in ${count(albums, 'album')}`;
  text += '.';
  if (videos > 0) {
    text += ` ${count(videos, 'video')} will be skipped, as Arcafold can’t store videos yet.`;
  }
  if (hidden > 0) {
    text += ` ${count(hidden, 'hidden photo')} will be left out. To bring ${hidden === 1 ? 'it' : 'them'} in, open your private space and import there.`;
  }
  return text;
}

/** A year's name in the list, or what its photos without a year are called. */
export function yearLabel(group: YearGroup, groups: number): string {
  if (group.year !== null) return String(group.year);
  return groups === 1 ? 'All photos' : 'Year not known yet';
}

/** A year's photos and about what they take up. */
export function yearDetail(group: YearGroup): string {
  return `${count(group.count, 'photo')} · ${formatBytes(group.bytes)}`;
}

/** Whether the picked years fit in the space left, and the albums that will be made. */
export function fitText(picked: number, free: number, albums: number): string {
  if (picked > free) {
    return `That’s about ${formatBytes(picked)}, more than the ${formatBytes(free)} you have free. Pick fewer years.`;
  }
  const fits = `About ${formatBytes(picked)} of the ${formatBytes(free)} you have free.`;
  return albums > 0 ? `${fits} ${count(albums, 'album')} will be made too.` : fits;
}

/** How far a running import has got. */
export function progressText(state: ImporterState): string {
  const handled = importHandled(state);
  return `${handled.toLocaleString('en-US')} of ${count(state.total, 'photo')}${state.stopped ? ', stopping…' : ''}`;
}

/** How far through it is, 0 to 100. */
export function progressPercent(state: ImporterState): number {
  if (state.total === 0) return 0;
  const handled = importHandled(state);
  return Math.min(100, Math.round((handled / state.total) * 100));
}

/** How a finished (or stopped) import went. */
export function finishedText(state: ImporterState): string {
  let text = state.stopped ? 'Import stopped. ' : 'Import finished. ';
  text += `${count(state.imported, 'photo')} imported`;
  if (state.restored > 0) {
    text += `, ${state.restored.toLocaleString('en-US')} brought back from Recently deleted`;
  }
  if (state.already > 0) text += `, ${state.already.toLocaleString('en-US')} already here`;
  return `${text}.`;
}

/** Why nothing could be imported from what was picked. */
export function nothingFound(videos: number): string {
  return videos > 0
    ? 'This export only has videos, which Arcafold can’t store yet.'
    : 'No photos were found. Choose every zip of your export.';
}
