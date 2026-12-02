import { memo } from 'react';

import { boxPath } from '@arcafold/core/avatars';
import type { AvatarShape, BuiltInAvatar } from '@arcafold/core/avatars';

/**
 * One built-in avatar as a tiny inline SVG: a round tile and a few flat shapes, so it costs
 * no download and stays sharp at any size. Memoised, as the chooser draws dozens at once.
 */
export const AvatarArt = memo(function AvatarArt({ avatar }: { avatar: BuiltInAvatar }) {
  const { background, ink } = avatar.tone;
  return (
    <svg className="avatar-art" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="12" fill={background} />
      {avatar.shapes.map((shape, i) => (
        <Shape key={i} shape={shape} ink={ink} />
      ))}
    </svg>
  );
});

function Shape({ shape, ink }: { shape: AvatarShape; ink: string }) {
  const paint = shape.stroke
    ? { fill: 'none', stroke: ink, strokeWidth: shape.stroke }
    : { fill: ink };
  if (shape.kind === 'circle') {
    // `r` is the outer edge, so a ring's stroke is drawn inside it, as on the phone.
    return <circle cx={shape.cx} cy={shape.cy} r={shape.r - (shape.stroke ?? 0) / 2} {...paint} />;
  }
  const turn = shape.rotate
    ? `rotate(${String(shape.rotate)} ${String(shape.x + shape.w / 2)} ${String(shape.y + shape.h / 2)})`
    : undefined;
  return <path d={boxPath(shape)} transform={turn} {...paint} />;
}
