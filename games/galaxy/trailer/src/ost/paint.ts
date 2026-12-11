// Puts one frame on screen: the 216 x 216 picture upscaled by a whole number with no smoothing, then the bloom (the
// light layer blurred twice and laid on with `screen`), the drop's flash and a vignette. `bloom: false` leaves only
// the crisp picture (for the pixel-grid check).

import type { Art } from './art';
import { env, VH, VW } from './loop';
import type { Draw } from './px';
import { drawScene } from './scene';

export interface PaintOpts {
  only?: readonly string[];
  bloom?: boolean;
}

interface Buffers {
  base: HTMLCanvasElement;
  emit: HTMLCanvasElement;
  wide: HTMLCanvasElement;
  tight: HTMLCanvasElement;
}
let buffers: Buffers | null = null;

function canvas(w: number, h: number) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el;
}

function ctx(el: HTMLCanvasElement) {
  return el.getContext('2d')!;
}

/** Paints `frame` into `out` with its top-left corner at (x, y), `scale` screen pixels per virtual pixel. */
export function paint(out: CanvasRenderingContext2D, x: number, y: number, scale: number, frame: number, art: Art, o: PaintOpts = {}) {
  if (!buffers) buffers = { base: canvas(VW, VH), emit: canvas(VW, VH), wide: canvas(VW / 2, VH / 2), tight: canvas(VW, VH) };
  const b = buffers;
  const d: Draw = { base: ctx(b.base), emit: ctx(b.emit) };
  drawScene(d, frame, art, o.only);
  const size = VW * scale;
  out.save();
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.globalCompositeOperation = 'source-over';
  out.globalAlpha = 1;
  out.imageSmoothingEnabled = false;
  out.drawImage(b.base, x, y, size, size);
  if (o.bloom !== false) {
    const e = env(frame);
    const strength = 0.5 + 0.4 * e.energy;
    const wide = ctx(b.wide);
    wide.clearRect(0, 0, b.wide.width, b.wide.height);
    wide.filter = 'blur(5px)';
    wide.drawImage(b.emit, 0, 0, b.wide.width, b.wide.height);
    wide.filter = 'none';
    const tight = ctx(b.tight);
    tight.clearRect(0, 0, VW, VH);
    tight.filter = 'blur(1.5px)';
    tight.drawImage(b.emit, 0, 0);
    tight.filter = 'none';
    out.imageSmoothingEnabled = true;
    out.imageSmoothingQuality = 'high';
    out.globalCompositeOperation = 'screen';
    out.globalAlpha = 0.85 * strength;
    out.drawImage(b.wide, x, y, size, size);
    out.globalAlpha = 0.6 * strength;
    out.drawImage(b.tight, x, y, size, size);
    out.globalCompositeOperation = 'source-over';
    if (e.dropHit > 0.01) {
      out.globalAlpha = 0.5 * e.dropHit;
      out.fillStyle = '#fff4d6';
      out.fillRect(x, y, size, size);
    }
    out.globalAlpha = 1;
    const g = out.createRadialGradient(x + size / 2, y + size / 2, size * 0.34, x + size / 2, y + size / 2, size * 0.76);
    g.addColorStop(0, 'rgba(7,10,28,0)');
    g.addColorStop(1, 'rgba(7,10,28,0.55)');
    out.fillStyle = g;
    out.fillRect(x, y, size, size);
  }
  out.restore();
}
