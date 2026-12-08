import type { SpriteDef } from '../sprites';

// A Núcleo drawn at the size of its body (plan del lote 1.1, PR4; DESIGN_SYSTEM §8 quater). Its drawing is 40 px but
// its body is r = 30 (32 the deep one), so it hit you from outside what you saw. Only the drawing changes: its opaque
// box (every frame together, so it never changes size as it animates) is scaled so its widest side is the body's
// diameter, snapped so that side spans a whole, even number of screen pixels at the zoom it is seen at, and the sprite
// is anchored on that box's centre. Its pixels come out bigger than the rest of the art (the owner: fine).

/** The opaque part of a drawing, in its own pixels. */
export interface OpaqueBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The box around every opaque pixel of every frame of `def` (the whole canvas if none is opaque). */
export function opaqueBox(def: SpriteDef): OpaqueBox {
  let x0 = def.w;
  let y0 = def.h;
  let x1 = -1;
  let y1 = -1;
  for (const rows of def.frames) {
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y]!;
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '.') continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return { x: 0, y: 0, w: def.w, h: def.h };
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * The scale that makes `box` as wide as a body of `radius` (its widest side 2r), snapped so that side covers a whole,
 * even number of screen pixels at `zoom` (its centre stays on the pixel grid).
 */
export function bossScale(box: OpaqueBox, radius: number, zoom: number): number {
  const side = Math.max(1, box.w, box.h);
  const z = Math.max(1e-6, zoom);
  const screen = Math.max(2, 2 * Math.round(radius * z));
  return screen / (side * z);
}

/** The sprite's anchor (fractions of its canvas) on the centre of its opaque box. */
export function bossAnchor(def: SpriteDef, box: OpaqueBox): { x: number; y: number } {
  return { x: (box.x + box.w / 2) / def.w, y: (box.y + box.h / 2) / def.h };
}
