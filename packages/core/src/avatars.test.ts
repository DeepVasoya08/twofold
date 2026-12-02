import { describe, expect, it } from 'vitest';

import {
  AVATAR_GALLERY,
  BUILT_IN_AVATARS,
  MAX_AVATAR_ID_LENGTH,
  boxPath,
  findAvatar,
  shuffleAvatars,
} from './avatars';
import type { AvatarShape } from './avatars';
import { contrastRatio } from './contrast';

/** The farthest any part of a shape reaches from the tile's centre (ignoring rotation's gain). */
function reach(shape: AvatarShape): number {
  if (shape.kind === 'circle') return Math.hypot(shape.cx - 12, shape.cy - 12) + shape.r;
  const corners = [
    [shape.x, shape.y],
    [shape.x + shape.w, shape.y],
    [shape.x, shape.y + shape.h],
    [shape.x + shape.w, shape.y + shape.h],
  ] as const;
  const cx = shape.x + shape.w / 2;
  const cy = shape.y + shape.h / 2;
  const turn = ((shape.rotate ?? 0) * Math.PI) / 180;
  return Math.max(
    ...corners.map(([x, y]) => {
      const rx = cx + (x - cx) * Math.cos(turn) - (y - cy) * Math.sin(turn);
      const ry = cy + (x - cx) * Math.sin(turn) + (y - cy) * Math.cos(turn);
      // A rounded corner pulls in; a square one at the corner point is the worst case.
      return Math.hypot(rx - 12, ry - 12);
    }),
  );
}

describe('BUILT_IN_AVATARS', () => {
  it('has a good choice, each with a unique, short, plain id', () => {
    expect(BUILT_IN_AVATARS.length).toBeGreaterThanOrEqual(30);
    const ids = BUILT_IN_AVATARS.map((avatar) => avatar.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z]+-[a-z]+$/);
      expect(id.length).toBeLessThanOrEqual(MAX_AVATAR_ID_LENGTH);
    }
  });

  it('keeps every motif easy to see on its tile', () => {
    for (const { tone, label } of BUILT_IN_AVATARS) {
      expect(contrastRatio(tone.background, tone.ink), label).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps every motif inside its round tile, with a margin', () => {
    for (const avatar of BUILT_IN_AVATARS) {
      for (const shape of avatar.shapes) {
        // Rounded shapes sit well inside; square corners may reach a little further.
        expect(reach(shape), avatar.label).toBeLessThanOrEqual(11);
      }
    }
  });

  it('gives each label once, so screen readers can tell them apart', () => {
    const labels = BUILT_IN_AVATARS.map((avatar) => avatar.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('AVATAR_GALLERY', () => {
  it('shows every avatar once, without one motif twice in a row', () => {
    expect(new Set(AVATAR_GALLERY)).toEqual(new Set(BUILT_IN_AVATARS));
    expect(AVATAR_GALLERY).toHaveLength(BUILT_IN_AVATARS.length);
    AVATAR_GALLERY.slice(1).forEach((avatar, i) => {
      expect(avatar.shapes).not.toBe(AVATAR_GALLERY[i]?.shapes);
    });
  });
});

describe('findAvatar', () => {
  it('finds a known avatar by id', () => {
    const first = BUILT_IN_AVATARS[0];
    expect(first && findAvatar(first.id)).toBe(first);
  });

  it('finds nothing for a missing, unknown or oversized id', () => {
    expect(findAvatar(null)).toBeNull();
    expect(findAvatar(undefined)).toBeNull();
    expect(findAvatar('')).toBeNull();
    expect(findAvatar('arch-chartreuse')).toBeNull();
    expect(findAvatar('constructor')).toBeNull();
    expect(findAvatar('a'.repeat(MAX_AVATAR_ID_LENGTH + 1))).toBeNull();
  });
});

describe('shuffleAvatars', () => {
  it('returns the same avatars in a new order, leaving the input alone', () => {
    const before = [...BUILT_IN_AVATARS];
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const shuffled = shuffleAvatars(BUILT_IN_AVATARS, random);
    expect(BUILT_IN_AVATARS).toEqual(before);
    expect(shuffled).toHaveLength(before.length);
    expect(new Set(shuffled)).toEqual(new Set(before));
    expect(shuffled.map((avatar) => avatar.id)).not.toEqual(before.map((avatar) => avatar.id));
  });
});

describe('boxPath', () => {
  it('draws a plain rectangle with no arcs', () => {
    expect(boxPath({ kind: 'box', x: 1, y: 2, w: 10, h: 4, radii: [0, 0, 0, 0] })).toBe(
      'M1 2H11V6H1V2Z',
    );
  });

  it('rounds each corner by its own radius, scaled down when two would overlap', () => {
    const arch = boxPath({ kind: 'box', x: 0, y: 0, w: 10, h: 14, radii: [5, 5, 1, 1] });
    expect(arch).toBe('M5 0H5A5 5 0 0 1 10 5V13A1 1 0 0 1 9 14H1A1 1 0 0 1 0 13V5A5 5 0 0 1 5 0Z');
    // 8 + 8 across a side 10 wide: every radius shrinks by 10/16, as CSS does.
    const squeezed = boxPath({ kind: 'box', x: 0, y: 0, w: 10, h: 10, radii: [8, 8, 8, 8] });
    expect(squeezed).toContain('A5 5');
  });

  it('draws an outline inside the box’s edge', () => {
    const outline = boxPath({
      kind: 'box',
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      radii: [0, 0, 0, 0],
      stroke: 2,
    });
    expect(outline).toBe('M1 1H9V9H1V1Z');
  });
});
