import { describe, expect, it } from 'vitest';

import {
  DEFAULT_COLUMNS,
  MAX_COLUMNS,
  MIN_COLUMNS,
  PINCH_STEP,
  clampColumns,
  pinchColumns,
  pinchGive,
  spread,
  uncroppedRow,
  viewForColumns,
} from './grid-zoom';

describe('pinchColumns', () => {
  it('fits fewer across when the fingers spread a full step', () => {
    expect(pinchColumns(4, PINCH_STEP)).toBe(3);
    expect(pinchColumns(4, 2)).toBe(3);
  });

  it('fits more across when the fingers close a full step', () => {
    expect(pinchColumns(4, 1 / PINCH_STEP)).toBe(5);
    expect(pinchColumns(4, 0.3)).toBe(5);
  });

  it('stays put for a small wobble', () => {
    expect(pinchColumns(4, 1.1)).toBe(4);
    expect(pinchColumns(4, 0.9)).toBe(4);
  });

  it('stops at two and seven across', () => {
    expect(pinchColumns(MIN_COLUMNS, 3)).toBe(MIN_COLUMNS);
    expect(pinchColumns(MAX_COLUMNS, 0.2)).toBe(MAX_COLUMNS);
  });

  it('ignores a broken reading', () => {
    expect(pinchColumns(4, Number.NaN)).toBe(4);
    expect(pinchColumns(4, 0)).toBe(4);
    expect(pinchColumns(4, Number.POSITIVE_INFINITY)).toBe(4);
  });
});

describe('clampColumns', () => {
  it('rounds into the range, and falls back when unreadable', () => {
    expect(clampColumns(0)).toBe(MIN_COLUMNS);
    expect(clampColumns(99)).toBe(MAX_COLUMNS);
    expect(clampColumns(4.6)).toBe(5);
    expect(clampColumns(Number.NaN)).toBe(DEFAULT_COLUMNS);
  });
});

describe('viewForColumns', () => {
  it('ticks the closer square view, and leaves uncropped alone', () => {
    expect(viewForColumns('grid', 2)).toBe('grid');
    expect(viewForColumns('grid', 5)).toBe('grid');
    expect(viewForColumns('grid', 6)).toBe('compact');
    expect(viewForColumns('compact', 3)).toBe('grid');
    expect(viewForColumns('uncropped', 7)).toBe('uncropped');
  });
});

describe('uncroppedRow', () => {
  it('aims for one and a half squares', () => {
    expect(uncroppedRow(400, 4)).toBe(150);
    expect(uncroppedRow(400, 2)).toBe(300);
  });
});

describe('pinchGive', () => {
  it('follows the fingers a little, never far', () => {
    expect(pinchGive(1)).toBe(1);
    expect(pinchGive(1.1)).toBeCloseTo(1.03);
    expect(pinchGive(5)).toBe(1.06);
    expect(pinchGive(0.1)).toBe(0.94);
    expect(pinchGive(Number.NaN)).toBe(1);
  });
});

describe('spread', () => {
  it('measures between two fingers, and is 0 with one', () => {
    expect(
      spread([
        { pageX: 0, pageY: 0 },
        { pageX: 30, pageY: 40 },
      ]),
    ).toBe(50);
    expect(spread([{ pageX: 1, pageY: 1 }])).toBe(0);
  });
});
