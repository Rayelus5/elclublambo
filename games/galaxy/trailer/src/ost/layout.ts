// Where things are in the 216 x 216 virtual room. One file so the layers agree: the room, the booth and the floor
// are drawn against these numbers, and the crowd stands on them.
//
//   y 0-5     truss with 4 spotlight cans (CANS)
//   y 8-48    the window onto space (WINDOW), the mirror ball hangs in front of it (BALL)
//   y 54-88   the LED equaliser wall (EQ), split by the booth
//   y 70-120  the DJ booth (BOOTH) with PERKINS behind the desk (PERKINS)
//   y 112-216 the dance floor (FLOOR), 7 rows x 9 columns in perspective, wider than the frame
//   feet 136-212  the crowd; the two Núcleos stand at the back corners (GUESTS)

import { VH, VW } from './loop';

export const WINDOW = { x0: 16, x1: 200, y0: 8, y1: 48 } as const;
export const BALL = { x: 108, y: 28, r: 14 } as const;
export const CANS = [28, 74, 142, 188].map((x) => ({ x, y: 3 }));
export const EQ = { y0: 54, y1: 88 } as const;
export const BOOTH = { x0: 72, x1: 144, top: 96, bottom: 120 } as const;
/** PERKINS's 32 x 32 head, top-left corner; the desk hides his stand. */
export const PERKINS = { x: 92, y: 70 } as const;

export const FLOOR = { y0: 112, y1: 216, cx: 108, topW: 236, bottomW: 424, cols: 9, rows: [8, 10, 12, 15, 17, 20, 22] } as const;
/** The rows' edges, back to front: 112, 120, 130, 142, 157, 174, 194, 216. */
export const ROW_Y: readonly number[] = FLOOR.rows.reduce<number[]>((acc, h) => [...acc, acc[acc.length - 1]! + h], [FLOOR.y0]);

/** The floor's width at height y. */
export const floorW = (y: number) => FLOOR.topW + ((FLOOR.bottomW - FLOOR.topW) * (y - FLOOR.y0)) / (FLOOR.y1 - FLOOR.y0);
/** The x of the edge before column `col` (0..cols) at height y: the column lines converge towards the back. */
export const colX = (col: number, y: number) => FLOOR.cx + (col / FLOOR.cols - 0.5) * floorW(y);
/** A point on the floor from (u, v) in 0..1 (left-right, back-front). */
export const floorPoint = (u: number, v: number) => {
  const y = FLOOR.y0 + v * (FLOOR.y1 - FLOOR.y0);
  return { x: FLOOR.cx + (u - 0.5) * floorW(y), y };
};

/** The tile under a point, or null off the floor. */
export function tileOf(x: number, y: number): { row: number; col: number } | null {
  if (y < FLOOR.y0 || y >= FLOOR.y1) return null;
  let row = 0;
  while (row < FLOOR.rows.length - 1 && y >= ROW_Y[row + 1]!) row++;
  const col = Math.floor(((x - FLOOR.cx) / floorW(y) + 0.5) * FLOOR.cols);
  if (col < 0 || col >= FLOOR.cols) return null;
  return { row, col };
}

/** A tile's four corners (back-left, back-right, front-right, front-left). */
export function tileQuad(row: number, col: number): [number, number][] {
  const ya = ROW_Y[row]!;
  const yb = ROW_Y[row + 1]!;
  return [
    [colX(col, ya), ya],
    [colX(col + 1, ya), ya],
    [colX(col + 1, yb), yb],
    [colX(col, yb), yb],
  ];
}

export function tileCenter(row: number, col: number) {
  const y = (ROW_Y[row]! + ROW_Y[row + 1]!) / 2;
  return { x: (colX(col, y) + colX(col + 1, y)) / 2, y };
}

/** Where a dancer stands: feet position, the dancer's own colour, and how strongly it lights its tile (0..1). */
export interface Footprint {
  x: number;
  y: number;
  color: string;
  strength: number;
}

/** The drop's soloist (bars 9-11) stands here, under a Solar spotlight. */
export const SOLO_SPOT = { x: 108, y: 192 } as const;
export const SOLO_BARS: readonly number[] = [9, 10, 11];
/** The conga line's ellipse (feet positions), bars 4-7. */
export const CONGA = { cx: 108, cy: 168, rx: 78, ry: 22 } as const;
/** The two Núcleos at the back corners (feet, centre x). */
export const GUESTS = [
  { x: 25, feet: 146 },
  { x: 191, feet: 146 },
] as const;

/** The camera's punch is never more than this, so the room is painted this far past every edge. */
export const BLEED = 4;
export const VIEW = { w: VW, h: VH } as const;
