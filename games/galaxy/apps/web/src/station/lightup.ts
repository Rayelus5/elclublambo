import { ROOM_FRAMES } from './art';

// A room repaired lights up light by light (lote 1.1, PR8; the approved demo's «Estación» tab): its lamps are the
// bright pixels of the working room's first frame (the Aseprite strip, 64×44 a frame), joined when they touch. They
// turn on from left to right, a little scattered, each with a short stutter; then a band of light sweeps the working
// room in from the left and the whole room flashes white. Pure: the screen draws it (station/RoomLightup.tsx).

/** The size of one frame of a room's strip (art/station/paint-rooms.lua). */
export const FRAME_W = 64;
export const FRAME_H = 44;

/** The light-up's moments, in seconds from the repair: the first light, the sweep, the flash and its fade. */
export const LIGHTUP = { lights: 0.15, sweep: 1.45, flash: 2.05, fade: 0.5 } as const;

/** One lamp: its pixels (index y·64 + x in a frame) and its centre. */
export interface Lamp {
  px: number[];
  cx: number;
  cy: number;
}

/** The pixels of a whole strip, as `getImageData` reads them. */
export interface Pixels {
  data: Uint8ClampedArray | readonly number[];
  w: number;
  h: number;
}

/** A pixel that shines: light enough, or a strong colour (a red lamp, a green screen). */
function bright(r: number, g: number, b: number, a: number): boolean {
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  const top = Math.max(r, g, b);
  return a > 0 && (lum > 150 || (top - Math.min(r, g, b) > 110 && top > 190));
}

/** mulberry32: the same room scatters its order the same way every time. */
function seeded(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The lamps of a working room's first frame, in the order they turn on: at most `max` (neighbours joined). */
export function lightsOf(img: Pixels, max = 16): Lamp[] {
  const W = FRAME_W;
  const H = Math.min(FRAME_H, img.h);
  const on = new Uint8Array(W * H);
  const seen = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < Math.min(W, img.w); x++) {
      const p = (y * img.w + x) * 4;
      if (bright(img.data[p]!, img.data[p + 1]!, img.data[p + 2]!, img.data[p + 3]!)) on[y * W + x] = 1;
    }
  }
  const lamps: Lamp[] = [];
  for (let i = 0; i < W * H; i++) {
    if (!on[i] || seen[i]) continue;
    const stack = [i];
    const px: number[] = [];
    seen[i] = 1;
    while (stack.length > 0) {
      const j = stack.pop()!;
      px.push(j);
      const x = j % W;
      const y = (j / W) | 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        const k = ny * W + nx;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && on[k] && !seen[k]) {
          seen[k] = 1;
          stack.push(k);
        }
      }
    }
    px.sort((a, b) => a - b);
    lamps.push({ px, cx: px.reduce((s, j) => s + (j % W), 0) / px.length, cy: px.reduce((s, j) => s + ((j / W) | 0), 0) / px.length });
  }
  // From left to right, a little scattered (up to 14 px), the same way for the same room.
  const r = seeded(lamps.length * 7 + 3);
  const keyed = lamps.map((l) => ({ l, k: l.cx + r() * 14 }));
  keyed.sort((a, b) => a.k - b.k);
  const sorted = keyed.map((x) => x.l);
  if (sorted.length <= max) return sorted;
  // Too many: neighbours in that order share one moment.
  const out: Lamp[] = [];
  const per = sorted.length / max;
  for (let g = 0; g < max; g++) {
    const part = sorted.slice(Math.round(g * per), Math.round((g + 1) * per));
    out.push({ px: part.flatMap((l) => l.px), cx: part.reduce((s, l) => s + l.cx, 0) / part.length, cy: part.reduce((s, l) => s + l.cy, 0) / part.length });
  }
  return out;
}

/** When the `i`-th of `n` lamps turns on (s): spread between the first light and just before the sweep. */
export function lightOnAt(i: number, n: number): number {
  return LIGHTUP.lights + (i / Math.max(1, n)) * (LIGHTUP.sweep - LIGHTUP.lights - 0.1);
}

/** How long after its moment a lamp first shows (s): its stutter starts dark. */
const FIRST_SHOWS = 0.04;

/** Whether a lamp that turns on at `on` shines at `t`: off before, a stutter off and on as it starts (none reduced). */
export function lit(t: number, on: number, reduced: boolean): boolean {
  if (t < on) return false;
  const since = t - on;
  return reduced || !(since < FIRST_SHOWS || (since > 0.07 && since < 0.1));
}

/**
 * The note a frame at `t` plays, with the lamps that turn on at `on` (in order) of which `heard` have sounded already:
 * the lamps that came on since then all count as heard, and only the last of them sounds. After a stall (a hidden tab,
 * a long frame) several come on in the same frame, and each playing its note was a chord (beta 1.2, M2). Null: none.
 */
export function lampNote(t: number, on: readonly number[], heard: number): { heard: number; note: number | null } {
  let n = heard;
  while (n < on.length && t - on[n]! >= FIRST_SHOWS) n++;
  return { heard: n, note: n > heard ? n - 1 : null };
}

/** The strip's frame on screen at `t` (four frames at 0.18 s, as the CSS plays them). */
export function frameAt(t: number): number {
  return Math.floor(t / 0.18) % ROOM_FRAMES;
}
