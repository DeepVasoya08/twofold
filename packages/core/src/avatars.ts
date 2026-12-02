/**
 * Arcafold's built-in avatars: for people who'd rather not use a photo of themselves. Each is
 * a simple motif on a round tile, drawn from a few flat shapes so both apps can draw it with
 * no image files and no drawing library: the web as a tiny inline SVG, the phone as plain
 * views. Shared by the web and phone apps.
 *
 * Shapes live in a 24 × 24 box whose centre is (12, 12); the tile is the circle that fills it.
 *
 * An avatar's id is saved (sealed, like a profile photo's key), so ids must never change or
 * be reused. Add new avatars at the end of a list rather than renaming one.
 */

/** A filled circle, or a ring `stroke` wide when that is set; `r` is always the outer edge. */
export interface CircleShape {
  kind: 'circle';
  cx: number;
  cy: number;
  r: number;
  stroke?: number;
}

/**
 * A rectangle with its own radius at each corner (top left, top right, bottom right, bottom
 * left), turned `rotate` degrees about its centre. Filled, or an outline `stroke` wide drawn
 * inside its edge when that is set.
 */
export interface BoxShape {
  kind: 'box';
  x: number;
  y: number;
  w: number;
  h: number;
  radii: readonly [number, number, number, number];
  rotate?: number;
  stroke?: number;
}

export type AvatarShape = CircleShape | BoxShape;

export interface AvatarTone {
  /** The tile. */
  background: string;
  /** The motif. */
  ink: string;
}

export interface BuiltInAvatar {
  /** Stable: saved as the choice. */
  id: string;
  /** Read out by screen readers, e.g. "Arch on cobalt". */
  label: string;
  shapes: readonly AvatarShape[];
  tone: AvatarTone;
}

const circle = (cx: number, cy: number, r: number, stroke?: number): CircleShape =>
  stroke === undefined ? { kind: 'circle', cx, cy, r } : { kind: 'circle', cx, cy, r, stroke };

const box = (
  x: number,
  y: number,
  w: number,
  h: number,
  radii: readonly [number, number, number, number] = [0, 0, 0, 0],
  extra: { rotate?: number; stroke?: number } = {},
): BoxShape => ({ kind: 'box', x, y, w, h, radii, ...extra });

/** A bar of the given length and thickness, centred `distance` from the middle at `angle`°. */
function ray(angle: number, distance: number, length: number, thickness: number): BoxShape {
  const radians = (angle * Math.PI) / 180;
  const cx = 12 + distance * Math.cos(radians);
  const cy = 12 + distance * Math.sin(radians);
  const round = thickness / 2;
  return box(cx - length / 2, cy - thickness / 2, length, thickness, [round, round, round, round], {
    rotate: angle,
  });
}

/** Dots spaced evenly on a circle, starting straight up. */
function ringOfDots(count: number, distance: number, r: number): CircleShape[] {
  return Array.from({ length: count }, (_, i) => {
    const radians = ((i / count) * 360 - 90) * (Math.PI / 180);
    return circle(12 + distance * Math.cos(radians), 12 + distance * Math.sin(radians), r);
  });
}

/** The motifs, in the order they first appear. Arches lead, as in the app's own design. */
const MOTIFS = [
  { name: 'Arch', id: 'arch', shapes: [box(7, 5, 10, 14, [5, 5, 1.5, 1.5])] },
  {
    name: 'Twin arches',
    id: 'twin',
    shapes: [box(4.5, 7, 6.5, 11, [3.25, 3.25, 1, 1]), box(13, 7, 6.5, 11, [3.25, 3.25, 1, 1])],
  },
  { name: 'Doorway', id: 'door', shapes: [box(7, 5, 10, 14, [5, 5, 1.5, 1.5], { stroke: 2.2 })] },
  {
    name: 'Figure',
    id: 'figure',
    shapes: [circle(12, 9, 3.2), box(5, 13, 14, 7, [7, 7, 1.5, 1.5])],
  },
  {
    name: 'Sun',
    id: 'sun',
    shapes: [
      circle(12, 12, 3.6),
      ...[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => ray(angle, 7, 3, 1.8)),
    ],
  },
  { name: 'Rings', id: 'rings', shapes: [circle(12, 12, 6.5, 2), circle(12, 12, 2.4)] },
  { name: 'Orbit', id: 'orbit', shapes: [circle(12, 12, 6, 1.8), circle(15.6, 8.4, 2.2)] },
  { name: 'Bloom', id: 'bloom', shapes: [circle(12, 12, 2.2), ...ringOfDots(6, 5.6, 2)] },
  {
    name: 'Leaf',
    id: 'leaf',
    shapes: [box(6.5, 6.5, 11, 11, [11, 0.8, 11, 0.8])],
  },
  {
    name: 'Diamond',
    id: 'diamond',
    shapes: [box(7.5, 7.5, 9, 9, [2, 2, 2, 2], { rotate: 45 })],
  },
  {
    name: 'Steps',
    id: 'steps',
    shapes: [
      box(5, 15, 14, 3, [1.5, 1.5, 1.5, 1.5]),
      box(7, 10.5, 10, 3, [1.5, 1.5, 1.5, 1.5]),
      box(9, 6, 6, 3, [1.5, 1.5, 1.5, 1.5]),
    ],
  },
  {
    name: 'Keyhole',
    id: 'keyhole',
    shapes: [circle(12, 9.5, 3.6), box(10.4, 11, 3.2, 7.5, [0.6, 0.6, 1.6, 1.6])],
  },
] as const satisfies readonly { name: string; id: string; shapes: readonly AvatarShape[] }[];

/**
 * Tile colours, in the Arch design's cobalt and ink with quieter partners. Every pair keeps
 * its motif easy to see (checked in the tests).
 */
const TONES = [
  { id: 'cobalt', name: 'cobalt', background: '#2f4bf0', ink: '#e7eafe' },
  { id: 'mist', name: 'mist', background: '#e7eafe', ink: '#2f4bf0' },
  { id: 'ink', name: 'ink', background: '#15171c', ink: '#ececea' },
  { id: 'sand', name: 'sand', background: '#efe4d2', ink: '#7a5426' },
  { id: 'clay', name: 'clay', background: '#c8603f', ink: '#fff1ea' },
  { id: 'sage', name: 'sage', background: '#cfe3d4', ink: '#245c40' },
  { id: 'plum', name: 'plum', background: '#6b4596', ink: '#f1e8fb' },
  { id: 'sky', name: 'sky', background: '#cde6f4', ink: '#1d5a80' },
  { id: 'rose', name: 'rose', background: '#f6d6de', ink: '#9b3352' },
  { id: 'amber', name: 'amber', background: '#f2b84b', ink: '#3d2a00' },
] as const satisfies readonly { id: string; name: string; background: string; ink: string }[];

/** Each motif comes in this many tones, spread so neighbours rarely share one. */
const TONES_PER_MOTIF = 3;

/** Every built-in avatar, in a fixed order. */
export const BUILT_IN_AVATARS: readonly BuiltInAvatar[] = MOTIFS.flatMap((motif, m) =>
  Array.from({ length: TONES_PER_MOTIF }, (_, k) => {
    const tone = TONES[(m + k * 4) % TONES.length] ?? TONES[0];
    return {
      id: `${motif.id}-${tone.id}`,
      label: `${motif.name} on ${tone.name}`,
      shapes: motif.shapes,
      tone: { background: tone.background, ink: tone.ink },
    };
  }),
);

/**
 * The order a chooser first shows them in: every seventh, wrapping round, so neighbours
 * differ in both motif and colour rather than showing one motif three times in a row.
 */
export const AVATAR_GALLERY: readonly BuiltInAvatar[] = BUILT_IN_AVATARS.flatMap(
  (_, i) => BUILT_IN_AVATARS[(i * 7) % BUILT_IN_AVATARS.length] ?? [],
);

/** Where a chooser starts when nothing was chosen yet: the first of the gallery. */
export const FIRST_AVATAR: BuiltInAvatar = (() => {
  const [first] = AVATAR_GALLERY;
  if (!first) throw new Error('No built-in avatars');
  return first;
})();

const byId = new Map(BUILT_IN_AVATARS.map((avatar) => [avatar.id, avatar]));

/** Longest id there is; saved choices longer than this are refused before lookup. */
export const MAX_AVATAR_ID_LENGTH = 32;

/** The avatar with this id, or null for an unknown one (say, from a newer app). */
export function findAvatar(id: string | null | undefined): BuiltInAvatar | null {
  if (!id || id.length > MAX_AVATAR_ID_LENGTH) return null;
  return byId.get(id) ?? null;
}

/**
 * The avatars in a new order, for Shuffle. `random` returns [0, 1), like Math.random; it's
 * passed in so tests can fix it. A Fisher–Yates shuffle, so every order is equally likely.
 */
export function shuffleAvatars(
  avatars: readonly BuiltInAvatar[],
  random: () => number = Math.random,
): BuiltInAvatar[] {
  const order = [...avatars];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const [a, b] = [order[i], order[j]];
    if (a && b) [order[i], order[j]] = [b, a];
  }
  return order;
}

/**
 * A box's corner radii as drawn: less a stroke's half-width (an outline sits inside the box),
 * and all scaled down by one factor when two on a side would overlap, as CSS does. The phone
 * uses these as they are, so both apps draw the same shape on every platform.
 */
export function fittedRadii(shape: BoxShape): [number, number, number, number] {
  const inset = (shape.stroke ?? 0) / 2;
  const w = shape.w - inset * 2;
  const h = shape.h - inset * 2;
  const [tl, tr, br, bl] = shape.radii.map((r) => Math.max(0, r - inset)) as [
    number,
    number,
    number,
    number,
  ];
  const scale = Math.min(
    1,
    w / (tl + tr || 1),
    w / (bl + br || 1),
    h / (tl + bl || 1),
    h / (tr + br || 1),
  );
  return [tl * scale, tr * scale, br * scale, bl * scale].map(round) as [
    number,
    number,
    number,
    number,
  ];
}

/** The SVG path of a box with four corner radii, drawn as the phone draws it. */
export function boxPath(shape: BoxShape): string {
  const inset = (shape.stroke ?? 0) / 2;
  const x = shape.x + inset;
  const y = shape.y + inset;
  const w = shape.w - inset * 2;
  const h = shape.h - inset * 2;
  const [a, b, c, d] = fittedRadii(shape);
  const n = (value: number) => String(round(value));
  return [
    `M${n(x + a)} ${n(y)}`,
    `H${n(x + w - b)}`,
    b ? `A${n(b)} ${n(b)} 0 0 1 ${n(x + w)} ${n(y + b)}` : '',
    `V${n(y + h - c)}`,
    c ? `A${n(c)} ${n(c)} 0 0 1 ${n(x + w - c)} ${n(y + h)}` : '',
    `H${n(x + d)}`,
    d ? `A${n(d)} ${n(d)} 0 0 1 ${n(x)} ${n(y + h - d)}` : '',
    `V${n(y + a)}`,
    a ? `A${n(a)} ${n(a)} 0 0 1 ${n(x + a)} ${n(y)}` : '',
    'Z',
  ]
    .filter(Boolean)
    .join('');
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
