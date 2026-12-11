// Pixel art written as palette grids (plan ruling 10, DESIGN_SYSTEM §8 quater): each frame is a list of rows, one
// character per pixel; '.' is transparent and every other character is a key of the sprite's palette.

export interface SpriteDef {
  w: number;
  h: number;
  frames: string[][];
  palette: Record<string, string>;
  /** Frames per second of the loop (0: still). */
  fps: number;
  /** Pivot as a fraction of the size (0.5, 0.5: centre). */
  anchor: [number, number];
}

function hex(c: string): [number, number, number] {
  const n = Number.parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** RGBA bytes of one frame, row by row. */
export function pixels(def: SpriteDef, frame: number): Uint8ClampedArray {
  const rows = def.frames[frame % def.frames.length]!;
  const out = new Uint8ClampedArray(def.w * def.h * 4);
  for (let y = 0; y < def.h; y++) {
    const row = rows[y]!;
    for (let x = 0; x < def.w; x++) {
      const ch = row[x]!;
      if (ch === '.') continue;
      const [r, g, b] = hex(def.palette[ch]!);
      const i = (y * def.w + x) * 4;
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = 255;
    }
  }
  return out;
}

/** The locked Códice records' silhouette (1.1, C1; DESIGN_SYSTEM §8 septvicies): a dark fill and a 1 px outline. */
const SIL_FILL: [number, number, number] = [0x1a, 0x1c, 0x3a];
const SIL_LINE: [number, number, number] = [0x3b, 0x41, 0x82];

/**
 * RGBA bytes of a frame's silhouette, one pixel larger on every side: the drawing's shape in one dark tone with an
 * outline, never its colours (a locked Códice record shows what it is shaped like, not what it is).
 */
export function silhouettePixels(def: SpriteDef, frame: number): { w: number; h: number; data: Uint8ClampedArray } {
  const rows = def.frames[frame % def.frames.length]!;
  const w = def.w + 2;
  const h = def.h + 2;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < def.w && y < def.h && rows[y]![x] !== '.';
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = x - 1;
      const sy = y - 1;
      let tone: [number, number, number] | null = null;
      if (solid(sx, sy)) tone = SIL_FILL;
      else if (solid(sx - 1, sy) || solid(sx + 1, sy) || solid(sx, sy - 1) || solid(sx, sy + 1)) tone = SIL_LINE;
      if (!tone) continue;
      const i = (y * w + x) * 4;
      data[i] = tone[0];
      data[i + 1] = tone[1];
      data[i + 2] = tone[2];
      data[i + 3] = 255;
    }
  }
  return { w, h, data };
}

/**
 * RGBA bytes on a canvas, each pixel as a `scale`×`scale` square. `readBack`: a canvas only read back (`toDataURL`) is
 * kept in memory, off the GPU: reading a GPU canvas waits for every frame the GPU still has queued, and with the arena
 * drawing that froze the page for seconds on a software GPU when the beacon's card first drew its glyph (lote 1.1).
 */
export function paint(w: number, h: number, data: Uint8ClampedArray, scale = 1, readBack = false): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d', { willReadFrequently: readBack });
  if (!ctx) return canvas;
  const img = new ImageData(w, h);
  img.data.set(data);
  if (scale === 1) {
    ctx.putImageData(img, 0, 0);
    return canvas;
  }
  const one = document.createElement('canvas');
  one.width = w;
  one.height = h;
  one.getContext('2d', { willReadFrequently: readBack })?.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(one, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** One frame drawn on a canvas, each sprite pixel as a `scale`×`scale` square (`readBack`: see `paint`). */
export function rasterize(def: SpriteDef, frame: number, scale = 1, readBack = false): HTMLCanvasElement {
  return paint(def.w, def.h, pixels(def, frame), scale, readBack);
}

/** A grid from rows, checked to be rectangular at build time of the sprite tables (tests check them too). */
export function grid(...rows: string[]): string[] {
  return rows;
}
