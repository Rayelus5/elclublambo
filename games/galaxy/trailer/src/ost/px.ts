// Pixel drawing on the 216 x 216 virtual canvases. Everything lands on whole pixels: rectangles and spans are rounded,
// polygons and circles are filled one scanline at a time, sprites are blitted 1:1 at integer positions (flips,
// 90-degree turns and row/column squash are baked into cached copies, never resampled). Translucent fills are fine:
// they keep every virtual pixel one colour.
//
// A layer draws on two canvases (see scene.ts): `base` holds the picture, `emit` holds only what gives off light
// (LEDs, lamps, beams, glints). `emit` is blurred into the bloom on top of the upscaled picture.

import { type Art, type SpriteId, SPRITES } from './art';

export type Ctx = CanvasRenderingContext2D;
export interface Draw {
  base: Ctx;
  emit: Ctx;
}

/** Runs `fn` on the picture, then again on the light layer (at `emitAlpha`). */
export function both(d: Draw, fn: (c: Ctx) => void, emitAlpha = 1) {
  fn(d.base);
  if (emitAlpha <= 0) return;
  d.emit.save();
  d.emit.globalAlpha *= emitAlpha;
  fn(d.emit);
  d.emit.restore();
}

/** `#rrggbb` with an alpha, as rgba(). */
export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function style(c: Ctx, color: string, alpha: number) {
  c.fillStyle = color;
  c.globalAlpha = alpha;
}

/** A rectangle, snapped to whole pixels. */
export function rect(c: Ctx, x: number, y: number, w: number, h: number, color: string, alpha = 1) {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const x1 = Math.round(x + w);
  const y1 = Math.round(y + h);
  if (x1 <= x0 || y1 <= y0 || alpha <= 0) return;
  style(c, color, alpha);
  c.fillRect(x0, y0, x1 - x0, y1 - y0);
  c.globalAlpha = 1;
}

/** One pixel. */
export function dot(c: Ctx, x: number, y: number, color: string, alpha = 1) {
  rect(c, Math.round(x), Math.round(y), 1, 1, color, alpha);
}

/** A horizontal run from x0 to x1 (both included). */
export function span(c: Ctx, x0: number, x1: number, y: number, color: string, alpha = 1) {
  const a = Math.round(Math.min(x0, x1));
  const b = Math.round(Math.max(x0, x1));
  rect(c, a, Math.round(y), b - a + 1, 1, color, alpha);
}

/** A 1-pixel line (Bresenham), drawn as runs. */
export function line(c: Ctx, ax: number, ay: number, bx: number, by: number, color: string, alpha = 1) {
  let x0 = Math.round(ax);
  let y0 = Math.round(ay);
  const x1 = Math.round(bx);
  const y1 = Math.round(by);
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  if (alpha <= 0) return;
  style(c, color, alpha);
  let guard = 0;
  for (;;) {
    c.fillRect(x0, y0, 1, 1);
    if ((x0 === x1 && y0 === y1) || ++guard > 2000) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
  c.globalAlpha = 1;
}

/** A filled polygon, one scanline at a time (sampled at pixel centres, even-odd). */
export function poly(c: Ctx, pts: readonly (readonly [number, number])[], color: string, alpha = 1) {
  if (pts.length < 3 || alpha <= 0) return;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  style(c, color, alpha);
  const ya = Math.max(Math.floor(minY), -16);
  const yb = Math.min(Math.ceil(maxY), 232);
  const xs: number[] = [];
  for (let y = ya; y < yb; y++) {
    const sy = y + 0.5;
    xs.length = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % pts.length]!;
      if ((a[1] <= sy && b[1] > sy) || (b[1] <= sy && a[1] > sy)) xs.push(a[0] + ((sy - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const x0 = Math.round(xs[i]!);
      const x1 = Math.round(xs[i + 1]!);
      if (x1 > x0) c.fillRect(x0, y, x1 - x0, 1);
    }
  }
  c.globalAlpha = 1;
}

/** A filled ellipse (a circle when ry is left out), by spans. */
export function ellipse(c: Ctx, cx: number, cy: number, rx: number, ry: number, color: string, alpha = 1) {
  if (rx <= 0 || ry <= 0 || alpha <= 0) return;
  style(c, color, alpha);
  const ya = Math.floor(cy - ry);
  const yb = Math.ceil(cy + ry);
  for (let y = ya; y < yb; y++) {
    const t = (y + 0.5 - cy) / ry;
    if (Math.abs(t) >= 1) continue;
    const hw = rx * Math.sqrt(1 - t * t);
    const x0 = Math.round(cx - hw);
    const x1 = Math.round(cx + hw);
    if (x1 > x0) c.fillRect(x0, y, x1 - x0, 1);
  }
  c.globalAlpha = 1;
}
export const disc = (c: Ctx, cx: number, cy: number, r: number, color: string, alpha = 1) => ellipse(c, cx, cy, r, r, color, alpha);

// ---------------------------------------------------------------------------------------------------------------
// Sprites. Strips live in public/ost (tools/ost_art.py): `frames` cells of w x h side by side, at 1x.

export interface BlitOpts {
  /** Mirror left-right. */
  flip?: boolean;
  /** Quarter turns clockwise (0-3), applied after the flip. */
  rot?: number;
  /** Rows to add (stretch, > 0) or drop (squash, < 0), taken from the middle half of the sprite. */
  dy?: number;
  /** Columns to add or drop, the same way. */
  dx?: number;
  alpha?: number;
  /** Paint the sprite's shape in one colour (a silhouette); with `tintAlpha` < 1 it is laid over the sprite. */
  tint?: string;
  tintAlpha?: number;
}

const variants = new Map<string, HTMLCanvasElement>();
const pixelsOf = new Map<string, ImageData>();

function canvas(w: number, h: number): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = Math.max(1, w);
  el.height = Math.max(1, h);
  return el;
}

function framePixels(art: Art, id: SpriteId, frame: number): ImageData {
  const meta = SPRITES[id];
  const f = ((frame % meta.frames) + meta.frames) % meta.frames;
  const key = `${id}:${f}`;
  let data = pixelsOf.get(key);
  if (!data) {
    const el = canvas(meta.w, meta.h);
    const c = el.getContext('2d', { willReadFrequently: true })!;
    c.drawImage(art.img[id], f * meta.w, 0, meta.w, meta.h, 0, 0, meta.w, meta.h);
    data = c.getImageData(0, 0, meta.w, meta.h);
    pixelsOf.set(key, data);
  }
  return data;
}

/** Which source index feeds each destination index when `d` lines are added or dropped from the middle half. */
function sliceMap(n: number, d: number): number[] {
  const out: number[] = [];
  const k = Math.min(Math.abs(Math.round(d)), Math.floor(n / 2));
  const picks = new Set<number>();
  for (let i = 0; i < k; i++) picks.add(Math.floor(n * 0.25 + (n * 0.5 * (i + 0.5)) / k));
  for (let i = 0; i < n; i++) {
    if (d < 0 && picks.has(i)) continue;
    out.push(i);
    if (d > 0 && picks.has(i)) out.push(i);
  }
  return out;
}

/** The sprite frame with its flip, turn and squash baked in (cached). */
export function variant(art: Art, id: SpriteId, frame: number, o: BlitOpts = {}): HTMLCanvasElement {
  const meta = SPRITES[id];
  const f = ((frame % meta.frames) + meta.frames) % meta.frames;
  const rot = (((o.rot ?? 0) % 4) + 4) % 4;
  const dx = Math.round(o.dx ?? 0);
  const dy = Math.round(o.dy ?? 0);
  const key = `${id}:${f}:${o.flip ? 1 : 0}:${rot}:${dx}:${dy}`;
  const hit = variants.get(key);
  if (hit) return hit;
  const src = framePixels(art, id, f);
  // Flip and turn first (w x h becomes tw x th), then squash in the turned frame.
  const tw = rot % 2 ? meta.h : meta.w;
  const th = rot % 2 ? meta.w : meta.h;
  const cols = sliceMap(tw, dx);
  const rows = sliceMap(th, dy);
  const el = canvas(cols.length, rows.length);
  const c = el.getContext('2d')!;
  const out = c.createImageData(cols.length, rows.length);
  for (let j = 0; j < rows.length; j++) {
    for (let i = 0; i < cols.length; i++) {
      const u = cols[i]!;
      const v = rows[j]!;
      // (u, v) in the turned frame back to (x, y) in the source.
      let x: number;
      let y: number;
      if (rot === 0) [x, y] = [u, v];
      else if (rot === 1) [x, y] = [v, meta.h - 1 - u];
      else if (rot === 2) [x, y] = [meta.w - 1 - u, meta.h - 1 - v];
      else [x, y] = [meta.w - 1 - v, u];
      if (o.flip) x = meta.w - 1 - x;
      const s = (y * meta.w + x) * 4;
      const t = (j * cols.length + i) * 4;
      out.data[t] = src.data[s]!;
      out.data[t + 1] = src.data[s + 1]!;
      out.data[t + 2] = src.data[s + 2]!;
      out.data[t + 3] = src.data[s + 3]!;
    }
  }
  c.putImageData(out, 0, 0);
  variants.set(key, el);
  return el;
}

/** The size a blit with these options takes. */
export function spriteSize(id: SpriteId, o: BlitOpts = {}): { w: number; h: number } {
  const meta = SPRITES[id];
  const rot = (((o.rot ?? 0) % 4) + 4) % 4;
  const tw = rot % 2 ? meta.h : meta.w;
  const th = rot % 2 ? meta.w : meta.h;
  return { w: sliceMap(tw, o.dx ?? 0).length, h: sliceMap(th, o.dy ?? 0).length };
}

let scratch: HTMLCanvasElement | null = null;

/** Draws a sprite frame with its top-left corner at (x, y). */
export function blit(c: Ctx, art: Art, id: SpriteId, frame: number, x: number, y: number, o: BlitOpts = {}) {
  const img = variant(art, id, frame, o);
  const px = Math.round(x);
  const py = Math.round(y);
  const alpha = o.alpha ?? 1;
  if (alpha <= 0) return;
  c.save();
  c.imageSmoothingEnabled = false;
  c.globalAlpha *= alpha;
  if (!o.tint || (o.tintAlpha ?? 1) < 1) c.drawImage(img, px, py);
  if (o.tint) {
    if (!scratch || scratch.width < img.width || scratch.height < img.height) scratch = canvas(Math.max(64, img.width), Math.max(64, img.height));
    const s = scratch.getContext('2d')!;
    s.globalCompositeOperation = 'source-over';
    s.clearRect(0, 0, scratch.width, scratch.height);
    s.drawImage(img, 0, 0);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = o.tint;
    s.fillRect(0, 0, img.width, img.height);
    s.globalCompositeOperation = 'source-over';
    c.globalAlpha *= o.tintAlpha ?? 1;
    c.drawImage(scratch, 0, 0, img.width, img.height, px, py, img.width, img.height);
  }
  c.restore();
}

/** Draws a sprite standing on (cx, feetY): bottom row on feetY, centred on cx. Returns its top-left and size. */
export function blitFeet(c: Ctx, art: Art, id: SpriteId, frame: number, cx: number, feetY: number, o: BlitOpts = {}) {
  const { w, h } = spriteSize(id, o);
  const x = Math.round(cx - w / 2);
  const y = Math.round(feetY) - h;
  blit(c, art, id, frame, x, y, o);
  return { x, y, w, h };
}
