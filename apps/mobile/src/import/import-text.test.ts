import { describe, expect, it } from 'vitest';

import type { ImporterState } from '@arcafold/core/import/importer';

import {
  count,
  finishedText,
  fitText,
  foundText,
  nothingFound,
  progressPercent,
  progressText,
  yearDetail,
  yearLabel,
} from './import-text';

const MB = 1024 * 1024;

const state = (change: Partial<ImporterState>): ImporterState => ({
  phase: 'running',
  total: 10,
  imported: 0,
  already: 0,
  restored: 0,
  failures: [],
  stopped: false,
  ...change,
});

describe('import wording', () => {
  it('counts', () => {
    expect(count(1, 'photo')).toBe('1 photo');
    expect(count(1204, 'photo')).toBe('1,204 photos');
  });

  it('says what was found and what is left out', () => {
    expect(foundText({ photos: 3, albums: 0, videos: 0, hidden: 0 })).toBe('Found 3 photos.');
    expect(foundText({ photos: 3, albums: 2, videos: 1, hidden: 1 })).toBe(
      'Found 3 photos in 2 albums. 1 video will be skipped, as Arcafold can’t store videos yet. 1 hidden photo will be left out. To bring it in, open your private space and import there.',
    );
  });

  it('names years, and photos without one', () => {
    const group = { year: 2019, count: 2, bytes: 3 * MB };
    expect(yearLabel(group, 2)).toBe('2019');
    expect(yearLabel({ ...group, year: null }, 1)).toBe('All photos');
    expect(yearLabel({ ...group, year: null }, 3)).toBe('Year not known yet');
    expect(yearDetail(group)).toBe('2 photos · 3 MB');
  });

  it('says whether the picked years fit', () => {
    expect(fitText(2 * MB, 10 * MB, 0)).toBe('About 2 MB of the 10 MB you have free.');
    expect(fitText(2 * MB, 10 * MB, 1)).toBe(
      'About 2 MB of the 10 MB you have free. 1 album will be made too.',
    );
    expect(fitText(20 * MB, 10 * MB, 1)).toBe(
      'That’s about 20 MB, more than the 10 MB you have free. Pick fewer years.',
    );
  });

  it('follows an import to the end', () => {
    const going = state({ imported: 3, already: 1, failures: [{ name: 'a.jpg', error: 'x' }] });
    expect(progressText(going)).toBe('5 of 10 photos');
    expect(progressPercent(going)).toBe(50);
    expect(progressPercent(state({ total: 0 }))).toBe(0);
    expect(progressText({ ...going, stopped: true })).toBe('5 of 10 photos, stopping…');
    expect(finishedText(state({ phase: 'done', imported: 8, already: 2 }))).toBe(
      'Import finished. 8 photos imported, 2 already here.',
    );
    expect(finishedText(state({ phase: 'done', imported: 2, restored: 3, already: 1 }))).toBe(
      'Import finished. 2 photos imported, 3 brought back from Recently deleted, 1 already here.',
    );
    expect(progressText(state({ restored: 4 }))).toBe('4 of 10 photos');
    expect(finishedText(state({ phase: 'done', imported: 1, stopped: true }))).toBe(
      'Import stopped. 1 photo imported.',
    );
  });

  it('explains an export with nothing to import', () => {
    expect(nothingFound(2)).toContain('only has videos');
    expect(nothingFound(0)).toContain('No photos were found');
  });
});
