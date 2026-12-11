import { SPRITES } from '../sprites';
import { BAYER } from './atlas';
import { Lru } from './lru';
import type { BlastSize, Ramp, Tones } from './weapon-style';
import { FLAME, SMOKE } from './weapon-style';
import { mixColor } from './zaps';

// The kit of the player's effects (beta 1.2, V1; DESIGN_SYSTEM §8 quater, «Lenguaje visual de los ataques»; the demo
// the owner approved on 2026-12-09, its G.pfx). The player's language: ice, cyan, white and Solar gold, tinted by the
// weapon's element; light that adds up with white-hot hearts; sparks, motes and trails; reticles that turn with corner
// ticks; shock rings that open and fade. Everything sits on the world's texels: positions round to world units, glows
// fall off in a few levels with the 4×4 Bayer dither between them (core-fall.ts's glow), nothing is smoothed.
// - **Where it draws:** a `Raster` of texels (texel-layer.ts in the arena, a recorder in the tests): `add` is light that
//   adds up, `over` is matter over what is there (smoke, shadows, a well's dark heart). This file is pure: the arena
//   uploads the texels, so the kit is tested whole without a GPU.
// - **One budget:** every player effect's particles share it, your own probe first: a teammate's only spawn while less
//   than MATE_SHARE of it is in use, at half the particles (MATE.density) and 70 % of the light (MATE.alpha).
// - **Reduced motion:** half the particles and half the rate, no shake, no flicker, reticles stop turning.
// - **A teammate's look is lighter** (V2): fewer texels, not only fewer particles; their wells, ribbons, reticles and
//   blasts leave out their widest soft light (weapon-fx.ts), so four probes stay within the frame.
// - **The shared blast** (`blast`): a white-hot flash, the pixel blast in the element's light, a shock ring, sparks, a
//   dithered afterglow and embers, in three sizes. Only the big one shakes, a little, and never more than two at once.

const TAU = Math.PI * 2;
/** The ordered-dither threshold of a world texel, in (0, 1) (negative coordinates too). */
export const ditherAt = (x: number, y: number) => (BAYER[((y & 3) << 2) | (x & 3)]! + 0.5) / 16;
const th = ditherAt;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const WHITE = 0xffffff;

/** Where the kit draws one texel: `a` is its light (add) or its coverage (over), 0–1. */
export interface Brush {
  put(x: number, y: number, color: number, a: number): void;
  /** The texels x0, x0 + step, … up to x1 of row y, like `put` on each (a faster way, where the raster has one). */
  span?(x0: number, x1: number, y: number, step: number, color: number, a: number): void;
}

/** A field of texels, one per world unit: light that adds up, and matter laid over what is there. */
export interface Raster {
  readonly add: Brush;
  readonly over: Brush;
}

/** Whose effect: your own probe's (MINE) or a teammate's (MATE: half the particles, 70 % of the light). */
export interface Who {
  readonly density: number;
  readonly alpha: number;
  readonly mine: boolean;
}
export const MINE: Who = { density: 1, alpha: 1, mine: true };
export const MATE: Who = { density: 0.5, alpha: 0.7, mine: false };
/** A teammate's effects only spawn while less than this share of the budget is in use: yours come first. */
export const MATE_SHARE = 0.6;
/** The particles of every player effect at once. */
export const PLAYER_FX_BUDGET = 600;

// ---- Texels ----

/** A `size`-texel square at (x, y). */
export function px(b: Brush, x: number, y: number, color: number, size = 1, alpha = 1): void {
  if (alpha <= 0) return;
  const a = Math.min(1, alpha);
  const h = size >> 1;
  const x0 = Math.round(x) - h;
  const y0 = Math.round(y) - h;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) b.put(x0 + i, y0 + j, color, a);
}

/** A one-texel line (Bresenham). */
export function line(b: Brush, x0: number, y0: number, x1: number, y1: number, color: number, alpha = 1): void {
  if (alpha <= 0) return;
  const a = Math.min(1, alpha);
  let ax = Math.round(x0);
  let ay = Math.round(y0);
  const bx = Math.round(x1);
  const by = Math.round(y1);
  const dx = Math.abs(bx - ax);
  const dy = -Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 2000; guard++) {
    b.put(ax, ay, color, a);
    if (ax === bx && ay === by) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      ax += sx;
    }
    if (e2 <= dx) {
      err += dx;
      ay += sy;
    }
  }
}

interface Cells {
  dx: Int16Array;
  dy: Int16Array;
  an: Float32Array;
  n: number;
}
/** The texels of a ring of radius R and width w around (0, 0), with their angles (cached). */
const ringCache = new Lru<number, Cells>(256);
const ringCells = (key: number): Cells => ringCache.get(key, () => {
  const R = key >> 6;
  const w = key & 63;
  const dx: number[] = [];
  const dy: number[] = [];
  const an: number[] = [];
  const lo = Math.max(0, R - w + 0.5);
  const hi = R + 0.5;
  if (R === 0) {
    dx.push(0);
    dy.push(0);
    an.push(0);
  } else {
    for (let y = -R - 1; y <= R + 1; y++) {
      for (let x = -R - 1; x <= R + 1; x++) {
        const d = Math.hypot(x, y);
        if (d >= lo && d < hi) {
          dx.push(x);
          dy.push(y);
          an.push(Math.atan2(y, x));
        }
      }
    }
  }
  // In order of angle (−π to π]: an arc is one run of them.
  const order = an.map((_, i) => i).sort((p, q) => an[p]! - an[q]!);
  return { dx: Int16Array.from(order, (i) => dx[i]!), dy: Int16Array.from(order, (i) => dy[i]!), an: Float32Array.from(order, (i) => an[i]!), n: dx.length };
});

/** A ring of radius r and width w (or its arc from a0 to a1, radians); under full alpha it breaks up in the dither. */
export function ring(b: Brush, x: number, y: number, r: number, color: number, alpha = 1, w = 1, a0?: number, a1?: number): void {
  const R = Math.round(r);
  if (R < 0 || alpha <= 0.02) return;
  const W = Math.max(1, Math.min(R + 1, Math.round(w), 63));
  const o = ringCells(R * 64 + W);
  const cx = Math.round(x);
  const cy = Math.round(y);
  const cell = (i: number) => {
    const qx = cx + o.dx[i]!;
    const qy = cy + o.dy[i]!;
    if (alpha < 1 && th(qx, qy) >= alpha) return;
    b.put(qx, qy, color, 1);
  };
  if (a0 === undefined || a1 === undefined) {
    for (let i = 0; i < o.n; i++) cell(i);
    return;
  }
  // The arc: from the first cell at or past a0 (wrapped into −π…π), round until a1.
  const from = ((((a0 + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  const to = from + Math.min(TAU, a1 - a0);
  let lo = 0;
  let hi = o.n;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (o.an[m]! < from) lo = m + 1;
    else hi = m;
  }
  let i = lo;
  let turn = 0;
  for (let k = 0; k < o.n; k++, i++) {
    if (i >= o.n) {
      i = 0;
      turn = TAU;
    }
    if (o.an[i]! + turn > to) break;
    cell(i);
  }
}

/** A filled disc of radius r; under full alpha it breaks up in the dither. */
export function disc(b: Brush, x: number, y: number, r: number, color: number, alpha = 1): void {
  const R = Math.round(r);
  if (R < 0 || alpha <= 0.02) return;
  const cx = Math.round(x);
  const cy = Math.round(y);
  for (let dy = -R; dy <= R; dy++) {
    const half = Math.floor(Math.sqrt(Math.max(0, (R + 0.5) ** 2 - dy * dy)) - 1e-6);
    const wy = cy + dy;
    const xa = cx - half;
    const xb = cx + half;
    if (alpha >= 1) {
      if (b.span) b.span(xa, xb, wy, 1, color, 1);
      else for (let wx = xa; wx <= xb; wx++) b.put(wx, wy, color, 1);
      continue;
    }
    // Under full alpha only the row's columns whose dither threshold is under it light: step straight to them.
    for (let c = 0; c < 4; c++) {
      const first = xa + ((c - xa) & 3);
      if (first > xb || th(first, wy) >= alpha) continue;
      if (b.span) b.span(first, xb, wy, 4, color, 1);
      else for (let wx = first; wx <= xb; wx += 4) b.put(wx, wy, color, 1);
    }
  }
}

/**
 * The light (0–1) of texel (x, y) of a glow of radius r (a square 2r + 1 wide, its centre at texel r): a few levels with
 * the Bayer dither between them (core-fall.ts's glow, shared).
 */
export function glowLevel(x: number, y: number, r: number): number {
  const d = Math.hypot(x - r, y - r) / (r + 0.5);
  if (d >= 1) return 0;
  const v = (1 - d) ** 1.5 * 4;
  const base = Math.floor(v);
  const lvl = base + (th(x, y) < v - base ? 1 : 0);
  return Math.min(1, lvl / 4);
}
/** A glow's texels that light, with their level (cached by radius, like the beacon's glows). */
const glowCache = new Lru<number, Float32Array>(64);
const glowMask = (R: number) => glowCache.get(R, () => {
  const S = 2 * R + 1;
  const at: number[] = [];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const v = glowLevel(x, y, R);
      if (v > 0) at.push(x - R, y - R, v);
    }
  }
  return Float32Array.from(at);
});

/** The dithered glow of radius r: light that adds up, brightest at its heart. */
export function glow(b: Brush, x: number, y: number, r: number, color: number, alpha = 1): void {
  if (alpha <= 0.01 || r < 0.5) return;
  const R = Math.max(1, Math.round(r));
  const m = glowMask(R);
  const cx = Math.round(x);
  const cy = Math.round(y);
  const a = Math.min(1, alpha);
  for (let i = 0; i < m.length; i += 3) b.put(cx + m[i]!, cy + m[i + 1]!, color, m[i + 2]! * a);
}

// ---- Light from soft stamps and strokes, in a few colours with the ordered dither between them ----

/** The light being laid (all zero between calls: the band pass wipes what it reads). */
let buf = new Float32Array(1 << 14);
/** Per row, the first and last texel lit (the band pass reads only those). */
let rowLo = new Int32Array(1 << 10);
let rowHi = new Int32Array(1 << 10);
/** Per dither cell and band, the light a texel needs to take that band (per ramp, its last step and falloff). */
const cuts = new WeakMap<Ramp, { step: number; pow: number; thr: Float32Array }>();
function cutsOf(ramp: Ramp, step: number, pow: number): Float32Array {
  const hit = cuts.get(ramp);
  if (hit && hit.step === step && hit.pow === pow && hit.thr.length === 16 * ramp.length) return hit.thr;
  const nb = ramp.length;
  const thr = new Float32Array(16 * nb);
  for (let c = 0; c < 16; c++) {
    const dz = ((BAYER[c]! + 0.5) / 16 - 0.5) * step;
    for (let j = 0; j < nb; j++) {
      const T = ramp[j]![0] - dz;
      thr[c * nb + j] = T <= 0 ? 0 : T ** (1 / pow);
    }
  }
  cuts.set(ramp, { step, pow, thr });
  return thr;
}
/** 1 − √q for q in [0, 1] in 1024 steps: a stamp's falloff without a square root per texel. */
const FALL = Float32Array.from({ length: 1025 }, (_, i) => 1 - Math.sqrt(i / 1024));
/** sin over a turn in 1024 steps: a stroke's ripple without a sine per texel. */
const SIN = Float32Array.from({ length: 1024 }, (_, i) => Math.sin((i / 1024) * TAU));
const SIN_K = 1024 / TAU;
/** How far a merged stroke segment may stray from the path it stands for (texels). */
const STRAY = 0.35;

export interface HeatOptions {
  /** Its light (0–1). */
  alpha?: number;
  /** The falloff: 1 linear, 2 a thin hot heart in a wide halo. */
  pow?: number;
  /** The width of the dither between bands. */
  step?: number;
}

/**
 * A stroke for `heat`: light along a path, as if a stamp were laid at every point of it (no beads however wide).
 * `nodes` is flat [x, y, hw, k, s, …]: the half width, the peak light (0–1) and the distance along the path at each node;
 * between nodes all three run straight. The radius at a point is hw·(1 + wob·sin(s·freq − phase)) + pad.
 */
export interface Stroke {
  nodes: readonly number[];
  pad?: number;
  wob?: number;
  freq?: number;
  phase?: number;
}

/**
 * Clips the x interval [l, r] of a cap's disc on a row to one side of a segment: (p − a)·d = dx·x − e1 at least `bound`
 * (ahead, past b) or at most it (behind a). Widens out = [lo, hi] by what is left.
 */
function capSide(l: number, r: number, dx: number, e1: number, bound: number, ahead: boolean, out: Float64Array): void {
  if (dx === 0) {
    if (ahead ? -e1 < bound : -e1 > bound) return;
  } else {
    const edge = (bound + e1) / dx;
    if (ahead === dx > 0) l = Math.max(l, edge);
    else r = Math.min(r, edge);
  }
  if (l > r) return;
  if (l < out[0]!) out[0] = l;
  if (r > out[1]!) out[1] = r;
}

/**
 * The x interval of row y lit by one segment of a stroke, from (ax, ay) to (bx, by) with reach rho (out = [lo, hi],
 * lo > hi if none): the band along it and the half disc past its end, where the next segment's band starts (so the
 * joint has no gap); the first segment also has the half disc behind its start. Each texel is worked out about once.
 */
function capsuleRow(y: number, ax: number, ay: number, bx: number, by: number, rho: number, first: boolean, out: Float64Array): void {
  const r2 = rho * rho;
  out[0] = Infinity;
  out[1] = -Infinity;
  const dx = bx - ax;
  const dy = by - ay;
  const L2 = dx * dx + dy * dy;
  const ya = y - ay;
  const yb = y - by;
  if (L2 <= 1e-9) {
    if (ya * ya <= r2) {
      const h = Math.sqrt(r2 - ya * ya);
      out[0] = ax - h;
      out[1] = ax + h;
    }
    return;
  }
  // Along the row, (p − a)·d = dx·x − e1 (t is that over L2) and n·(p − a)·L = e2 − dy·x.
  const e1 = dx * ax - dy * ya;
  if (yb * yb <= r2) {
    const h = Math.sqrt(r2 - yb * yb);
    capSide(bx - h, bx + h, dx, e1, L2, true, out);
  }
  if (first && ya * ya <= r2) {
    const h = Math.sqrt(r2 - ya * ya);
    capSide(ax - h, ax + h, dx, e1, 0, false, out);
  }
  // The band: 0 ≤ t ≤ 1 and |n·(p − a)| ≤ ρ.
  let l = -Infinity;
  let h = Infinity;
  if (dx !== 0) {
    const p = e1 / dx;
    const q = (e1 + L2) / dx;
    l = p < q ? p : q;
    h = p < q ? q : p;
  } else if (dy * ya < 0 || dy * ya > L2) h = -Infinity;
  const rl = rho * Math.sqrt(L2);
  const e2 = -dy * ax - dx * ya;
  if (dy !== 0) {
    const p = (e2 - rl) / -dy;
    const q = (e2 + rl) / -dy;
    const pl = p < q ? p : q;
    const ph = p < q ? q : p;
    if (pl > l) l = pl;
    if (ph < h) h = ph;
  } else if (Math.abs(dx * ya) > rl) h = -Infinity;
  if (l <= h) {
    if (l < out[0]!) out[0] = l;
    if (h > out[1]!) out[1] = h;
  }
}
const span = new Float64Array(2);

/** The nodes of a stroke kept once the runs that stay within STRAY of a straight line are merged. */
function simplify(n: readonly number[], pad: number): number[] {
  const count = n.length / 5;
  if (count <= 2) return n.slice();
  const out: number[] = n.slice(0, 5);
  let i = 0;
  while (i < count - 1) {
    let j = i + 1;
    const ax = n[i * 5]!;
    const ay = n[i * 5 + 1]!;
    // Each segment at most as long as the stroke is wide there (its taper and light run straight along it).
    const most = Math.max(8, 2 * (n[i * 5 + 2]! + pad));
    for (let c = j + 1; c < count; c++) {
      const cx = n[c * 5]!;
      const cy = n[c * 5 + 1]!;
      const dx = cx - ax;
      const dy = cy - ay;
      const L = Math.hypot(dx, dy);
      if (L > most) break;
      let ok = true;
      for (let m = i + 1; m < c && ok; m++) {
        const px = n[m * 5]! - ax;
        const py = n[m * 5 + 1]! - ay;
        const off = L > 1e-6 ? Math.abs(px * dy - py * dx) / L : Math.hypot(px, py);
        if (off > STRAY) ok = false;
      }
      if (!ok) break;
      j = c;
    }
    for (let k = 0; k < 5; k++) out.push(n[j * 5 + k]!);
    i = j;
  }
  return out;
}

/**
 * Light from soft stamps (flat [x, y, r, k, …], k its peak 0–1) and strokes along paths, in the bands of `ramp`
 * (hottest first) with an ordered dither where they meet: plasma, accretion discs, ribbons (the demo's G.pfx.heat).
 * Light that adds up (`b` the add brush). Each texel keeps the brightest light over it.
 */
export function heat(b: Brush, st: readonly number[], ramp: Ramp, o: HeatOptions = {}, strokes: readonly Stroke[] = []): void {
  if ((st.length < 4 && strokes.length === 0) || ramp.length === 0) return;
  const pow = o.pow ?? 1;
  const step = o.step ?? 0.14;
  // Below the dimmest band (less half the dither) nothing shows: each stamp only reaches as far as it can light.
  const floor = Math.max(0.001, ramp[ramp.length - 1]![0] - step / 2);
  const inv = 1 / pow;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const grow = (x: number, y: number, r: number) => {
    if (x - r < x0) x0 = x - r;
    if (x + r > x1) x1 = x + r;
    if (y - r < y0) y0 = y - r;
    if (y + r > y1) y1 = y + r;
  };
  for (let i = 0; i + 3 < st.length; i += 4) grow(st[i]!, st[i + 1]!, st[i + 2]!);
  const paths: { n: number[]; pad: number; wob: number; freq: number; phase: number }[] = [];
  for (const s of strokes) {
    if (s.nodes.length < 10) continue;
    const pad = s.pad ?? 0;
    const wob = Math.abs(s.wob ?? 0);
    const n = simplify(s.nodes, pad);
    for (let i = 0; i < n.length; i += 5) grow(n[i]!, n[i + 1]!, n[i + 2]! * (1 + wob) + pad);
    paths.push({ n, pad, wob: s.wob ?? 0, freq: s.freq ?? 0, phase: s.phase ?? 0 });
  }
  if (x0 > x1) return;
  x0 = Math.floor(x0) - 1;
  y0 = Math.floor(y0) - 1;
  x1 = Math.ceil(x1) + 1;
  y1 = Math.ceil(y1) + 1;
  const W = x1 - x0 + 1;
  const H = y1 - y0 + 1;
  const N = W * H;
  if (N > 400000 || N <= 0) return;
  if (buf.length < N) buf = new Float32Array(N * 2);
  const B = buf;
  const fall = FALL;
  const sin = SIN;
  if (rowLo.length < H) {
    rowLo = new Int32Array(H * 2);
    rowHi = new Int32Array(H * 2);
  }
  rowLo.fill(W, 0, H);
  rowHi.fill(-1, 0, H);
  const touch = (y: number, xa: number, xb: number) => {
    const j = y - y0;
    if (xa - x0 < rowLo[j]!) rowLo[j] = xa - x0;
    if (xb - x0 > rowHi[j]!) rowHi[j] = xb - x0;
  };
  // k·(1 − d)^pow = (k^(1/pow)·(1 − d))^pow: keep the brightest of the inner term, raise it once per texel.
  for (let i = 0; i + 3 < st.length; i += 4) {
    const k = st[i + 3]!;
    const r = st[i + 2]!;
    if (k <= floor || r <= 0) continue;
    const sx = st[i]!;
    const sy = st[i + 1]!;
    const kk = k ** inv;
    // Where k·(1 − d)^pow drops under the floor.
    const reach = r * (1 - (floor / k) ** inv);
    const reach2 = reach * reach;
    const rr = r * r;
    const ya = Math.max(y0, Math.ceil(sy - reach));
    const yb = Math.min(y1, Math.floor(sy + reach));
    for (let y = ya; y <= yb; y++) {
      const ddy = y - sy;
      const h = Math.sqrt(Math.max(0, reach2 - ddy * ddy));
      const xa = Math.max(x0, Math.ceil(sx - h));
      const xb = Math.min(x1, Math.floor(sx + h));
      if (xa > xb) continue;
      touch(y, xa, xb);
      const row = (y - y0) * W - x0;
      for (let x = xa; x <= xb; x++) {
        const ddx = x - sx;
        const q = (ddx * ddx + ddy * ddy) / rr;
        if (q >= 1) continue;
        const v = kk * fall[(q * 1024) | 0]!;
        if (v > B[row + x]!) B[row + x] = v;
      }
    }
  }
  // Strokes: each segment a capsule whose width, light and ripple run along it.
  for (const p of paths) {
    const n = p.n;
    const wob = p.wob;
    const pad = p.pad;
    for (let i = 0; i + 9 < n.length; i += 5) {
      const ax = n[i]!;
      const ay = n[i + 1]!;
      const bx = n[i + 5]!;
      const by = n[i + 6]!;
      const ha = n[i + 2]!;
      const hb = n[i + 7]!;
      const ka = n[i + 3]!;
      const kb = n[i + 8]!;
      const kmax = Math.max(ka, kb);
      if (kmax <= floor) continue;
      const rmax = Math.max(ha, hb) * (1 + Math.abs(wob)) + pad;
      if (rmax <= 0) continue;
      const rho = rmax * (1 - (floor / kmax) ** inv);
      const kka = ka > 0 ? ka ** inv : 0;
      const dkk = (kb > 0 ? kb ** inv : 0) - kka;
      const dh = hb - ha;
      const sa = n[i + 4]! * p.freq - p.phase;
      const ds = (n[i + 9]! - n[i + 4]!) * p.freq;
      const dx = bx - ax;
      const dy = by - ay;
      const L2 = dx * dx + dy * dy;
      const invL = L2 > 1e-9 ? 1 / L2 : 0;
      const rho2 = rho * rho;
      const ya = Math.max(y0, Math.ceil(Math.min(ay, by) - rho));
      const yb = Math.min(y1, Math.floor(Math.max(ay, by) + rho));
      for (let y = ya; y <= yb; y++) {
        capsuleRow(y, ax, ay, bx, by, rho, i === 0, span);
        const xa = Math.max(x0, Math.ceil(span[0]!));
        const xb = Math.min(x1, Math.floor(span[1]!));
        if (xa > xb) continue;
        touch(y, xa, xb);
        const py = y - ay;
        const row = (y - y0) * W - x0;
        for (let x = xa; x <= xb; x++) {
          const px = x - ax;
          let t = (px * dx + py * dy) * invL;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = px - t * dx;
          const ey = py - t * dy;
          const d2 = ex * ex + ey * ey;
          if (d2 >= rho2) continue;
          let hw = ha + dh * t;
          if (wob !== 0) hw *= 1 + wob * sin[((sa + ds * t) * SIN_K) & 1023]!;
          const r = hw + pad;
          if (r <= 0) continue;
          const q = d2 / (r * r);
          if (q >= 1) continue;
          const v = (kka + dkk * t) * fall[(q * 1024) | 0]!;
          if (v > B[row + x]!) B[row + x] = v;
        }
      }
    }
  }
  // A texel takes band j where raw^pow + (dither − ½)·step ≥ its threshold: raw against that threshold less the
  // dither, raised to 1/pow once per dither cell and band (no power per texel).
  const nb = ramp.length;
  const thr = cutsOf(ramp, step, pow);
  const alpha = o.alpha ?? 1;
  for (let y = 0; y < H; y++) {
    const lo = rowLo[y]!;
    const hi = rowHi[y]!;
    if (lo > hi) continue;
    const row = y * W;
    const wy = y + y0;
    const cy = (wy & 3) << 2;
    for (let x = lo; x <= hi; x++) {
      const raw = B[row + x]!;
      if (raw <= 0) continue;
      B[row + x] = 0;
      const wx = x + x0;
      const c = (cy | (wx & 3)) * nb;
      for (let j = 0; j < nb; j++) {
        if (raw >= thr[c + j]!) {
          b.put(wx, wy, ramp[j]![1], alpha);
          break;
        }
      }
    }
  }
}

/** A point of a path for `ribbon`: u is 0 at its head and 1 where it is gone. */
export interface PathPoint {
  x: number;
  y: number;
  u: number;
}

export interface RibbonOptions extends HeatOptions {
  /** Its width at the head (world units). */
  w?: number;
  ramp: Ramp;
  /** How fast it narrows towards its tail, and how fast its light fades. */
  taper?: number;
  fade?: number;
  /** How much its width ripples along it (0–1; none with reduced motion). */
  wob?: number;
  /** The clock (seconds): the ripple runs along it. */
  t?: number;
  reduced?: boolean;
}

/** A glowing ribbon along `pts` (head first): an ion trail, a bolide's, a missile's exhaust. Light that adds up. */
export function ribbon(b: Brush, pts: readonly PathPoint[], o: RibbonOptions): void {
  if (pts.length < 2) return;
  const w = o.w ?? 6;
  const taper = o.taper ?? 0.6;
  const fade = o.fade ?? 0.8;
  const wob = o.reduced ? 0 : (o.wob ?? 0);
  const nodes: number[] = [];
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (i > 0) s += Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y);
    const life = Math.max(0, 1 - p.u);
    nodes.push(p.x, p.y, (w * life ** taper) / 2, life ** fade, s);
  }
  heat(b, [], o.ramp, o, [{ nodes, pad: 1.2, wob: wob * 0.35, freq: 0.45, phase: (o.t ?? 0) * 14 }]);
}

/** A path being recorded (the demo's G.pfx.track): `push` every frame, `points` for `ribbon`. */
export interface Track {
  life: number;
  push(x: number, y: number, t: number): void;
  points(t: number): PathPoint[];
  clear(): void;
  readonly length: number;
}

/** Records a path: a point every `step` texels, each forgotten `life` seconds after it was left. */
export function track(life = 0.6, step = 1.5): Track {
  const pts: { x: number; y: number; t: number }[] = [];
  let head: { x: number; y: number; t: number } | null = null;
  return {
    life,
    push(x, y, t) {
      head = { x, y, t };
      const last = pts[0];
      if (!last || Math.hypot(x - last.x, y - last.y) >= step) pts.unshift({ x, y, t });
      while (pts.length && t - pts[pts.length - 1]!.t > this.life) pts.pop();
    },
    points(t) {
      const out: PathPoint[] = head ? [{ x: head.x, y: head.y, u: Math.max(0, (t - head.t) / this.life) }] : [];
      for (const p of pts) out.push({ x: p.x, y: p.y, u: Math.min(1, (t - p.t) / this.life) });
      return out;
    },
    clear() {
      pts.length = 0;
      head = null;
    },
    get length() {
      return pts.length;
    },
  };
}

export interface ReticleOptions {
  color?: number;
  core?: number;
  alpha?: number;
  /** Radians a second (none with reduced motion). */
  spin?: number;
  /** A ring that fills clockwise: the time left (0–1). */
  k?: number;
  /** The evolution's: a second ring with eight ticks. */
  double?: boolean;
  /** It opens from 70 % to full size as it appears (0–1). */
  open?: number;
  reduced?: boolean;
  /** A teammate's: without its soft glow (fewer texels, the same mark). */
  lite?: boolean;
}

/**
 * The player's mark on the ground (the demo's G.pfx.reticle): four L brackets on the corners of a turning square, a
 * thin ring that fills clockwise with the time left, and a steady cross at its centre. It never closes in and never
 * blinks: those are the enemies' warnings. Light that adds up.
 */
export function reticle(b: Brush, x: number, y: number, r: number, t: number, o: ReticleOptions = {}): void {
  const color = o.color ?? 0x6fe3ff;
  const core = o.core ?? WHITE;
  const alpha = o.alpha ?? 1;
  const k0 = clamp01(o.open ?? 1);
  const open = 1 - (1 - k0) ** 3;
  const spin = o.reduced ? 0 : (o.spin ?? 1.4);
  const R = r * (0.7 + 0.3 * open);
  const a = t * spin + Math.PI / 4;
  if (!o.lite) glow(b, x, y, R * 0.95, color, 0.16 * alpha);
  const leg = Math.max(2, R * 0.42);
  for (let q = 0; q < 4; q++) {
    const ca = a + (q * Math.PI) / 2;
    const kx = x + Math.cos(ca) * R;
    const ky = y + Math.sin(ca) * R;
    for (const side of [-1, 1]) {
      const na = ca + (side * (Math.PI * 3)) / 4;
      line(b, kx, ky, kx + Math.cos(na) * leg, ky + Math.sin(na) * leg, color, alpha);
    }
    px(b, kx, ky, core, 1, alpha);
  }
  const ir = Math.max(2, R * 0.5);
  ring(b, x, y, ir, color, 0.35 * alpha, 1);
  if (o.k !== undefined && o.k > 0) ring(b, x, y, ir, core, alpha, 1, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, o.k));
  if (o.double) {
    const d = -a * 0.7;
    for (let q = 0; q < 8; q++) {
      const ta = d + (q * Math.PI) / 4;
      line(b, x + Math.cos(ta) * (R + 3), y + Math.sin(ta) * (R + 3), x + Math.cos(ta) * (R + 6), y + Math.sin(ta) * (R + 6), color, 0.8 * alpha);
    }
    ring(b, x, y, R + 4.5, color, 0.22 * alpha, 1);
  }
  px(b, x, y, core, 1, alpha);
  for (const [dx, dy] of [
    [2, 0],
    [-2, 0],
    [0, 2],
    [0, -2],
  ] as const) {
    px(b, x + dx, y + dy, color, 1, 0.8 * alpha);
  }
}

// ---- The light sheets (art/fx/paint-fx.lua's fx-*: the blast, the spark, the flare, the muzzle), on the texels ----

interface SheetFrame {
  /** Flat [dx, dy, colour, …] of its texels from its anchor; `tint` marks the body (tinted), not the white heart. */
  at: Int32Array;
  tint: Uint8Array;
}
/**
 * A sprite the kit stamps on the texels: the light sheets (fx-boom, fx-spark, fx-flare, fx-muzzle, each a greyscale body
 * and its `-core`, the white heart) and any other sprite whole (a lance's or a disc's afterimage, tinted).
 */
export type SheetName = string;
const sheets = new Map<SheetName, SheetFrame[]>();
function sheetOf(name: SheetName): SheetFrame[] {
  let out = sheets.get(name);
  if (out) return out;
  const body = SPRITES[name];
  const heart = SPRITES[`${name}-core`];
  out = !body
    ? []
    : body.frames.map((rows, f) => {
        const at: number[] = [];
        const tint: number[] = [];
        for (const [def, grid, tinted] of [
          [body, rows, 1],
          ...(heart ? ([[heart, heart.frames[f] ?? [], 0]] as const) : []),
        ] as const) {
          grid.forEach((row, y) => {
            for (let x = 0; x < row.length; x++) {
              const c = def.palette[row[x]!];
              if (!c) continue;
              at.push(x - Math.floor(def.w * def.anchor[0]), y - Math.floor(def.h * def.anchor[1]), Number.parseInt(c.slice(1), 16));
              tint.push(tinted);
            }
          });
        }
        return { at: Int32Array.from(at), tint: Uint8Array.from(tint) };
      });
  sheets.set(name, out);
  return out;
}
/** How many frames a sheet has. */
export const sheetFrames = (name: SheetName) => sheetOf(name).length;
/** `c` multiplied by `tint` (Pixi's tint: white takes it, greys darken it). */
const multiply = (c: number, tint: number) =>
  ((((c >> 16) & 255) * ((tint >> 16) & 255)) / 255) << 16 | ((((c >> 8) & 255) * ((tint >> 8) & 255)) / 255) << 8 | (((c & 255) * (tint & 255)) / 255);

/**
 * Frame `f` of light sheet `name` at (x, y), `scale` texels a pixel, its body tinted, turned by `rot` (radians, to the
 * nearest texel). Matter with the over brush (the blast), light with the add brush (a spark, a flare, a muzzle).
 */
export function sheetAt(b: Brush, name: SheetName, f: number, x: number, y: number, scale: number, tint: number, alpha: number, rot = 0): void {
  const fr = sheetOf(name)[f];
  if (!fr || alpha <= 0) return;
  const cx = Math.round(x);
  const cy = Math.round(y);
  const a = Math.min(1, alpha);
  const turn = rot !== 0;
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  for (let i = 0, j = 0; i < fr.at.length; i += 3, j++) {
    const c = fr.tint[j] ? multiply(fr.at[i + 2]!, tint) | 0 : fr.at[i + 2]!;
    const dx = fr.at[i]!;
    const dy = fr.at[i + 1]!;
    if (turn) {
      b.put(cx + Math.round(dx * cs - dy * sn), cy + Math.round(dx * sn + dy * cs), c, a);
      continue;
    }
    const bx = cx + dx * scale;
    const by = cy + dy * scale;
    for (let v = 0; v < scale; v++) for (let u = 0; u < scale; u++) b.put(bx + u, by + v, c, a);
  }
}

/** Frame `f` of the pixel blast at (x, y), `scale` texels a pixel, its body tinted. Matter (`b` the over brush). */
export function boomAt(b: Brush, f: number, x: number, y: number, scale: number, tint: number, alpha: number): void {
  sheetAt(b, 'fx-boom', f, x, y, scale, tint, alpha);
}

// ---- Streaks, dotted lines, the crit's star ----

/**
 * A streak behind (x, y) along `ang`, `len` texels: its colours from the head back to the tail, the tail's half dithered
 * away, in three steps of light (the demo's streak). Light (`b` the add brush).
 */
export function streak(b: Brush, x: number, y: number, ang: number, len: number, cols: readonly number[], alpha = 1): void {
  if (alpha <= 0 || len < 1 || cols.length === 0) return;
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  let lx = NaN;
  let ly = NaN;
  for (let i = 0; i <= len; i++) {
    const qx = Math.round(x - ux * i);
    const qy = Math.round(y - uy * i);
    if (qx === lx && qy === ly) continue;
    lx = qx;
    ly = qy;
    const f = i / len;
    if (f > 0.5 && th(qx, qy) < (f - 0.5) * 2) continue;
    const c = cols[Math.min(cols.length - 1, Math.floor(f * cols.length))]!;
    b.put(qx, qy, c, Math.min(1, alpha * (f < 0.34 ? 1 : f < 0.67 ? 0.7 : 0.4)));
  }
}

/** A dotted ring: one texel every `every` along it. */
export function dotRing(b: Brush, x: number, y: number, r: number, color: number, alpha: number, every = 3, turn = 0): void {
  if (alpha <= 0 || r < 1) return;
  const n = Math.max(3, Math.floor((TAU * r) / every));
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * TAU;
    b.put(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), color, Math.min(1, alpha));
  }
}

/** A dotted line: one texel every `every` along it. */
export function dotLine(b: Brush, x0: number, y0: number, x1: number, y1: number, color: number, alpha: number, every = 3): void {
  if (alpha <= 0) return;
  const d = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(1, Math.floor(d / every));
  for (let i = 0; i <= n; i++) b.put(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), color, Math.min(1, alpha));
}

/** The crit's four-point star (the demo's STAR and STAR_SMALL): s the Solar gold, w its white-hot heart. */
const STAR = ['...s...', '...s...', '..sws..', 'sswwwss', '..sws..', '...s...', '...s...'];
const STAR_SMALL = ['..s..', '.sws.', 'swwws', '.sws.', '..s..'];
export const STAR_GOLD = 0xffc94a;
export const STAR_HEART = 0xfff6d8;
/** The crit's gold star at (x, y), the big one or the small one it shrinks to. Matter (`b` the over brush). */
export function star(b: Brush, x: number, y: number, big: boolean, alpha = 1): void {
  if (alpha <= 0) return;
  const rows = big ? STAR : STAR_SMALL;
  const h = rows.length >> 1;
  const cx = Math.round(x);
  const cy = Math.round(y);
  for (let j = 0; j < rows.length; j++) {
    const row = rows[j]!;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === 's') b.put(cx + i - h, cy + j - h, STAR_GOLD, Math.min(1, alpha));
      else if (ch === 'w') b.put(cx + i - h, cy + j - h, STAR_HEART, Math.min(1, alpha));
    }
  }
}

// ---- The particle system ----

/** The shared blast's three sizes (the demo's G.pfx.BLAST): its radius, pixel-blast scale, ring width, sparks, embers. */
export const BLAST: Record<BlastSize, { R: number; boom: number; w: number; sparks: number; motes: number; life: number; len: number }> = {
  s: { R: 14, boom: 1, w: 1, sparks: 7, motes: 3, life: 0.3, len: 2 },
  m: { R: 26, boom: 2, w: 2, sparks: 13, motes: 5, life: 0.38, len: 3 },
  l: { R: 44, boom: 3, w: 3, sparks: 22, motes: 9, life: 0.48, len: 4 },
};
/** Big blasts within this many seconds count as at once. */
const BIG_WINDOW = 0.45;
const BIG_MAX = 2;

type Kind = 'spark' | 'mote' | 'ember' | 'puff' | 'pixel' | 'orbit' | 'bolt' | 'home';
/** Light sheets and crit stars at once (the oldest goes first): a storm of hits stays within a frame. */
const SHEET_MAX = 64;
const STAR_MAX = 12;
/** A hit's spark, a crit's star (seconds). */
const HIT_LIFE = 0.28;
const STAR_LIFE = 0.55;

/** A particle (pooled): its kind decides how it moves and how it is drawn. */
interface Particle {
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  c: number;
  c2: number;
  hot: number;
  s: number;
  drag: number;
  gy: number;
  len: number;
  al: number;
  r0: number;
  r1: number;
  flame: number;
  seed: number;
  tones: Tones | null;
  /** An orbiting mote (a well's): its centre, angle, radius, turn, fall and the heart where it ends. */
  cx: number;
  cy: number;
  ang: number;
  rad: number;
  spin: number;
  sink: number;
  core: number;
  /** Drawn on the floor's layer (a well's motes, a trail's crackles), not over the fauna. */
  under: boolean;
  /** A count of the group it belongs to (a well's motes), kept while it lives. */
  group: { n: number } | null;
  /** A mote flying home: where to (the caller keeps it up to date). */
  to: { x: number; y: number } | null;
}

interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  age: number;
  life: number;
  c: number;
  w: number;
  ease: boolean;
  al: number;
}
interface Flash {
  x: number;
  y: number;
  r: number;
  age: number;
  life: number;
  c: number;
  al: number;
  solid: boolean;
  shrink: boolean;
}
interface Boom {
  x: number;
  y: number;
  sc: number;
  age: number;
  life: number;
  tint: number;
  al: number;
}
interface Sheet {
  name: SheetName;
  x: number;
  y: number;
  age: number;
  life: number;
  tint: number;
  rot: number;
  glow: number;
  al: number;
}
interface Star {
  x: number;
  y: number;
  age: number;
  life: number;
  al: number;
}

type Span = number | readonly [number, number];

export interface SparkOptions {
  n?: number;
  color?: number;
  hot?: number;
  speed?: number;
  angle?: number;
  spread?: number;
  life?: Span;
  len?: number;
  gy?: number;
  drag?: number;
  alpha?: number;
  s?: number;
  /** Out of a ring of this radius. */
  r?: number;
}
export interface MoteOptions {
  n?: number;
  color?: number;
  c2?: number;
  radius?: number;
  speed?: number;
  rise?: number;
  life?: Span;
  drag?: number;
  gy?: number;
  alpha?: number;
  s?: number;
  under?: boolean;
}
export interface EmberOptions {
  n?: number;
  tones: Tones;
  radius?: number;
  speed?: number;
  rise?: number;
  life?: Span;
  drag?: number;
  gy?: number;
  alpha?: number;
  under?: boolean;
}
export interface PuffOptions {
  n?: number;
  flame?: number;
  smoke?: number;
  r0?: number;
  r1?: number;
  speed?: number;
  angle?: number;
  spread?: number;
  life?: Span;
  flameShare?: number;
  rise?: number;
  drag?: number;
  alpha?: number;
}
export interface OrbitOptions {
  ang: number;
  rad: number;
  spin: number;
  sink: number;
  core: number;
  color: number;
  /** Its short streak behind it. */
  tail: number;
  life?: number;
  alpha?: number;
  /** A count its group keeps (a well's motes: it stops at its cap). */
  group?: { n: number };
}

export interface PlayerFx {
  /** Particles alive now (every player effect's). */
  readonly count: number;
  readonly budget: number;
  /** Light sheets (hits, flares, muzzles) and crit stars playing now. */
  readonly sheets: number;
  readonly stars: number;
  setReduced(on: boolean): void;
  sparks(x: number, y: number, o: SparkOptions, who: Who): void;
  motes(x: number, y: number, o: MoteOptions, who: Who): void;
  embers(x: number, y: number, o: EmberOptions, who: Who): void;
  puffs(x: number, y: number, o: PuffOptions, who: Who): void;
  /** A mote that spirals into (cx, cy) until it reaches `core` (a well's), on the floor's layer. */
  orbit(cx: number, cy: number, o: OrbitOptions, who: Who): void;
  /** A tiny broken bolt of three segments (a trail's crackle), on the floor's layer, for a tenth of a second. */
  bolt(x: number, y: number, color: number, who: Who): void;
  ring(x: number, y: number, o: { r0?: number; r1?: number; life?: number; color?: number; width?: number; delay?: number; ease?: boolean; alpha?: number }, who: Who): void;
  flash(x: number, y: number, o: { r?: number; life?: number; color?: number; delay?: number; solid?: boolean; shrink?: boolean; alpha?: number }, who: Who): void;
  boom(x: number, y: number, o: { scale?: number; life?: number; tint?: number; delay?: number; alpha?: number }, who: Who): void;
  /**
   * A light sheet played once at (x, y) over `life` seconds (a flare, a muzzle flash turned by `rot`), with a soft glow
   * of radius `glow` over its first third. At most SHEET_MAX at once.
   */
  sheet(x: number, y: number, o: { name: SheetName; life: number; tint: number; rot?: number; glow?: number; alpha?: number }, who: Who): void;
  /** A hit on an enemy (the demo's Sparks): the spark in the weapon's light; a crit adds the gold star that rises. */
  hit(x: number, y: number, tint: number, crit: boolean, who: Who): void;
  /** A square of light flying off at (vx, vy) and slowing down (a hologram's pixels as it goes off), at most `room`. */
  dot(x: number, y: number, vx: number, vy: number, o: { color: number; life: number; s?: number; drag?: number }, who: Who): void;
  /** A mote that flies home to `to` (the caller keeps it where its probe is) and pops there in a small ring. */
  home(x: number, y: number, to: { x: number; y: number }, color: number, who: Who): void;
  /**
   * The shared player blast at (x, y): `size` (a third big one within BIG_WINDOW goes medium), the element's light, an
   * optional radius. Returns the size it went off at. Only the big one shakes, and only yours.
   */
  blast(x: number, y: number, size: BlastSize, tones: Tones, who: Who, o?: { radius?: number }): BlastSize;
  /** Calls `fn` `rate` times a second (by `who`'s density and reduced motion), its count kept under `key`. */
  emit(key: number, dt: number, rate: number, fn: () => void, who: Who): void;
  /** A random number in [0, 1) from the kit's own sequence (steady screenshots). */
  rnd(): number;
  update(dt: number): void;
  /** Its floor-layer particles (a well's motes, a trail's crackles). */
  drawUnder(r: Raster, clock: number): void;
  /** Everything else: smoke, flashes, pixel blasts, rings, sparks, motes, embers. */
  draw(r: Raster): void;
  clear(): void;
}

/**
 * The particle system every player effect shares (the demo's G.pfx.system): pooled, one budget with your probe's
 * first, a teammate's thinner and dimmer, deterministic (its own LCG, never Math.random).
 */
export function createPlayerFx(opts: { budget?: number; seed?: number; shake?: (amount: number) => void } = {}): PlayerFx {
  let seed = (opts.seed ?? 12345) & 0x7fffffff || 1;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x80000000;
  };
  const R2 = (a: number, b: number) => a + (b - a) * rnd();
  const span = (v: Span | undefined, a: number, b: number) => (v === undefined ? R2(a, b) : typeof v === 'number' ? v : R2(v[0], v[1]));
  const budget = opts.budget ?? PLAYER_FX_BUDGET;
  let reduced = false;
  const list: Particle[] = [];
  const pool: Particle[] = [];
  const rings: Ring[] = [];
  const flashes: Flash[] = [];
  const booms: Boom[] = [];
  const sheetsOn: Sheet[] = [];
  const stars: Star[] = [];
  const acc = new Map<number, { due: number; at: number }>();
  let frame = 0;
  let clock = 0;
  const bigs: number[] = [];

  /** Room for `who` now: yours up to the budget, a teammate's up to their share. */
  const room = (who: Who) => Math.max(0, Math.floor(who.mine ? budget : budget * MATE_SHARE) - list.length);
  /** How many of n to spawn now (density, reduced motion, room; the fraction by chance). */
  const many = (n: number, who: Who) => Math.max(0, Math.min(room(who), Math.floor(n * who.density * (reduced ? 0.5 : 1) + rnd())));
  const spawn = (p: Partial<Particle> & { kind: Kind; x: number; y: number }): Particle => {
    const q = pool.pop() ?? ({} as Particle);
    q.kind = p.kind;
    q.x = p.x;
    q.y = p.y;
    q.vx = p.vx ?? 0;
    q.vy = p.vy ?? 0;
    q.age = 0;
    q.life = p.life ?? 0.4;
    q.c = p.c ?? 0x6fe3ff;
    q.c2 = p.c2 ?? -1;
    q.hot = p.hot ?? WHITE;
    q.s = p.s ?? 1;
    q.drag = p.drag ?? 4;
    q.gy = p.gy ?? 0;
    q.len = p.len ?? 3;
    q.al = p.al ?? 1;
    q.r0 = p.r0 ?? 1;
    q.r1 = p.r1 ?? 3;
    q.flame = p.flame ?? 0;
    q.seed = rnd() * 100;
    q.tones = p.tones ?? null;
    q.cx = p.cx ?? 0;
    q.cy = p.cy ?? 0;
    q.ang = p.ang ?? 0;
    q.rad = p.rad ?? 0;
    q.spin = p.spin ?? 0;
    q.sink = p.sink ?? 0;
    q.core = p.core ?? 0;
    q.under = p.under ?? false;
    q.group = p.group ?? null;
    q.to = p.to ?? null;
    if (q.group) q.group.n++;
    list.push(q);
    return q;
  };

  const sys: PlayerFx = {
    get count() {
      return list.length;
    },
    get sheets() {
      return sheetsOn.length;
    },
    get stars() {
      return stars.length;
    },
    budget,
    setReduced(on) {
      reduced = on;
    },
    sparks(x, y, o, who) {
      const n = many(o.n ?? 8, who);
      const sp = o.speed ?? 120;
      for (let i = 0; i < n; i++) {
        const a = o.angle !== undefined ? o.angle + (rnd() - 0.5) * (o.spread ?? 0.8) : rnd() * TAU;
        const v = sp * R2(0.45, 1.1);
        const r = o.r ?? 0;
        spawn({
          kind: 'spark',
          x: x + Math.cos(a) * r,
          y: y + Math.sin(a) * r,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          life: span(o.life, 0.22, 0.45),
          c: o.color ?? 0x6fe3ff,
          hot: o.hot ?? WHITE,
          drag: o.drag ?? 5.5,
          gy: o.gy ?? 0,
          len: o.len ?? 3,
          al: (o.alpha ?? 1) * who.alpha,
          s: o.s ?? 1,
        });
      }
    },
    motes(x, y, o, who) {
      const n = many(o.n ?? 6, who);
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU;
        const d = (o.radius ?? 6) * Math.sqrt(rnd());
        const v = (o.speed ?? 8) * R2(0.3, 1);
        spawn({
          kind: 'mote',
          x: x + Math.cos(a) * d,
          y: y + Math.sin(a) * d,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - (o.rise ?? 6),
          life: span(o.life, 0.5, 1),
          c: o.color ?? 0xbfe3ff,
          c2: o.c2 ?? -1,
          drag: o.drag ?? 1.2,
          gy: o.gy ?? 0,
          al: (o.alpha ?? 1) * who.alpha,
          s: o.s ?? (rnd() < 0.3 ? 2 : 1),
          under: o.under ?? false,
        });
      }
    },
    embers(x, y, o, who) {
      const n = many(o.n ?? 6, who);
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU;
        const d = (o.radius ?? 6) * Math.sqrt(rnd());
        const v = (o.speed ?? 14) * R2(0.3, 1);
        spawn({
          kind: 'ember',
          x: x + Math.cos(a) * d,
          y: y + Math.sin(a) * d,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - (o.rise ?? 10),
          life: span(o.life, 0.5, 0.9),
          tones: o.tones,
          drag: o.drag ?? 2,
          gy: o.gy ?? -4,
          al: (o.alpha ?? 1) * who.alpha,
          s: rnd() < 0.35 ? 2 : 1,
          under: o.under ?? false,
        });
      }
    },
    puffs(x, y, o, who) {
      const n = many(o.n ?? 1, who);
      for (let i = 0; i < n; i++) {
        const a = o.angle !== undefined ? o.angle + (rnd() - 0.5) * (o.spread ?? 0.9) : rnd() * TAU;
        const v = (o.speed ?? 6) * R2(0.4, 1);
        spawn({
          kind: 'puff',
          x: x + (rnd() - 0.5) * 2,
          y: y + (rnd() - 0.5) * 2,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - (o.rise ?? 3),
          life: span(o.life, 0.45, 0.8),
          c: o.flame ?? FLAME,
          c2: o.smoke ?? SMOKE[1],
          r0: o.r0 ?? 1,
          r1: o.r1 ?? 3,
          flame: o.flameShare ?? 0.2,
          drag: o.drag ?? 2.5,
          al: (o.alpha ?? 1) * who.alpha,
        });
      }
    },
    orbit(cx, cy, o, who) {
      if (room(who) <= 0) return;
      spawn({
        kind: 'orbit',
        x: cx + Math.cos(o.ang) * o.rad,
        y: cy + Math.sin(o.ang) * o.rad,
        life: o.life ?? 6,
        c: o.color,
        c2: o.tail,
        al: (o.alpha ?? 1) * who.alpha,
        cx,
        cy,
        ang: o.ang,
        rad: o.rad,
        spin: o.spin,
        sink: o.sink,
        core: o.core,
        drag: 0,
        under: true,
        group: o.group,
      });
    },
    bolt(x, y, color, who) {
      if (reduced || room(who) <= 0) return;
      spawn({ kind: 'bolt', x, y, life: 0.1, c: color, ang: rnd() * TAU, seed: 0, al: who.alpha, drag: 0, under: true });
      list[list.length - 1]!.seed = Math.floor(rnd() * 1e6);
    },
    ring(x, y, o, who) {
      rings.push({ x, y, r0: o.r0 ?? 2, r1: o.r1 ?? 20, age: -(o.delay ?? 0), life: o.life ?? 0.35, c: o.color ?? 0x6fe3ff, w: o.width ?? 1, ease: o.ease !== false, al: (o.alpha ?? 1) * who.alpha });
    },
    flash(x, y, o, who) {
      flashes.push({ x, y, r: o.r ?? 10, age: -(o.delay ?? 0), life: o.life ?? 0.2, c: o.color ?? WHITE, al: (o.alpha ?? 1) * who.alpha, solid: !!o.solid, shrink: o.shrink !== false });
    },
    boom(x, y, o, who) {
      booms.push({ x, y, sc: Math.max(1, Math.round(o.scale ?? 2)), age: -(o.delay ?? 0), life: o.life ?? 0.36, tint: o.tint ?? 0x6fe3ff, al: (o.alpha ?? 1) * who.alpha });
    },
    sheet(x, y, o, who) {
      if (sheetsOn.length >= SHEET_MAX) sheetsOn.shift();
      sheetsOn.push({ name: o.name, x, y, age: 0, life: o.life, tint: o.tint, rot: o.rot ?? 0, glow: o.glow ?? 0, al: (o.alpha ?? 1) * who.alpha });
    },
    hit(x, y, tint, crit, who) {
      sys.sheet(x, y, { name: 'fx-spark', life: HIT_LIFE, tint, glow: 5 }, who);
      if (!crit) return;
      if (stars.length >= STAR_MAX) stars.shift();
      stars.push({ x, y, age: 0, life: STAR_LIFE, al: who.alpha });
    },
    dot(x, y, vx, vy, o, who) {
      if (room(who) <= 0) return;
      spawn({ kind: 'mote', x, y, vx, vy, life: o.life, c: o.color, s: o.s ?? 1, drag: o.drag ?? 5, al: who.alpha });
    },
    home(x, y, to, color, who) {
      if (room(who) <= 0) return;
      spawn({ kind: 'home', x, y, vx: (rnd() - 0.5) * 60, vy: -30 - rnd() * 30, life: 1.4, c: color, drag: 3, al: who.alpha, to });
    },
    blast(x, y, size, T, who, o = {}) {
      let at = size;
      if (at === 'l') {
        while (bigs.length && clock - bigs[0]! > BIG_WINDOW) bigs.shift();
        if (bigs.length >= BIG_MAX) at = 'm';
        else bigs.push(clock);
      }
      const b = BLAST[at];
      const R = o.radius && at === size ? o.radius : o.radius ? Math.min(o.radius, BLAST.m.R * 1.15) : b.R;
      const k = R / b.R;
      sys.flash(x, y, { r: Math.max(2, R * 0.24), life: 0.07, color: T.core, solid: true }, who);
      sys.flash(x, y, { r: R * 0.8, life: 0.15, color: T.hot, alpha: 0.7 }, who);
      sys.boom(x, y, { scale: Math.max(1, Math.round(b.boom * k)), life: 0.4, tint: T.c }, who);
      sys.ring(x, y, { r0: R * 0.3, r1: R * 1.12, life: b.life, color: T.c, width: b.w }, who);
      sys.ring(x, y, { r0: R * 0.2, r1: R * 0.8, life: b.life * 0.42, color: T.core, width: 1, alpha: 0.9 }, who);
      sys.sparks(x, y, { n: b.sparks, color: T.c, hot: T.core, speed: R * 7.5, len: b.len + 1, life: [0.22, 0.46], s: at === 's' ? 1 : 2 }, who);
      // The afterglow is yours only: a teammate's blast is the same, without its widest light.
      if (who.mine) sys.flash(x, y, { r: R * 0.72, life: 0.55, delay: 0.05, color: T.c, alpha: 0.42 }, who);
      sys.embers(x, y, { n: b.motes, tones: T, radius: R * 0.45, rise: 12, speed: R * 0.9, life: [0.5, 0.95] }, who);
      if (at === 'l' && who.mine && !reduced) opts.shake?.(3);
      return at;
    },
    emit(key, dt, rate, fn, who) {
      const e = acc.get(key) ?? { due: 0, at: frame };
      e.due += dt * rate * who.density * (reduced ? 0.5 : 1);
      e.at = frame;
      let guard = 0;
      while (e.due >= 1 && guard++ < 64) {
        e.due -= 1;
        fn();
      }
      e.due = Math.min(e.due, 1);
      acc.set(key, e);
    },
    rnd,
    update(dt) {
      clock += dt;
      frame++;
      for (const [key, e] of acc) if (frame - e.at > 2) acc.delete(key);
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]!;
        p.age += dt;
        let gone = p.age >= p.life;
        if (!gone && p.kind === 'home' && p.to) {
          // Pulled home harder the longer it flies; it pops where its probe is.
          const dx = p.to.x - p.x;
          const dy = p.to.y - p.y;
          const d = Math.hypot(dx, dy) || 1;
          p.vx += (dx / d) * 700 * dt;
          p.vy += (dy / d) * 700 * dt;
          const k = Math.exp(-p.drag * dt);
          p.vx *= k;
          p.vy *= k;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (d < 5) {
            gone = true;
            rings.push({ x: p.to.x, y: p.to.y, r0: 3, r1: 11, age: 0, life: 0.18, c: p.c, w: 1, ease: true, al: p.al });
          }
        } else if (!gone && p.kind === 'orbit') {
          // Spiralling in, faster the closer it gets (the demo's well motes).
          p.rad -= p.sink * dt * (1 + 10 / Math.max(p.rad, 4));
          p.ang += p.spin * dt * (1 + 34 / Math.max(p.rad, 5));
          p.x = p.cx + Math.cos(p.ang) * p.rad;
          p.y = p.cy + Math.sin(p.ang) * p.rad;
          gone = p.rad <= p.core;
        } else if (!gone) {
          const k = Math.exp(-p.drag * dt);
          p.vx *= k;
          p.vy *= k;
          p.vy += p.gy * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
        if (gone) {
          if (p.group) p.group.n--;
          p.group = null;
          pool.push(p);
          list[i] = list[list.length - 1]!;
          list.pop();
        }
      }
      for (const arr of [rings, flashes, booms, sheetsOn, stars] as { age: number; life: number }[][]) {
        for (let i = arr.length - 1; i >= 0; i--) {
          arr[i]!.age += dt;
          if (arr[i]!.age >= arr[i]!.life) arr.splice(i, 1);
        }
      }
    },
    drawUnder(r, at) {
      for (const p of list) {
        if (!p.under) continue;
        if (p.kind === 'orbit') {
          const a = clamp01(p.age / 0.15) * clamp01((p.rad - p.core) / 6) * p.al;
          px(r.add, p.cx + Math.cos(p.ang - 0.12) * (p.rad + 1.5), p.cy + Math.sin(p.ang - 0.12) * (p.rad + 1.5), p.c2, 1, 0.5 * a);
          px(r.add, p.x, p.y, p.c, 1, a);
        } else if (p.kind === 'bolt') {
          // Three short broken segments, redrawn a little differently 30 times a second.
          let s = (p.seed + Math.floor(at * 30) * 7919) & 0x7fffffff;
          const next = () => {
            s = (s * 1103515245 + 12345) & 0x7fffffff;
            return s / 0x80000000;
          };
          let x = p.x;
          let y = p.y;
          for (let k = 0; k < 3; k++) {
            const a = p.ang + (next() - 0.5) * 1.6;
            const L = 2 + next() * 3;
            const nx = x + Math.cos(a) * L;
            const ny = y + Math.sin(a) * L;
            line(r.add, x, y, nx, ny, k === 0 ? WHITE : p.c, (1 - p.age / p.life) * p.al);
            x = nx;
            y = ny;
          }
        } else drawLight(r, p);
      }
    },
    draw(r) {
      // Smoke first (it is matter, not light), then the light that adds up.
      for (const p of list) {
        if (p.under || (p.kind !== 'puff' && p.kind !== 'pixel')) continue;
        const f = p.age / p.life;
        if (p.kind === 'pixel') {
          px(r.over, p.x, p.y, p.c, p.s, (1 - f) * p.al);
          continue;
        }
        if (f < p.flame) continue;
        const g = (f - p.flame) / (1 - p.flame);
        const col = g < 0.35 ? mixColor(SMOKE[0], p.c2, g / 0.35) : mixColor(p.c2, SMOKE[2], (g - 0.35) / 0.65);
        disc(r.over, p.x, p.y, p.r0 + (p.r1 - p.r0) * (1 - (1 - g) ** 3), col, (1 - g) ** 1.3 * 0.7 * p.al);
      }
      for (const fl of flashes) {
        if (fl.age < 0) continue;
        const k = fl.age / fl.life;
        const rad = fl.r * (fl.shrink ? 1 - 0.45 * k : 1);
        if (fl.solid) {
          disc(r.add, fl.x, fl.y, rad, fl.c, (1 - k) * fl.al);
          glow(r.add, fl.x, fl.y, rad * 1.6, fl.c, (1 - k) * 0.6 * fl.al);
        } else glow(r.add, fl.x, fl.y, rad, fl.c, (1 - k) ** 1.4 * fl.al);
      }
      for (const b of booms) {
        if (b.age < 0) continue;
        const f = Math.floor((b.age / b.life) * 6);
        if (f > 5) continue;
        boomAt(r.over, f, b.x, b.y, b.sc, b.tint, b.al);
      }
      for (const g of rings) {
        if (g.age < 0) continue;
        const k = g.age / g.life;
        const rad = g.r0 + (g.r1 - g.r0) * (g.ease ? 1 - (1 - k) ** 3 : k);
        ring(r.add, g.x, g.y, rad, g.c, (1 - k * k) * g.al, Math.max(1, Math.round(g.w * (1 - k * 0.6))));
      }
      for (const h of sheetsOn) {
        const k = h.age / h.life;
        const n = sheetFrames(h.name);
        if (h.glow > 0 && k < 0.36) glow(r.add, h.x, h.y, h.glow, h.tint, 0.7 * (1 - k / 0.36) * h.al);
        sheetAt(r.add, h.name, Math.min(n - 1, Math.floor(k * n)), h.x, h.y, 1, h.tint, h.al, h.rot);
      }
      for (const st of stars) {
        // The gold star rises and shrinks in steps, over a short glow of gold.
        const k = st.age / st.life;
        const rise = reduced ? 0 : 7 * (1 - (1 - Math.min(1, k * 1.6)) ** 3);
        if (st.age < 0.4) glow(r.add, st.x, st.y - 6 - (reduced ? 0 : st.age * 12), 4, STAR_GOLD, 0.6 * (1 - st.age / 0.4) * st.al);
        star(r.over, st.x, st.y - 6 - rise, k < 0.45, (k < 0.5 ? 1 : k < 0.8 ? 0.6 : 0.3) * st.al);
      }
      for (const p of list) if (!p.under && p.kind !== 'pixel') drawLight(r, p);
    },
    clear() {
      for (const p of list) if (p.group) p.group.n--;
      pool.push(...list);
      list.length = 0;
      rings.length = 0;
      flashes.length = 0;
      booms.length = 0;
      sheetsOn.length = 0;
      stars.length = 0;
      acc.clear();
      bigs.length = 0;
    },
  };

  /** A particle's light: a puff's flame, a spark with its streak, an ember cooling, a twinkling mote. */
  function drawLight(r: Raster, p: Particle): void {
    const f = p.age / p.life;
    if (p.kind === 'puff') {
      if (f >= p.flame) return;
      const g = f / p.flame;
      px(r.add, p.x, p.y, g < 0.4 ? WHITE : mixColor(0xfff3c4, p.c, (g - 0.4) / 0.6), 2, p.al);
      return;
    }
    const a = (1 - f) * p.al;
    if (p.kind === 'spark') {
      const sp = Math.hypot(p.vx, p.vy);
      const L = Math.min(p.len, sp * 0.03);
      if (L >= 1) {
        const ux = p.vx / sp;
        const uy = p.vy / sp;
        const n = Math.round(L);
        for (let j = n; j >= 1; j--) px(r.add, p.x - ux * j, p.y - uy * j, mixColor(p.hot, p.c, Math.min(1, j / n + f)), 1, a * (1 - j / (n + 2)));
      }
      px(r.add, p.x, p.y, f < 0.3 ? p.hot : mixColor(p.hot, p.c, Math.min(1, (f - 0.3) / 0.4)), f < 0.5 ? p.s : 1, a);
    } else if (p.kind === 'ember' && p.tones) {
      const T = p.tones;
      const c = f < 0.15 ? T.core : f < 0.4 ? mixColor(T.hot, T.c, (f - 0.15) / 0.25) : mixColor(T.c, T.lo, (f - 0.4) / 0.6);
      px(r.add, p.x, p.y, c, f < 0.3 ? p.s : 1, a);
    } else if (p.kind === 'home') {
      glow(r.add, p.x, p.y, 3, p.c, 0.6 * p.al);
      px(r.add, p.x, p.y, WHITE, 1, 0.9 * p.al);
    } else if (p.kind === 'mote') {
      const tw = reduced ? 1 : 0.55 + 0.45 * Math.sin(p.age * 26 + p.seed);
      px(r.add, p.x, p.y, p.c2 >= 0 ? mixColor(p.c, p.c2, f) : p.c, p.s, a * tw);
    }
  }

  return sys;
}
