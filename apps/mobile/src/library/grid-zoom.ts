import type { PhotoView } from './layout';

/**
 * Pinching a photo grid changes how many photos fit across, one step at a time, from big
 * photos two across to small ones seven across. The uncropped view uses the same steps for
 * its row height, so a pinch feels the same in every view.
 */
export const MIN_COLUMNS = 2;
export const MAX_COLUMNS = 7;

/** Across before anything is pinched or chosen: the Grid view's four. */
export const DEFAULT_COLUMNS = 4;

/** What the View sheet's square choices start at. */
export const VIEW_COLUMNS: Record<Exclude<PhotoView, 'uncropped'>, number> = {
  grid: 4,
  compact: 6,
};

/** How far the fingers have to spread (or close) from where the last step was taken. */
export const PINCH_STEP = 1.25;

export function clampColumns(columns: number): number {
  if (!Number.isFinite(columns)) return DEFAULT_COLUMNS;
  return Math.min(MAX_COLUMNS, Math.max(MIN_COLUMNS, Math.round(columns)));
}

/**
 * Across after a pinch that has spread the fingers to `ratio` times their distance at the
 * last step: spreading makes photos bigger (fewer across), closing makes them smaller.
 */
export function pinchColumns(columns: number, ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return columns;
  if (ratio >= PINCH_STEP) return clampColumns(columns - 1);
  if (ratio <= 1 / PINCH_STEP) return clampColumns(columns + 1);
  return columns;
}

/**
 * The square view a number across belongs to, so the View sheet ticks the closer of Grid
 * (four) and Compact (six). Uncropped stays uncropped at any size.
 */
export function viewForColumns(view: PhotoView, columns: number): PhotoView {
  if (view === 'uncropped') return view;
  return columns >= 6 ? 'compact' : 'grid';
}

/**
 * The row height the uncropped view aims for, about one and a half square tiles: 150 on a
 * 400-wide phone at the default four across.
 */
export function uncroppedRow(width: number, columns: number): number {
  return (width * 1.5) / clampColumns(columns);
}

/** How a little live give follows the fingers between steps, kept small so it never jumps. */
export function pinchGive(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return 1;
  return Math.min(1.06, Math.max(0.94, 1 + (ratio - 1) * 0.3));
}

/** The distance between two fingers. */
export function spread(touches: readonly { pageX: number; pageY: number }[]): number {
  if (touches.length < 2) return 0;
  const [a, b] = touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}
