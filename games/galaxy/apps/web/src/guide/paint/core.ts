import type { VisionPalette } from '../../a11y/color-vision';
import { type Ctx, frameAt, px, rng } from '../../codex/ui/draw';

// The Guide's pixel painting (beta 1.2, G1; approved demo «Guía»): the small helpers its art, heroes and diagrams share,
// on top of the Códice's (codex/ui/draw.ts). Every painter draws in whole pixel blocks of size `s`.

/** What a painter gets: the time (frozen with reduced motion) and the colour-vision palette. */
export interface PaintEnv {
  t: number;
  reduced: boolean;
  pal: VisionPalette;
}

/** A sprite's frame at `t`, the first one when motion is reduced. */
export const F = (env: PaintEnv, id: string, t = env.t) => (env.reduced ? 0 : frameAt(id, t));

const hex = (c: string) => {
  const h = c.replace('#', '');
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
};

/** Two colours mixed: `k` of the way from `a` to `b`. */
export function mix(a: string, b: string, k: number): string {
  const A = hex(a);
  const B = hex(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i]! - v) * k)).join(',')})`;
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const glows = new Map<string, HTMLCanvasElement>();

/** A dithered round light (an ordered 4×4 pattern, no blur), in `s`-sized blocks. */
export function dglow(x: Ctx, cx: number, cy: number, r: number, c: string, s: number, a = 0.6, sy = 1): void {
  const R = Math.max(2, Math.round(r / s));
  const key = `${R}|${c}|${a}|${sy}`;
  let cv = glows.get(key);
  if (!cv) {
    const H = Math.max(2, Math.round(R * 2 * sy));
    cv = document.createElement('canvas');
    cv.width = R * 2;
    cv.height = H;
    const g = cv.getContext('2d');
    if (!g) return;
    g.fillStyle = c;
    for (let j = 0; j < H; j++)
      for (let i = 0; i < R * 2; i++) {
        const d = Math.hypot((i - R + 0.5) / R, (j - H / 2 + 0.5) / (H / 2));
        if (d >= 1) continue;
        if ((1 - d) * a * 16 > BAYER[(j % 4) * 4 + (i % 4)]!) g.fillRect(i, j, 1, 1);
      }
    glows.set(key, cv);
  }
  x.save();
  x.imageSmoothingEnabled = false;
  x.drawImage(cv, Math.round(cx - R * s), Math.round(cy - (cv.height * s) / 2), cv.width * s, cv.height * s);
  x.restore();
}

/** A beam of light standing on (cx, foot): the beacon's column. */
export function column(x: Ctx, cx: number, foot: number, top: number, wd: number, c: string, s: number, a = 0.75): void {
  x.save();
  for (let i = -wd; i <= wd; i += 1) {
    const k = 1 - Math.abs(i) / (wd + 1);
    x.globalAlpha = a * k * k;
    x.fillStyle = Math.abs(i) < wd * 0.3 ? '#f3f5ff' : c;
    x.fillRect(Math.round(cx + i * s), Math.round(top), s, Math.round(foot - top));
  }
  x.restore();
}

/** The Núcleo's chest: shut, or open by `open` (0–1). */
export function chest(x: Ctx, X: number, Y: number, s: number, open = 0): void {
  px(x, '#7a3a12', X, Y + 3 * s, 9 * s, 5 * s);
  px(x, '#c25f1c', X + s, Y + 4 * s, 7 * s, 3 * s);
  px(x, '#ffc94a', X + 4 * s, Y + 4 * s, s, 2 * s);
  const lift = Math.round(open * 3) * s;
  px(x, '#9a4a16', X, Y - lift, 9 * s, 3 * s);
  px(x, '#ffc94a', X, Y - lift, 9 * s, s);
  if (open > 0.5) px(x, '#fff4c2', X + 2 * s, Y + 2 * s, 5 * s, s);
}

/** A label in the game's fonts. */
export function label(x: Ctx, txt: string, X: number, Y: number, size: number, c = '#b9bfe6', align: CanvasTextAlign = 'left', display = false): void {
  x.save();
  x.font = display ? `400 ${Math.round(size)}px Bungee, sans-serif` : `700 ${Math.round(size)}px Fredoka, system-ui, sans-serif`;
  x.textAlign = align;
  x.fillStyle = 'rgba(5,7,22,.85)';
  x.fillText(txt, Math.round(X), Math.round(Y) + 2);
  x.fillStyle = c;
  x.fillText(txt, Math.round(X), Math.round(Y));
  x.restore();
}

/** A dashed vertical line. */
export function dashV(x: Ctx, X: number, y0: number, y1: number, c: string, s: number): void {
  for (let y = y0; y < y1; y += 3 * s) px(x, c, X, y, s, s * 2);
}

/** A faint grid behind a chart. */
export function bgGrid(x: Ctx, w: number, h: number, s: number): void {
  x.fillStyle = '#0b0c24';
  x.fillRect(0, 0, w, h);
  const step = 12 * s;
  for (let X = 0; X < w; X += step) px(x, 'rgba(185,191,230,.05)', X, 0, s, h);
  for (let Y = 0; Y < h; Y += step) px(x, 'rgba(185,191,230,.05)', 0, Y, w, s);
}

const STARS = (() => {
  const r = rng(7);
  return Array.from({ length: 160 }, () => [r(), r(), r(), r()] as const);
})();

/** Deep space: a ground tint, a nebula glow and stars that drift with `camX` and twinkle. */
export function space(x: Ctx, w: number, h: number, t: number, s: number, ground = '#070a1c', tone = '#7259ee', camX = 0): void {
  x.fillStyle = ground;
  x.fillRect(0, 0, w, h);
  dglow(x, w * 0.7, h * 0.5, h * 0.9, mix(tone, ground, 0.6), Math.max(2, s * 2), 0.5);
  for (const [a, b, c, d] of STARS) {
    const depth = 0.3 + c * 0.7;
    const X = (((a * w - camX * depth * s) % w) + w) % w;
    const Y = b * h;
    const on = 0.4 + 0.6 * Math.abs(Math.sin(t * (0.6 + d) + a * 9));
    x.globalAlpha = on * depth;
    px(x, d > 0.85 ? '#bfe3ff' : '#f3f5ff', X, Y, c > 0.85 ? s * 2 : s, c > 0.85 ? s * 2 : s);
  }
  x.globalAlpha = 1;
}

const images = new Map<string, HTMLImageElement>();

/** An image by its address, loaded once (null until it is ready). */
export function image(src: string | undefined): HTMLImageElement | null {
  if (!src || typeof Image === 'undefined') return null;
  let im = images.get(src);
  if (!im) {
    im = new Image();
    im.src = src;
    images.set(src, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

/** A frame of a horizontal sheet of `frames`, fitted in a w×h box at (X, Y) at a whole scale. */
export function sheet(x: Ctx, im: HTMLImageElement | null, frames: number, f: number, X: number, Y: number, w: number, h: number): void {
  if (!im) return;
  const fw = im.naturalWidth / frames;
  const fh = im.naturalHeight;
  const k = Math.max(0.25, Math.min(w / fw, h / fh));
  const sc = k >= 1 ? Math.floor(k) : k;
  const dw = Math.round(fw * sc);
  const dh = Math.round(fh * sc);
  x.save();
  x.imageSmoothingEnabled = false;
  x.drawImage(im, (f % frames) * fw, 0, fw, fh, Math.round(X + (w - dw) / 2), Math.round(Y + (h - dh) / 2), dw, dh);
  x.restore();
}
