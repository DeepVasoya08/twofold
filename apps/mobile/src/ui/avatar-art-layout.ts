import { fittedRadii } from '@arcafold/core/avatars';
import type { AvatarShape, BuiltInAvatar } from '@arcafold/core/avatars';

/** One shape of an avatar as a plain view's style, in points. */
export interface ShapeStyle {
  position: 'absolute';
  left: number;
  top: number;
  width: number;
  height: number;
  borderTopLeftRadius: number;
  borderTopRightRadius: number;
  borderBottomRightRadius: number;
  borderBottomLeftRadius: number;
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  transform?: { rotate: string }[];
}

/**
 * Lays a built-in avatar's shapes out as views `size` points across, so the phone draws it
 * with no image and no drawing library. Views round and turn about their own centre, as the
 * shapes are defined, and an outline's border sits inside its box like the web's stroke.
 */
export function avatarShapeStyles(avatar: BuiltInAvatar, size: number): ShapeStyle[] {
  const k = size / 24;
  const at = (n: number) => Math.round(n * k * 100) / 100;
  return avatar.shapes.map((shape) => styleOf(shape, avatar.tone.ink, at));
}

function styleOf(shape: AvatarShape, ink: string, at: (n: number) => number): ShapeStyle {
  const paint =
    shape.stroke === undefined
      ? { backgroundColor: ink }
      : { borderColor: ink, borderWidth: at(shape.stroke) };
  if (shape.kind === 'circle') {
    const r = at(shape.r);
    return {
      position: 'absolute',
      left: at(shape.cx - shape.r),
      top: at(shape.cy - shape.r),
      width: r * 2,
      height: r * 2,
      borderTopLeftRadius: r,
      borderTopRightRadius: r,
      borderBottomRightRadius: r,
      borderBottomLeftRadius: r,
      ...paint,
    };
  }
  // A view's border radius is its outer edge, so an outline takes the box's own radii.
  const [tl, tr, br, bl] = fittedRadii({ ...shape, stroke: 0 });
  return {
    position: 'absolute',
    left: at(shape.x),
    top: at(shape.y),
    width: at(shape.w),
    height: at(shape.h),
    borderTopLeftRadius: at(tl),
    borderTopRightRadius: at(tr),
    borderBottomRightRadius: at(br),
    borderBottomLeftRadius: at(bl),
    ...paint,
    ...(shape.rotate ? { transform: [{ rotate: `${String(shape.rotate)}deg` }] } : {}),
  };
}
