import { Texture, TextureSource } from 'pixi.js';
import { BAYER } from './atlas';

// Lasers that fade at their tip (2026-11-28, «Rayos que se ven»; DESIGN_SYSTEM §8 quater). The owner: «el sprite es una
// línea que simula un láser … habría que mejorar el final de dicho láser, añadiendo un fade o algo así, para que no se
// sienta algo tan sólido». A ray (Rayo continuo, Rayo de iones, the lighthouses' beams) is now a pixel-art texture made
// in code: across it a white core, its colour and a faint halo with a dithered edge; along it, its last 30 % thins and
// breaks up into a Bayer dither until nothing is left. The stage lays it as two sprites along the beam (the halo tinted
// by the element, the core white), adding light, with a flash at the nozzle and a flare at the tip. It lights up as it
// shoots out of the nozzle and dims over its last ticks. The flamethrower's far edge breaks up the same way (coneEdge).

/** The share of a ray's length, at its far end, that thins and breaks up into a dither. */
export const RAY_FADE = 0.3;
/** How long a beam takes to shoot out to its reach and light up (s). */
export const RAY_IN = 0.08;
/** The ticks it dims over before it ends. */
export const RAY_OUT_TICKS = 9;
/** The white core: solid to this share of the length, then dithered out by CORE_END (it ends before the halo). */
const CORE_FROM = 0.55;
const CORE_END = 0.82;
/** The light of the bands across the halo, from the centre out: its heart, its colour, its faint glow. */
const BANDS = [1, 0.62, 0.3] as const;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** The Bayer threshold of a texel, in (0, 1). */
const threshold = (x: number, y: number) => (BAYER[(y % 4) * 4 + (x % 4)]! + 0.5) / 16;

/**
 * The light (0–1) of texel (x, y) of a ray texture `w` long and `h` wide: its halo (tinted by the element when drawn)
 * or its white core (`coreRows` rows at the centre). A few levels only, like pixel art; 0 where nothing is lit.
 */
export function rayTexel(x: number, y: number, w: number, h: number, part: 'halo' | 'core', coreRows: number): number {
  if (x < 0 || y < 0 || x >= w || y >= h) return 0;
  const u = (x + 0.5) / w;
  const t = threshold(x, y);
  const half = h / 2;
  const d = Math.abs(y + 0.5 - half);
  if (part === 'core') {
    if (d >= coreRows / 2) return 0;
    return t >= clamp01((u - CORE_FROM) / (CORE_END - CORE_FROM)) ? 1 : 0;
  }
  // Along: past 1 − RAY_FADE it thins (its outer rows go first) and breaks up into the dither.
  const k = clamp01((u - (1 - RAY_FADE)) / RAY_FADE);
  if (d > half * (1 - 0.6 * k)) return 0;
  if (k > 0 && t < k) return 0;
  // Across: the outermost rows are a dither of their own (half of them lit), so even the body has no hard edge.
  if (d > half - 1 && t >= 0.5) return 0;
  const r = d / half;
  const light = r < 0.3 ? BANDS[0] : r < 0.62 ? BANDS[1] : BANDS[2];
  return k > 0.5 ? light * 0.6 : light;
}

/**
 * How lit a beam is (0–1), `age` s after it appeared with `left` ticks to go: it lights up over RAY_IN and dims over
 * its last RAY_OUT_TICKS. A lighthouse's beam (`left` Infinity) never dims.
 */
export function rayEnvelope(age: number, left: number): number {
  const on = clamp01(age / RAY_IN);
  const off = Number.isFinite(left) ? clamp01(left / RAY_OUT_TICKS) : 1;
  return Math.min(on, off);
}

/** How far out a beam has shot (0–1) `age` s after it appeared, eased out; whole at once with reduced motion. */
export function rayReach(age: number, reduced: boolean): number {
  if (reduced) return 1;
  const k = clamp01(age / RAY_IN);
  return 1 - (1 - k) ** 3;
}

/**
 * The flamethrower's far edge as a dither (world units): dots on rings every 2 units from `from` of its reach out to it,
 * every 2 units along each ring inside its wedge (`mid` ± `half`, radians), fewer the farther out (Bayer), none past it.
 */
export function coneEdge(x: number, y: number, r: number, mid: number, half: number, from = 0.7): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const r0 = r * from;
  if (!(r > r0) || !(half > 0)) return out;
  for (let ring = 0, rho = r0; rho <= r; ring++, rho += 2) {
    const k = (rho - r0) / (r - r0);
    const n = Math.max(1, Math.round(half * rho));
    for (let s = 0; s <= n; s++) {
      if (threshold(s, ring) < k) continue;
      const a = mid - half + (2 * half * s) / n;
      out.push({ x: x + Math.cos(a) * rho, y: y + Math.sin(a) * rho });
    }
  }
  return out;
}

/** The two textures of a ray of one size: its halo (white, tinted when drawn) and its white core. */
export interface RayTexture {
  halo: Texture;
  core: Texture;
}

export interface RayTextures {
  /** The textures of a ray `w` long and `h` wide with `coreRows` of white core, made the first time they are asked for. */
  get(w: number, h: number, coreRows: number): RayTexture;
  destroy(): void;
}

function paint(w: number, h: number, part: 'halo' | 'core', coreRows: number): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = rayTexel(x, y, w, h, part, coreRows);
      if (a <= 0) continue;
      const i = (y * w + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const source = TextureSource.from(canvas);
  source.scaleMode = 'nearest';
  return new Texture({ source });
}

/**
 * Ray textures by size, each drawn once: a texel is a world unit, so the dither stays crisp at the whole zoom. A run
 * uses a handful of sizes (each weapon's reach and width); past `limit` the least used is dropped.
 */
export function createRayTextures(limit = 24): RayTextures {
  const cache = new Map<string, RayTexture>();
  const drop = (t: RayTexture) => {
    t.halo.destroy(true);
    t.core.destroy(true);
  };
  return {
    get(w, h, coreRows) {
      const W = Math.max(8, Math.round(w));
      const H = Math.max(3, Math.round(h));
      const key = `${W}x${H}x${coreRows}`;
      let t = cache.get(key);
      if (t) {
        // The most recently used goes last.
        cache.delete(key);
        cache.set(key, t);
        return t;
      }
      t = { halo: paint(W, H, 'halo', coreRows), core: paint(W, H, 'core', coreRows) };
      cache.set(key, t);
      if (cache.size > limit) {
        const [oldest, old] = cache.entries().next().value!;
        cache.delete(oldest);
        drop(old);
      }
      return t;
    },
    destroy() {
      for (const t of cache.values()) drop(t);
      cache.clear();
    },
  };
}
