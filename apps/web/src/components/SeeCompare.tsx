import { useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';

import { Icon } from './Icon';
import { landscapeDataUri, noiseDataUri, storedName } from '../mock/art';
import type { Palette } from '../mock/art';

import './see-compare.css';

/** Where the divider starts. The stylesheet draws this default, so prerendered HTML needs no inline style. */
const START = 50;

const tiles = (
  [
    [131, 'sunset', '2.4 MB'],
    [137, 'ocean', '3.1 MB'],
    [139, 'forest', '1.8 MB'],
    [149, 'golden', '4.0 MB'],
    [151, 'dawn', '2.7 MB'],
    [157, 'dusk', '3.4 MB'],
  ] as const satisfies readonly (readonly [number, Palette, string])[]
).map(([seed, palette, size]) => ({
  photo: landscapeDataUri({ seed, palette, width: 240, height: 240 }),
  noise: noiseDataUri(seed, 6),
  name: storedName(seed),
  size,
}));

/** Clamps a pointer position over the picture to a whole percentage. */
export function percentAt(clientX: number, left: number, width: number): number {
  if (width <= 0) return START;
  return Math.round(Math.min(100, Math.max(0, ((clientX - left) / width) * 100)));
}

/**
 * "What you see / what we store": the same photos, and how they look to Arcafold's server.
 * Drag across the picture (touch scrolls the page vertically as usual) or use the slider.
 */
export function SeeCompare() {
  const [position, setPosition] = useState(START);
  const moved = position !== START;

  function follow(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setPosition(percentAt(event.clientX, box.left, box.width));
  }

  return (
    <div className="compare">
      <div
        className="compare__view"
        role="img"
        aria-label="On the left, your photos as you see them. On the right, the same photos as Arcafold stores them: scrambled files with random names."
        style={moved ? ({ '--pos': `${String(position)}%` } as CSSProperties) : undefined}
        onPointerDown={(event) => {
          if (event.pointerType === 'mouse' && event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          follow(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) follow(event);
        }}
      >
        <ul className="compare__grid compare__grid--ours">
          {tiles.map((tile) => (
            <li key={tile.name}>
              <img src={tile.noise} alt="" />
              <span className="compare__name">
                {tile.name}
                <span className="compare__size"> · {tile.size}</span>
              </span>
            </li>
          ))}
        </ul>
        <ul className="compare__grid compare__grid--yours">
          {tiles.map((tile) => (
            <li key={tile.name}>
              <img src={tile.photo} alt="" />
            </li>
          ))}
        </ul>
        <span className="compare__tag compare__tag--yours">What you see</span>
        <span className="compare__tag compare__tag--ours">What we store</span>
        <span className="compare__handle">
          <Icon name="chevron-left" size={16} />
          <Icon name="chevron-right" size={16} />
        </span>
      </div>
      <label className="compare__control">
        <span>Slide to compare</span>
        <input
          type="range"
          min={0}
          max={100}
          value={position}
          aria-valuetext={`${String(position)}% shown as you see it`}
          onChange={(event) => {
            setPosition(Number(event.target.value));
          }}
        />
      </label>
    </div>
  );
}
