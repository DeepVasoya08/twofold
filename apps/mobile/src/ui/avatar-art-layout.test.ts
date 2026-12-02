import { describe, expect, it } from 'vitest';

import { BUILT_IN_AVATARS, findAvatar } from '@arcafold/core/avatars';

import { avatarShapeStyles } from './avatar-art-layout';

const avatar = (id: string) => {
  const found = findAvatar(id);
  if (!found) throw new Error(`no avatar ${id}`);
  return found;
};

describe('avatarShapeStyles', () => {
  it('scales the 24-unit design to the size asked for', () => {
    const [arch] = avatarShapeStyles(avatar('arch-cobalt'), 48);
    expect(arch).toMatchObject({ left: 14, top: 10, width: 20, height: 28 });
    expect(arch).toMatchObject({ borderTopLeftRadius: 10, borderBottomRightRadius: 3 });
    expect(arch.backgroundColor).toBe('#e7eafe');
  });

  it('draws a ring as a bordered circle whose outer edge is its radius', () => {
    const [ring] = avatarShapeStyles(avatar('rings-sage'), 24);
    expect(ring).toMatchObject({ left: 5.5, top: 5.5, width: 13, height: 13, borderWidth: 2 });
    expect(ring.backgroundColor).toBeUndefined();
  });

  it('turns rotated shapes, and keeps radii that would overlap in proportion', () => {
    const [diamond] = avatarShapeStyles(avatar('diamond-amber'), 24);
    expect(diamond.transform).toEqual([{ rotate: '45deg' }]);
    const [leaf] = avatarShapeStyles(avatar('leaf-rose'), 24);
    expect(leaf.borderTopLeftRadius + leaf.borderTopRightRadius).toBeLessThanOrEqual(11);
  });

  it('lays out every avatar inside its tile', () => {
    for (const each of BUILT_IN_AVATARS) {
      for (const style of avatarShapeStyles(each, 100)) {
        expect(style.left).toBeGreaterThanOrEqual(0);
        expect(style.top).toBeGreaterThanOrEqual(0);
        expect(style.left + style.width).toBeLessThanOrEqual(100);
        expect(style.top + style.height).toBeLessThanOrEqual(100);
      }
    }
  });
});
