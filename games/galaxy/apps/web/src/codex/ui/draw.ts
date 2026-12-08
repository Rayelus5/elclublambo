import { rasterize, spriteDef } from '../../arena/sprites';

// Canvas helpers for the Códice's drawings (1.1, C1): the arena's sprites at whole-number scales (each frame rasterised
// once), centred by their opaque box, and the pixel primitives the attack diagrams and the heroes are made of.

export type Ctx = CanvasRenderingContext2D;

const frames = new Map<string, HTMLCanvasElement>();
const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();

/** A sprite's frame on its own canvas, at 1:1 (null: no such drawing). */
export function frameCanvas(id: string, frame: number): HTMLCanvasElement | null {
  const def = spriteDef(id);
  if (!def) return null;
  const f = frame % def.frames.length;
  const key = `${id}:${f}`;
  let c = frames.get(key);
  if (!c) {
    c = rasterize(def, f, 1);
    frames.set(key, c);
  }
  return c;
}

/** The box of a sprite's first frame that has pixels (its drawing, without the empty border). */
export function opaqueBox(id: string): { x: number; y: number; w: number; h: number } {
  const cached = boxes.get(id);
  if (cached) return cached;
  const def = spriteDef(id);
  let box = { x: 0, y: 0, w: def?.w ?? 1, h: def?.h ?? 1 };
  if (def) {
    let x0 = def.w;
    let y0 = def.h;
    let x1 = -1;
    let y1 = -1;
    def.frames[0]!.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '.') continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    });
    if (x1 >= 0) box = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  boxes.set(id, box);
  return box;
}

/** A sprite's frame at `t` seconds of its loop (0 when still). */
export function frameAt(id: string, t: number): number {
  const def = spriteDef(id);
  const n = def?.frames.length ?? 0;
  if (!def || def.fps <= 0 || n < 2 || !Number.isFinite(t)) return 0;
  // Always one of its frames, also for a time before the clock's start.
  return ((Math.floor(t * def.fps) % n) + n) % n;
}

/** The largest whole scale at which a sprite's drawing fits `maxW`×`maxH` (at least 1). */
export function fitScale(id: string, maxW: number, maxH: number): number {
  const b = opaqueBox(id);
  return Math.max(1, Math.floor(Math.min(maxW / b.w, maxH / b.h)));
}

/** Draws a sprite with its drawing centred on (cx, cy), at a whole scale that fits `maxW`×`maxH` (or `fixed`). */
export function fit(x: Ctx, id: string, frame: number, cx: number, cy: number, maxW: number, maxH: number, fixed?: number, o: { alpha?: number; flip?: boolean } = {}): number {
  const c = frameCanvas(id, frame);
  if (!c) return 1;
  const b = opaqueBox(id);
  const sc = fixed ?? fitScale(id, maxW, maxH);
  const left = Math.round(cx - (b.x + b.w / 2) * sc);
  const top = Math.round(cy - (b.y + b.h / 2) * sc);
  x.save();
  x.imageSmoothingEnabled = false;
  if (o.alpha !== undefined) x.globalAlpha *= o.alpha;
  if (o.flip) {
    x.translate(left + c.width * sc, top);
    x.scale(-1, 1);
    x.drawImage(c, 0, 0, c.width * sc, c.height * sc);
  } else x.drawImage(c, left, top, c.width * sc, c.height * sc);
  x.restore();
  return sc;
}

/** One art pixel (or a w×h block of them). */
export function px(x: Ctx, c: string, X: number, Y: number, w = 1, h = 1): void {
  x.fillStyle = c;
  x.fillRect(Math.round(X), Math.round(Y), w, h);
}

/** A dotted circle (every `step`-th dot), squashed vertically by `sy`. */
export function ring(x: Ctx, cx: number, cy: number, r: number, c: string, step = 1, sy = 1, size = 1): void {
  const n = Math.max(12, Math.round(r * 7));
  for (let i = 0; i < n; i += step) {
    const a = (i / n) * Math.PI * 2;
    px(x, c, cx + Math.cos(a) * r, cy + Math.sin(a) * r * sy, size, size);
  }
}

/** A dashed warning line. */
export function dashLine(x: Ctx, x0: number, y0: number, x1: number, y1: number, c: string, s: number, gap = 3): void {
  const L = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.floor(L / (gap * s));
  x.fillStyle = c;
  for (let i = 0; i < n; i += 2) {
    const k = i / n;
    x.fillRect(Math.round(x0 + (x1 - x0) * k), Math.round(y0 + (y1 - y0) * k), s, s);
  }
}

/** A soft round light. */
export function glow(x: Ctx, cx: number, cy: number, r: number, c: string, a = 0.35): void {
  if (r <= 0) return;
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, c);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  x.save();
  x.globalAlpha = a;
  x.fillStyle = g;
  x.fillRect(cx - r, cy - r, r * 2, r * 2);
  x.restore();
}

/** A laser beam from (x0, y0) at angle `a`. */
export function beam(x: Ctx, x0: number, y0: number, a: number, L: number, wd: number, s: number): void {
  x.save();
  x.translate(x0, y0);
  x.rotate(a);
  x.globalAlpha = 0.28;
  x.fillStyle = '#6fe3ff';
  x.fillRect(0, -wd, L, wd * 2);
  x.globalAlpha = 1;
  x.fillStyle = '#bfe3ff';
  x.fillRect(0, -wd / 2, L, wd);
  const core = Math.max(s, wd / 5);
  x.fillStyle = '#ffffff';
  x.fillRect(0, -core, L, core * 2);
  x.restore();
}

/** A small seeded random source (mulberry32), so a drawing is the same every frame. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ease in and out. */
export const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);

/** A canvas sized to its box on screen, in CSS pixels (so pixel art keeps whole scales); false when it has no size. */
export function fitCanvas(cv: HTMLCanvasElement): boolean {
  const w = Math.round(cv.clientWidth);
  const h = Math.round(cv.clientHeight);
  if (!w || !h) return false;
  if (cv.width !== w) cv.width = w;
  if (cv.height !== h) cv.height = h;
  return true;
}
