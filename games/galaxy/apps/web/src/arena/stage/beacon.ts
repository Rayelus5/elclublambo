import { PROBE_RADIUS, type Sim, ticks } from '@galaxy/sim';
import { Container, Graphics, Sprite, Texture, TextureSource } from 'pixi.js';
import { BAYER } from './atlas';
import { createRayTextures } from './beams';
import type { Camera } from './camera';

// The extraction beacon, drawn (plan del lote 1.1, PR4; DESIGN_SYSTEM §8 quater). The owner: «la aparición y la base
// deben ser más épicos (hoy es un círculo y una línea plana)», approved in the 1.1 demo («Baliza»). Only the drawing:
// the simulation's beacon (systems/layers.ts) is untouched, and every moment of it comes from the simulation's own
// clock, so a replay that jumps or a teammate who joins late sees the same thing.
//
// - **Arrival:** a shaft of light falls from the top of the view in 0.35 s, a shock ring runs over the ground where it
//   lands, and the pad unfolds segment by segment.
// - **Pad** (under the fauna, adding light): a Terminal floor with a dithered edge, a 12-segment outer ring, an inner
//   ring of braille cells turning the other way, and 8 landing lights blinking in sequence.
// - **Column** (over the fauna, under the probes): the lasers' ray texture (beams.ts) turned upright, its halo in
//   Terminal and its core white, breaking up into a dither at the top, with motes rising up it.
// - **Holding:** the segments fill clockwise, the column widens and brightens, and each probe inside sends it a thread
//   of light.
// - **Last 10 s:** the column stutters (at most twice a second: DESIGN_SYSTEM's photosensitivity cap), the empty
//   segments blink red and the lights race.
// - **Extracted:** a white flare, shock rings, sparks, and the probes lift off up the column.
// - **Closed with nobody out:** the column thins away and the pad goes dark.
// - **Reduced motion:** still: no shaft, no spin, no motes, no flicker, no lift-off; it fades in and out.
// Texels are world units, so it stays crisp at the whole zoom. Its sounds are in arena-sfx.ts.
// Beta 1.2, its cost: its glows come in steps of size and their sprites are scaled to the size asked for (one that
// grows or stretches no longer builds a texture a frame); the braille track's guide lines, which never change, are a
// texture; its 12 segments are drawn again only when what they show changes (a texel of their turn, their fill, their
// blink); and its landing lights only when the chase moves. Before, each frame added some 2,000 texels to a Graphics.

/** The shaft's fall and the pad's unfolding (s, the simulation's time since it opened). */
export const DROP = 0.35;
export const UNFOLD = 0.6;
export const READY = DROP + UNFOLD;
/** Segments of the outer ring, landing lights, braille cells on the inner ring. */
export const SEGMENTS = 12;
export const LIGHTS = 8;
export const CELLS = 16;
/** The last seconds before it closes, when it warns. */
export const LAST_SECONDS = 10;
/** How long the lift-off and the closing are drawn for (s, the stage's clock). */
export const LIFT_SHOW = 2;
export const SHUT_SHOW = 0.5;
/** The column's base width (world units) and its length (well past the top of any view). */
const COLUMN_W = 26;
const COLUMN_L = 520;
/** The most motes at once. */
const MAX_MOTES = 700;

const TAU = Math.PI * 2;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const easeBack = (k: number) => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2;
/** The Bayer 4×4 threshold of a texel, in (0, 1) (negative coordinates too). */
export const threshold = (x: number, y: number) => (BAYER[((y & 3) << 2) | (x & 3)]! + 0.5) / 16;
/** A steady pseudo-random number in [0, 1) for a whole number (the stutter's steps). */
function hash(n: number): number {
  let h = Math.imul(n | 0, 2654435761) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
const WHITE = 0xffffff;
const ICE = 0xbfe3ff;

/** One moment of the beacon, as the stage sees it. */
export interface BeaconMoment {
  /** Seconds since it opened, in the simulation's time. */
  age: number;
  /** How much of the hold is done (0–1). */
  progress: number;
  /** Seconds before it closes. */
  left: number;
  /** The stage's clock (s): its turning and blinking. */
  t: number;
  reduced: boolean;
  /** Seconds since the extraction (null: not extracted). */
  lift: number | null;
  /** Seconds since it closed with nobody out (null: still open). */
  shut: number | null;
}

/** What to draw of the beacon at one moment. */
export interface BeaconLook {
  /** The falling shaft's way down (0–1), null once it has landed (never with reduced motion). */
  fall: number | null;
  /** The pad unfolding (0–1). */
  unfold: number;
  /** The pad's light and the braille track's (0–1). */
  pad: number;
  braille: number;
  /** How far the outer ring and the braille track have turned (radians). */
  spin: number;
  bspin: number;
  /** Its last LAST_SECONDS: the empty segments red, the lights racing, the column stuttering. */
  closing: boolean;
  /** The red segments' bright half of their blink. */
  blink: boolean;
  /** The landing light at the head of the chase (-1: none, all steady). */
  head: number;
  /** The column's width (world units, a texture size: a multiple of 4) and how much wider it is drawn now. */
  width: number;
  stretch: number;
  /** The column's light and its white flare (0–1). */
  light: number;
  white: number;
  /** Nothing left to draw. */
  gone: boolean;
}

/** How full segment `i` (0 at the top, clockwise) is at `progress`. */
export function segmentFill(progress: number, i: number): number {
  return clamp01(progress * SEGMENTS - i);
}

/** When segment `i` pops in while the pad unfolds (s since it opened). */
export function segmentBorn(i: number): number {
  return DROP + 0.04 + i * 0.045;
}

/** How far above where it stands a probe lifting off is drawn, `lift` s after the extraction (world units, ≤ 0). */
export function liftRise(lift: number, reduced: boolean): number {
  if (reduced || lift <= 0) return 0;
  const l = Math.min(lift, LIFT_SHOW);
  return -260 * l * l;
}

/**
 * The column's light while it warns: it stutters, dimming for one fourteenth of a second at most twice in each second,
 * at steady pseudo-random moments (a flash more often than that is what DESIGN_SYSTEM's photosensitivity rule bans).
 */
export function stutter(t: number): number {
  const second = Math.floor(t);
  const step = Math.floor((t - second) * 14);
  const a = Math.floor(hash(second) * 7);
  const b = 7 + Math.floor(hash(second + 7919) * 7);
  return step === a || step === b ? 0.45 : 1;
}

/** Everything the stage draws of the beacon at one moment (pure, so its timeline is tested without a renderer). */
export function beaconLook(m: BeaconMoment): BeaconLook {
  const { age, progress: p, t, reduced } = m;
  const fall = !reduced && m.lift === null && m.shut === null && age < DROP ? Math.max(0, age) / DROP : null;
  // With reduced motion there is no shaft: the pad and the column fade in over the same time.
  const unfold = reduced ? clamp01(age / READY) : age < DROP ? 0 : clamp01((age - DROP) / UNFOLD);
  const off = m.lift !== null ? clamp01((m.lift - 0.35) / 1.1) : m.shut !== null ? clamp01(m.shut / SHUT_SHOW) : 0;
  const closing = m.lift === null && m.shut === null && m.left <= LAST_SECONDS;
  // It opens out from a thin beam as the pad unfolds (with reduced motion it is whole at once and only fades in), and
  // widens as the hold fills.
  const base = COLUMN_W * (reduced ? 1 : 0.22 + 0.78 * easeOut(clamp01(unfold / 0.55))) * (1 + 0.6 * p);
  const width = fall === null ? Math.max(4, 4 * Math.round(base / 4)) : 0;
  let light = 0.72 + 0.28 * p;
  let white = 0;
  let stretch = 1;
  if (reduced) light *= clamp01(age / READY);
  else {
    light *= 0.93 + 0.07 * Math.sin(t * 2.6);
    if (age >= DROP) white = clamp01(1 - (age - DROP) / 0.35) * 0.8;
    if (closing) light *= stutter(t);
  }
  if (m.lift !== null) {
    const l = m.lift;
    if (reduced) {
      white = 0.5 * clamp01(1 - l / 0.8);
      light *= 1 - clamp01(l / 0.8);
    } else {
      stretch = l < 0.2 ? 1 + 1.6 * easeOut(l / 0.2) : 2.6 * (1 - 0.9 * easeOut(clamp01((l - 0.2) / 0.9)));
      white = clamp01(1 - l / 0.7);
      light *= 1 - clamp01((l - 0.6) / 0.9);
    }
  }
  if (m.shut !== null) {
    const e = clamp01(m.shut / SHUT_SHOW);
    light *= 1 - e;
    if (!reduced) stretch = 1 - 0.85 * e * e;
  }
  return {
    fall,
    unfold,
    pad: clamp01(unfold / 0.4) * (1 - off),
    braille: clamp01((unfold - 0.4) / 0.45) * (1 - off),
    spin: reduced ? 0 : t * 0.14,
    bspin: reduced ? 0 : -t * 0.4,
    closing,
    blink: reduced || Math.floor(t * 2.5) % 2 === 0,
    head: reduced ? -1 : Math.floor(t * (closing ? 18 : 9)) % LIGHTS,
    width,
    stretch,
    light: fall === null ? light : 0,
    white,
    gone: (m.lift !== null && m.lift >= LIFT_SHOW) || (m.shut !== null && m.shut >= SHUT_SHOW),
  };
}

/**
 * A ring of whole texels (`thick` rows centred on radius `r`) around (cx, cy), optionally only the arc from `a0` to
 * `a1`, broken up by a Bayer dither as `drop` grows (0 solid, 1 gone). Pushed into `out` as x, y pairs.
 */
export function ringTexels(out: number[], cx: number, cy: number, r: number, thick: number, drop = 0, a0 = 0, a1 = TAU): number[] {
  for (let k = 0; k < thick; k++) {
    const rr = r + k - (thick - 1) / 2;
    if (rr <= 0) continue;
    const n = Math.max(6, Math.ceil(rr * Math.abs(a1 - a0) * 1.15));
    let lx = NaN;
    let ly = NaN;
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const ux = Math.floor(cx + Math.cos(a) * rr);
      const uy = Math.floor(cy + Math.sin(a) * rr);
      if (ux === lx && uy === ly) continue;
      lx = ux;
      ly = uy;
      if (drop > 0 && threshold(ux, uy) < drop) continue;
      out.push(ux, uy);
    }
  }
  return out;
}

// ---- Textures, a texel per world unit, each drawn once (white, tinted when drawn). ----

function canvasTexture(w: number, h: number, alphaAt: (x: number, y: number) => number): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = alphaAt(x, y);
      if (a <= 0) continue;
      const i = (y * w + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(255 * Math.min(1, a));
    }
  }
  ctx.putImageData(img, 0, 0);
  const source = TextureSource.from(canvas);
  source.scaleMode = 'nearest';
  return new Texture({ source });
}

/** The pad of radius `r`: a faint floor with a sparse grid of sparks, a guide ring, a dithered band up to a solid rim, a dithered fringe. */
function padTexture(r: number): Texture {
  const m = r + 5;
  const n = 2 * m + 1;
  return canvasTexture(n, n, (i, j) => {
    const d = Math.hypot(i - m, j - m);
    const th = threshold(i, j);
    let a = 0;
    if (d <= r - 13) a = th < 0.0625 && (i + j) % 4 === 0 ? 0.32 : 0.055;
    if (Math.abs(d - r * 0.42) < 0.55) a = th < 0.5 ? 0.34 : a;
    if (d > r - 13 && d <= r - 1.5) {
      const k = (d - (r - 13)) / 11.5;
      a = th < 0.18 + 0.62 * k ? 0.2 + 0.32 * k : 0.06;
    } else if (d > r - 1.5 && d <= r + 0.5) a = 0.92;
    else if (d > r + 0.5 && d <= r + 4) {
      const k = (d - r - 0.5) / 3.5;
      a = th < 0.55 * (1 - k) ? 0.42 : 0;
    }
    return a;
  });
}

/** A dithered glow `2rx+1` × `2ry+1`: a few levels of light like pixel art, brightest at the centre. */
function glowTexture(rx: number, ry: number, power: number, levels: number): Texture {
  return canvasTexture(2 * rx + 1, 2 * ry + 1, (i, j) => {
    const dx = (i - rx) / (rx + 0.5);
    const dy = (j - ry) / (ry + 0.5);
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d >= 1) return 0;
    const v = (1 - d) ** power * levels;
    const lvl = Math.floor(v) + (threshold(i, j) < v - Math.floor(v) ? 1 : 0);
    return lvl / levels;
  });
}

/** Past `GLOW_EXACT` texels, each glow size is about this much bigger than the one before. */
const GLOW_RATIO = 1.25;
const GLOW_EXACT = 8;

/**
 * The texture size for a glow of radius `r` (texels): exact up to 8, then a step about a quarter bigger each time. The
 * sprite is scaled from it to `r`, so a glow that grows or stretches uses one texture a step, built once.
 */
export function glowStep(r: number): number {
  if (r <= GLOW_EXACT) return Math.max(1, Math.round(r));
  return Math.round(GLOW_EXACT * GLOW_RATIO ** Math.round(Math.log(r / GLOW_EXACT) / Math.log(GLOW_RATIO)));
}

/**
 * The braille track's two guide lines round a pad of radius `r` whose centre texel is at (x, y), dithered where they
 * stand: a texture `2m+1` square centred on that texel.
 */
function guideTexture(r: number, x: number, y: number): { texture: Texture; m: number } {
  const rb = r * 0.6;
  const m = Math.ceil(rb + 8);
  const n = 2 * m + 1;
  const list: number[] = [];
  ringTexels(list, x, y, rb - 6, 1, 0.5);
  ringTexels(list, x, y, rb + 6, 1, 0.5);
  const on = new Set<number>();
  for (let i = 0; i < list.length; i += 2) on.add((list[i + 1]! - y + m) * n + (list[i]! - x + m));
  return { texture: canvasTexture(n, n, (i, j) => (on.has(j * n + i) ? 1 : 0)), m };
}

/** `c` dimmed to a share `k` of its light (the Terminal's darker tones, in light that adds up). */
function shade(c: number, k: number): number {
  return (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k);
}

/** `c` moved a share `k` of the way towards white. */
function lighten(c: number, k: number): number {
  const ch = (s: number) => {
    const v = (c >> s) & 255;
    return Math.round(v + (255 - v) * k) << s;
  };
  return ch(16) | ch(8) | ch(0);
}

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  color: number;
  size: number;
  drag: number;
  /** Texels of tail drawn behind it along its speed. */
  tail: number;
  /** 0 free, 1 swaying up the column, 2 flying along a thread from a probe into the column. */
  kind: 0 | 1 | 2;
  ph: number;
  // A thread's curve: from (x0, y0) bent through (cx, cy) to (x1, y1) over `dur` s, then it rises at `rise`.
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  u: number;
  dur: number;
  rise: number;
}

interface Ring {
  r0: number;
  r1: number;
  age: number;
  life: number;
  thick: number;
  color: number;
  alpha: number;
}

/** One frame of the beacon as the stage draws it. */
export interface BeaconFrame {
  sim: Sim;
  /** The fraction between the last tick and the next. */
  alpha: number;
  cam: Camera;
  /** The stage's clock (s) and the time since the last frame. */
  clock: number;
  dt: number;
  /** The run advances (not paused on a card or a menu): only then do motes and threads come out. */
  live: boolean;
  /** The palette's Terminal (good) and danger colours (colour-blind modes). */
  good: number;
  danger: number;
}

export interface BeaconDrawer {
  /** Under the fauna: the pad, its segments, braille, lights and shock rings, adding light. */
  readonly floor: Container;
  /** Over the fauna and under the probes: the shaft, the column, its motes and the lift-off, adding light. */
  readonly light: Container;
  draw(f: BeaconFrame): void;
  /** How far above where it stands probe `i` is drawn now (lifting off with the extraction; world units, ≤ 0). */
  rise(i: number): number;
  setReduced(on: boolean): void;
  destroy(): void;
}

/**
 * The beacon's drawing for one stage: `pixel` is the atlas's white texel (motes), `shake` the stage's screen shake (the
 * shaft landing, the lift-off).
 */
export function createBeacon(pixel: Texture, opts: { reduced: boolean; shake: (amount: number) => void }): BeaconDrawer {
  let reduced = opts.reduced;
  const floor = new Container({ label: 'beaconFloor' });
  const light = new Container({ label: 'beaconLight' });
  const sprite = (anchor = 0.5) => {
    const s = new Sprite();
    s.anchor.set(anchor);
    s.blendMode = 'add';
    s.visible = false;
    return s;
  };
  const padGlow = sprite();
  const pad = sprite(0);
  const guide = sprite(0);
  // The floor's texels: what changes every frame, the segments (drawn again when they change) and the landing lights
  // (when the chase moves).
  const floorG = new Graphics({ label: 'beaconFloorTexels' });
  const segG = new Graphics({ label: 'beaconSegments' });
  const lightsG = new Graphics({ label: 'beaconLights' });
  for (const g of [floorG, segG, lightsG]) g.blendMode = 'add';
  floor.addChild(padGlow, pad, guide, segG, lightsG, floorG);
  /** What the segments and the lights show now: drawn again only when it changes. */
  let segKey = '';
  let lightsKey = '';
  const tall = sprite();
  const halo = sprite(0);
  const flare = sprite(0);
  const core = sprite(0);
  for (const s of [halo, flare, core]) s.rotation = -Math.PI / 2;
  const lightG = new Graphics({ label: 'beaconLightTexels' });
  lightG.blendMode = 'add';
  const baseGlow = sprite();
  const baseCore = sprite();
  const impact = sprite();
  const tipGlow = sprite();
  const tipCore = sprite();
  const liftGlows: Sprite[] = [];
  const moteLayer = new Container({ label: 'beaconMotes' });
  light.addChild(tall, halo, flare, core, lightG, baseGlow, baseCore, impact, tipGlow, tipCore, moteLayer);

  const rays = createRayTextures(16);
  const pads = new Map<number, Texture>();
  const guides = new Map<string, { texture: Texture; m: number }>();
  const glows = new Map<string, Texture>();
  const guideOf = (r: number, x: number, y: number) => {
    // Its dither stands on the world's texels: one texture for each place in the 4×4 pattern.
    const key = `${r}|${x & 3}|${y & 3}`;
    let g = guides.get(key);
    if (!g) {
      g = guideTexture(r, x, y);
      guides.set(key, g);
    }
    return g;
  };
  const padOf = (r: number) => {
    const key = Math.max(8, Math.round(r));
    let t = pads.get(key);
    if (!t) {
      t = padTexture(key);
      pads.set(key, t);
    }
    return t;
  };
  /** A glow of a step's size `x` × `y` (glowStep), most recently used last. */
  const glowOf = (x: number, y: number, power: number, levels = 4) => {
    const key = `${x}|${y}|${power}|${levels}`;
    let t = glows.get(key);
    if (t) glows.delete(key);
    else t = glowTexture(x, y, power, levels);
    glows.set(key, t);
    if (glows.size > 96) {
      const [oldest, old] = glows.entries().next().value!;
      glows.delete(oldest);
      old.destroy(true);
    }
    return t;
  };
  /** Shows glow sprite `s` centred on world point (x, y), `rx` × `ry`: its step's texture, scaled to it. */
  const glow = (s: Sprite, x: number, y: number, rx: number, ry: number, color: number, alpha: number, power = 1.5, levels = 4) => {
    if (alpha <= 0.004 || rx < 1) {
      s.visible = false;
      return;
    }
    const sx = glowStep(rx);
    const sy = glowStep(ry);
    s.texture = glowOf(sx, sy, power, levels);
    s.scale.set((2 * rx + 1) / (2 * sx + 1), (2 * ry + 1) / (2 * sy + 1));
    s.position.set(Math.floor(x) + 0.5, Math.floor(y) + 0.5);
    s.tint = color;
    s.alpha = Math.min(1, alpha);
    s.visible = true;
  };

  // Texels in one colour, each once (overlapping light would double up), as one fill of a Graphics.
  const seen = new Set<number>();
  const fill = (g: Graphics, list: number[], color: number, alpha: number) => {
    if (!list.length || alpha <= 0.004) return;
    seen.clear();
    let any = false;
    for (let i = 0; i < list.length; i += 2) {
      const key = (list[i]! + 32768) * 65536 + (list[i + 1]! + 32768);
      if (seen.has(key)) continue;
      seen.add(key);
      g.rect(list[i]!, list[i + 1]!, 1, 1);
      any = true;
    }
    if (any) g.fill({ color, alpha: Math.min(1, alpha) });
  };
  const ring = (g: Graphics, cx: number, cy: number, r: number, thick: number, color: number, alpha: number, drop = 0, a0 = 0, a1 = TAU) => {
    if (alpha <= 0.004 || r < 0.5) return;
    fill(g, ringTexels([], cx, cy, r, thick, drop, a0, a1), color, alpha);
  };

  // The beacon being drawn, kept after the simulation drops it (closed with nobody out) to draw its closing.
  let cur: { x: number; y: number; radius: number; progress: number; left: number; age: number } | null = null;
  let liftAt: number | null = null;
  let shutAt: number | null = null;
  let landed = false;
  /** Its show is over (lifted off or closed): nothing more until another beacon opens. */
  let done = false;
  /** The simulation had no beacon since this one was drawn: the next one is new even if it opened at the same point. */
  let gap = false;
  /** The simulation drawn now (the lift-off's trails follow the probes it lifted). */
  let simNow: Sim | null = null;
  /** The probes lifting off with the extraction. */
  let lifted: number[] = [];
  let clockNow = 0;
  const rings: Ring[] = [];
  const motes: Mote[] = [];
  const moteSprites: Sprite[] = [];
  let moteAcc = 0;
  let tipAcc = 0;
  const threadAcc = new Map<number, number>();
  const cells = new Uint8Array(CELLS);
  const cellT = new Float32Array(CELLS);
  const rnd = Math.random;
  const pick = <T>(list: readonly T[]) => list[Math.floor(rnd() * list.length)]!;

  function reset(): void {
    rings.length = 0;
    motes.length = 0;
    liftAt = null;
    shutAt = null;
    landed = false;
    done = false;
    gap = false;
    lifted = [];
    moteAcc = 0;
    tipAcc = 0;
    threadAcc.clear();
    for (let i = 0; i < CELLS; i++) {
      cells[i] = Math.floor(rnd() * 256);
      cellT[i] = rnd() * 0.4;
    }
  }

  function mote(m: Partial<Mote> & Pick<Mote, 'x' | 'y' | 'life' | 'color'>): void {
    if (motes.length >= MAX_MOTES) return;
    motes.push({ vx: 0, vy: 0, age: 0, size: 1, drag: 0, tail: 0, kind: 0, ph: 0, x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0, u: 0, dur: 1, rise: 0, ...m });
  }

  /** Sparks flying out over the ground from (x, y). */
  function sparks(x: number, y: number, count: number, colors: readonly number[], speed: number, flat: number): void {
    for (let i = 0; i < count; i++) {
      const a = rnd() * TAU;
      const v = speed * (0.35 + rnd());
      mote({ x: x + Math.cos(a) * 4, y: y + Math.sin(a) * 3, vx: Math.cos(a) * v, vy: Math.sin(a) * v * flat, drag: 4, color: pick(colors), life: 0.35 + rnd() * 0.45, tail: 2 });
    }
  }

  function stepMotes(dt: number): void {
    for (let i = motes.length - 1; i >= 0; i--) {
      const p = motes[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        motes[i] = motes[motes.length - 1]!;
        motes.pop();
        continue;
      }
      if (p.kind === 2) {
        p.u += dt / p.dur;
        if (p.u >= 1) {
          p.kind = 1;
          p.x = p.x1;
          p.y = p.y1;
          p.vx = 0;
          p.vy = -p.rise;
        } else {
          const u = p.u;
          const iu = 1 - u;
          const ox = p.x;
          const oy = p.y;
          p.x = iu * iu * p.x0 + 2 * iu * u * p.cx + u * u * p.x1;
          p.y = iu * iu * p.y0 + 2 * iu * u * p.cy + u * u * p.y1;
          // Its speed, so it drags a short tail along the thread.
          if (dt > 0) {
            p.vx = (p.x - ox) / dt;
            p.vy = (p.y - oy) / dt;
          }
          continue;
        }
      }
      if (p.kind === 1) p.vx = Math.sin(p.age * 3.1 + p.ph) * 5;
      if (p.drag) {
        const k = Math.exp(-p.drag * dt);
        p.vx *= k;
        p.vy *= k;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  function drawMotes(): void {
    let n = 0;
    const put = (x: number, y: number, size: number, color: number, alpha: number) => {
      let s = moteSprites[n];
      if (!s) {
        s = new Sprite(pixel);
        s.blendMode = 'add';
        moteSprites.push(s);
        moteLayer.addChild(s);
      }
      s.visible = true;
      s.position.set(Math.round(x - size / 2), Math.round(y - size / 2));
      s.scale.set(size);
      s.tint = color;
      s.alpha = alpha;
      n++;
    };
    for (const p of motes) {
      const k = p.age / p.life;
      const a = k < 0.5 ? 1 : k < 0.72 ? 0.66 : k < 0.9 ? 0.4 : 0.18;
      put(p.x, p.y, p.size, p.color, a);
      if (p.tail) {
        const sp = Math.hypot(p.vx, p.vy) || 1;
        const steps = Math.min(p.tail, Math.round(sp * 0.025));
        for (let j = 1; j <= steps; j++) put(p.x - (p.vx / sp) * j, p.y - (p.vy / sp) * j, p.size, p.color, a * (1 - j / (steps + 1)));
      }
    }
    for (; n < moteSprites.length; n++) moteSprites[n]!.visible = false;
  }

  function hideAll(): void {
    floorG.clear();
    lightG.clear();
    segG.visible = false;
    lightsG.visible = false;
    for (const s of [padGlow, pad, guide, tall, halo, flare, core, baseGlow, baseCore, impact, tipGlow, tipCore, ...liftGlows]) s.visible = false;
    for (const s of moteSprites) s.visible = false;
  }

  return {
    floor,
    light,
    draw(f) {
      const { sim, clock, dt } = f;
      clockNow = clock;
      simNow = sim;
      const b = sim.beacon;
      if (b && (!cur || gap || cur.x !== b.x || cur.y !== b.y)) {
        reset();
        cur = { x: b.x, y: b.y, radius: b.radius, progress: 0, left: b.t / 60, age: 0 };
      }
      if (!b) gap = true;
      if (!cur || done) {
        hideAll();
        return;
      }
      if (b) {
        // Its moment from the simulation: seconds since it opened (its time to close counts down from the sector's).
        const total = ticks(sim.sector.beacon.seconds);
        cur.age = Math.max(0, (total - b.t + (sim.status === 'running' ? f.alpha : 0)) / 60);
        cur.progress = b.holdNeeded > 0 ? clamp01(b.hold / b.holdNeeded) : 0;
        cur.left = b.t / 60;
        cur.radius = b.radius;
        if (sim.status === 'extracted' && liftAt === null) {
          liftAt = clock;
          lifted = sim.probes.flatMap((p, i) => (p.alive ? [i] : []));
          if (!reduced) {
            rings.push({ r0: 6, r1: b.radius * 2.2, age: 0, life: 0.6, thick: 2, color: WHITE, alpha: 1 });
            rings.push({ r0: b.radius, r1: b.radius * 1.6, age: -0.06, life: 0.7, thick: 1, color: f.good, alpha: 0.9 });
            sparks(b.x, b.y, 40, [WHITE, WHITE, f.good, ICE], 140, 0.6);
            opts.shake(4);
          }
        }
      } else if (liftAt === null && shutAt === null) shutAt = clock;
      const lift = liftAt === null ? null : clock - liftAt;
      const shut = shutAt === null ? null : clock - shutAt;
      const look = beaconLook({ age: cur.age, progress: lift !== null ? 1 : cur.progress, left: cur.left, t: clock, reduced, lift, shut });
      if (look.gone) {
        done = true;
        hideAll();
        return;
      }
      const flowing = f.live || lift !== null || shut !== null;
      const step = flowing ? dt : 0;
      const R = cur.radius;
      const X = Math.floor(cur.x);
      const Y = Math.floor(cur.y);
      const p = cur.progress;
      const GOOD = f.good;
      const GOOD2 = shade(GOOD, 0.64);
      const GOOD3 = shade(GOOD, 0.42);
      const MINT = lighten(GOOD, 0.62);
      const RED = f.danger;
      const RED2 = shade(RED, 0.6);
      floorG.clear();
      lightG.clear();

      // The shaft lands: a shock ring, sparks and a small jolt (only when seen landing, not for one already there).
      if (!landed && cur.age >= DROP) {
        landed = true;
        if (!reduced && cur.age < DROP + 0.25 && lift === null) {
          rings.push({ r0: 4, r1: R * 1.9, age: 0, life: 0.5, thick: 2, color: WHITE, alpha: 1 });
          rings.push({ r0: 2, r1: R * 1.3, age: -0.05, life: 0.6, thick: 1, color: GOOD, alpha: 0.9 });
          sparks(cur.x, cur.y, 46, [WHITE, GOOD, GOOD, ICE], 120, 0.7);
          opts.shake(3);
        }
      }
      // The braille cells change like text being written, more of them lit the fuller it is.
      if (!reduced && step > 0) {
        for (let i = 0; i < CELLS; i++) {
          cellT[i]! -= step;
          if (cellT[i]! > 0) continue;
          cellT[i] = 0.12 + rnd() * 0.45;
          let bits = 0;
          for (let k = 0; k < 8; k++) if (rnd() < 0.35 + 0.45 * p) bits |= 1 << k;
          cells[i] = bits;
        }
      }

      if (look.fall !== null) {
        // Where it will land: a faint ring closing in and a glow growing; the shaft falling from the top of the view.
        const k = look.fall;
        ring(floorG, X, Y, R * (1.2 - 0.9 * k), 1, GOOD, 0.25 + 0.45 * k, 0.4);
        glow(padGlow, X, Y, 16 + 22 * k, 16 + 22 * k, GOOD, 0.15 + 0.35 * k, 1.4, 3);
        pad.visible = false;
        guide.visible = false;
        segG.visible = false;
        lightsG.visible = false;
        const top = Math.floor(f.cam.y - f.cam.worldH / 2 - 40);
        const tip = Math.floor(top + (Y - top) * k * k);
        const h = Math.max(1, tip - top);
        lightG.rect(X - 3, top, 2, h).rect(X + 2, top, 2, h).fill({ color: GOOD, alpha: 0.55 });
        lightG.rect(X - 4, top, 1, h).rect(X + 4, top, 1, h).fill({ color: GOOD2, alpha: 0.3 });
        lightG.rect(X - 1, top, 3, h).fill({ color: WHITE, alpha: 1 });
        glow(tipCore, X, tip, 12, 18, WHITE, 0.95, 1.3, 4);
        glow(tipGlow, X, tip, 26, 30, GOOD, 0.5, 1.6, 4);
        if (f.live) {
          tipAcc += dt * 150;
          for (; tipAcc >= 1; tipAcc--) mote({ x: X + (rnd() - 0.5) * 8, y: tip - rnd() * 10, vx: (rnd() - 0.5) * 30, vy: -20 - rnd() * 40, drag: 3, color: pick([WHITE, GOOD, ICE]), life: 0.3 + rnd() * 0.3 });
        }
        for (const s of [tall, halo, flare, core, baseGlow, baseCore, impact]) s.visible = false;
      } else {
        tipGlow.visible = false;
        tipCore.visible = false;
        drawPad(look, X, Y, R, p, { GOOD, GOOD2, GOOD3, MINT, RED, RED2 }, lift);
        drawColumn(look, X, Y, p, GOOD, lift);
      }
      // Shock rings, under the fauna.
      for (const r of rings) r.age += step;
      for (let i = rings.length - 1; i >= 0; i--) if (rings[i]!.age >= rings[i]!.life) rings.splice(i, 1);
      for (const r of rings) {
        if (r.age < 0) continue;
        const e = r.age / r.life;
        ring(floorG, X, Y, r.r0 + (r.r1 - r.r0) * easeOut(e), r.thick, r.color, r.alpha * (1 - e * 0.4), reduced ? 0 : e * 0.95);
      }
      // Motes rise up the column, more and faster the fuller it is; each probe inside feeds it a thread of light.
      const up = look.fall === null && lift === null && shut === null && cur.age > DROP;
      if (!reduced && f.live && up) {
        const insideNow: { i: number; x: number; y: number }[] = [];
        sim.probes.forEach((q, i) => {
          if (!q.alive) return;
          const qx = q.px + (q.x - q.px) * f.alpha;
          const qy = q.py + (q.y - q.py) * f.alpha;
          const reach = R + PROBE_RADIUS;
          if ((qx - cur!.x) ** 2 + (qy - cur!.y) ** 2 <= reach * reach) insideNow.push({ i, x: qx, y: qy });
        });
        const w = 22 * (1 + 0.6 * p);
        moteAcc += dt * (14 + 46 * p + (insideNow.length ? 10 : 0));
        for (; moteAcc >= 1; moteAcc--) {
          mote({ x: X + (rnd() - 0.5) * w * 0.9, y: Y - rnd() * 6, vy: -(24 + 85 * p) * (0.6 + 0.8 * rnd()), life: 1.3 + rnd() * 1.6, color: pick([WHITE, ICE, GOOD, GOOD]), size: rnd() < 0.22 ? 2 : 1, ph: rnd() * 6, kind: 1 });
        }
        for (const q of insideNow) {
          let acc = (threadAcc.get(q.i) ?? 0) + dt * 36;
          for (; acc >= 1; acc--) {
            const x0 = q.x + (rnd() - 0.5) * 6;
            const y0 = q.y + (rnd() - 0.5) * 6;
            mote({
              x: x0,
              y: y0,
              x0,
              y0,
              cx: (x0 + X) / 2 + (rnd() - 0.5) * 16,
              cy: Math.min(y0, Y) - 18 - rnd() * 18,
              x1: X + (rnd() - 0.5) * 8,
              y1: Y - 4,
              dur: 0.38 + rnd() * 0.22,
              rise: 50 + 70 * p,
              life: 1.6 + rnd() * 0.6,
              color: pick([GOOD, WHITE, MINT]),
              tail: 3,
              ph: rnd() * 6,
              kind: 2,
            });
          }
          threadAcc.set(q.i, acc);
        }
      }
      stepMotes(step);
      if (reduced) motes.length = 0;
      drawMotes();
    },
    rise(i) {
      if (liftAt === null || !lifted.includes(i)) return 0;
      return Math.round(liftRise(clockNow - liftAt, reduced));
    },
    setReduced(on) {
      reduced = on;
    },
    destroy() {
      rays.destroy();
      for (const t of pads.values()) t.destroy(true);
      for (const g of guides.values()) g.texture.destroy(true);
      for (const t of glows.values()) t.destroy(true);
      pads.clear();
      guides.clear();
      glows.clear();
    },
  };

  /** The pad, under the fauna: its floor, the braille track, the segments, the landing lights. */
  function drawPad(look: BeaconLook, X: number, Y: number, R: number, p: number, c: { GOOD: number; GOOD2: number; GOOD3: number; MINT: number; RED: number; RED2: number }, lift: number | null): void {
    const tex = padOf(R);
    const m = (tex.width - 1) / 2;
    pad.texture = tex;
    pad.position.set(X - m, Y - m);
    pad.tint = c.GOOD;
    pad.alpha = Math.min(1, look.pad * (0.8 + 0.4 * p));
    pad.visible = look.pad > 0.004;
    glow(padGlow, X, Y, R * 0.85, R * 0.85, c.GOOD, look.pad * (0.08 + 0.2 * p), 1.3, 4);
    const u = look.unfold;
    if (u < 1 && !reduced) ring(floorG, X, Y, R * easeBack(clamp01(u / 0.4)), 2, WHITE, 0.9 * (1 - u));
    // The braille track turning backwards between its two guide lines, and the centre mark.
    const ba = look.braille;
    guide.visible = ba > 0;
    if (ba > 0) {
      const rb = R * 0.6;
      // Its two guide lines never change: a texture.
      const g = guideOf(R, X, Y);
      guide.texture = g.texture;
      guide.position.set(X - g.m, Y - g.m);
      guide.tint = c.GOOD2;
      guide.alpha = Math.min(1, 0.4 * ba);
      const dots: number[] = [];
      const dotsG: number[] = [];
      for (let i = 0; i < CELLS; i++) {
        const a = look.bspin + (i / CELLS) * TAU;
        const cx = Math.floor(X + Math.cos(a) * rb) - 1;
        const cy = Math.floor(Y + Math.sin(a) * rb) - 3;
        for (let bit = 0; bit < 8; bit++) {
          if (!(cells[i]! & (1 << bit))) continue;
          const [dx, dy] = DOT[bit]!;
          (bit % 3 === 0 ? dotsG : dots).push(cx + dx * 2, cy + dy * 2);
        }
      }
      fill(floorG, dots, ICE, ba * (0.55 + 0.4 * p));
      fill(floorG, dotsG, c.GOOD, ba * (0.65 + 0.35 * p));
      const dm: number[] = [];
      for (let i = -6; i <= 6; i++) {
        const j = 6 - Math.abs(i);
        dm.push(X + i, Y + j, X + i, Y - j);
      }
      fill(floorG, dm, c.GOOD, ba * (reduced ? 0.6 : 0.45 + 0.2 * Math.sin(clockNow * 3)));
      fill(floorG, [X, Y], WHITE, ba * 0.8);
    }
    // The 12 segments of the outer ring: they pop in as it unfolds, fill clockwise as it is held, blink red while it
    // warns, and shut one by one, flashing white, as it lifts off. Their turn and their fill move a texel at a time (at
    // the outer row), and they are drawn again only when what they show changes; with reduced motion they fade in as a
    // whole (the Graphics' alpha).
    const r0 = R + 7;
    const gap = 0.13;
    const perRad = r0 + 3;
    const spin = Math.round(look.spin * perRad) / perRad;
    const arc = Math.max(1, Math.round((TAU / SEGMENTS - gap) * perRad));
    const red = look.closing ? (look.blink ? 2 : 1) : 0;
    const segs: { i: number; fill: number; flash: number }[] = [];
    let key = `${X}|${Y}|${R}|${spin}|${red}|${c.GOOD}|${c.RED}`;
    for (let i = 0; i < SEGMENTS; i++) {
      const age = reduced ? 9 : cur!.age - segmentBorn(i);
      if (age < 0) continue;
      const offAt = 0.25 + (SEGMENTS - 1 - i) * 0.045;
      if (lift !== null && lift > offAt + 0.2) continue;
      const fill = lift !== null ? 1 : Math.round(segmentFill(p, i) * arc) / arc;
      const pop = reduced ? 0 : clamp01(1 - age / 0.14);
      const shutting = lift !== null && !reduced ? clamp01(1 - Math.abs(lift - offAt) / 0.1) : 0;
      const flash = Math.round(Math.max(pop, shutting) * 16) / 16;
      segs.push({ i, fill, flash });
      key += `|${i}:${fill}:${flash}`;
    }
    segG.visible = segs.length > 0;
    segG.alpha = reduced ? Math.min(1, look.pad) : 1;
    if (key !== segKey) {
      segKey = key;
      segG.clear();
      for (const { i, fill: fillK, flash } of segs) {
        const a0 = spin - Math.PI / 2 + (i / SEGMENTS) * TAU + gap / 2;
        const a1 = a0 + TAU / SEGMENTS - gap;
        let base = c.GOOD3;
        let edge = c.GOOD2;
        let baseA = 0.95;
        if (red > 0 && fillK < 1) {
          base = look.blink ? c.RED : c.RED2;
          edge = look.blink ? lighten(c.RED, 0.35) : c.RED;
          baseA = look.blink ? 0.95 : 0.7;
        }
        const af = a0 + (a1 - a0) * fillK;
        // The empty part, then the filled part over it (each texel once per colour).
        if (fillK < 1) {
          ring(segG, X, Y, r0 + 1, 3, base, baseA, 0, af, a1);
          ring(segG, X, Y, r0 - 1, 1, edge, 0.85, 0, af, a1);
        }
        if (fillK > 0) {
          ring(segG, X, Y, r0 + 1, 3, c.GOOD, 1, 0, a0, af);
          ring(segG, X, Y, r0 - 1, 1, WHITE, 0.95, 0, a0, af);
          ring(segG, X, Y, r0 + 3, 1, c.MINT, 0.5, 0, a0, af);
        }
        if (flash > 0) ring(segG, X, Y, r0 + 1, 3, WHITE, flash, 0, a0, a1);
      }
    }
    // The 8 landing lights, a chase running round them (racing while it warns, red at its head): drawn again when the
    // chase moves.
    const rl = R + 15;
    const on: number[] = [];
    for (let j = 0; j < LIGHTS; j++) {
      if (!reduced && cur!.age < DROP + 0.42 + j * 0.03) continue;
      if (lift !== null && lift > 0.3 + j * 0.05) continue;
      on.push(j);
    }
    lightsG.visible = on.length > 0;
    lightsG.alpha = reduced ? Math.min(1, look.pad) : 1;
    const lk = `${X}|${Y}|${R}|${on.join(',')}|${look.head}|${red > 0 ? 1 : 0}|${c.GOOD}|${c.RED}`;
    if (lk !== lightsKey) {
      lightsKey = lk;
      lightsG.clear();
      for (const j of on) {
        const a = -Math.PI / 2 + ((j + 0.5) / LIGHTS) * TAU;
        const lx = Math.floor(X + Math.cos(a) * rl);
        const ly = Math.floor(Y + Math.sin(a) * rl);
        const d = look.head < 0 ? -1 : (look.head - j + LIGHTS) % LIGHTS;
        const lv = d < 0 ? 0.7 : ([1, 0.55, 0.28][d] ?? 0.1);
        fill(lightsG, [lx - 1, ly - 1, lx, ly - 1, lx + 1, ly - 1, lx - 1, ly, lx + 1, ly, lx - 1, ly + 1, lx, ly + 1, lx + 1, ly + 1], c.GOOD3, 0.9);
        fill(lightsG, [lx, ly], red > 0 && d >= 0 && d < 2 ? c.RED : WHITE, 0.35 + 0.65 * lv);
        if (lv > 0.5) fill(lightsG, [lx - 2, ly, lx + 2, ly, lx, ly - 2, lx, ly + 2], red > 0 ? c.RED : c.GOOD, lv * 0.8);
      }
    }
  }

  /** The column over the fauna: the ray texture turned upright, light flowing up it, its glow where it meets the ground, the lift-off. */
  function drawColumn(look: BeaconLook, X: number, Y: number, p: number, GOOD: number, lift: number | null): void {
    const alpha = look.light;
    const whiteA = look.white;
    if (alpha + whiteA <= 0.01 || look.width <= 0) {
      for (const s of [tall, halo, flare, core, baseGlow, baseCore, impact]) s.visible = false;
      return;
    }
    const wi = look.width;
    const drawn = wi * look.stretch;
    const tex = rays.get(COLUMN_L, wi, Math.max(2, Math.round(wi * 0.18)));
    for (const s of [halo, flare, core]) {
      // Turned upright: the texture's length runs up from the ground, its width across.
      s.position.set(X - drawn / 2, Y + 1);
      s.scale.set(1, look.stretch);
    }
    halo.texture = tex.halo;
    halo.tint = GOOD;
    halo.alpha = Math.min(1, alpha);
    halo.visible = alpha > 0.004;
    flare.texture = tex.halo;
    flare.tint = WHITE;
    flare.alpha = Math.min(1, whiteA);
    flare.visible = whiteA > 0.004;
    core.texture = tex.core;
    core.tint = WHITE;
    core.alpha = Math.min(1, alpha + whiteA);
    core.visible = true;
    glow(tall, X, Y - 64, Math.round(drawn * 1.7), 120, GOOD, 0.2 * alpha + 0.2 * whiteA, 1.1, 4);
    // Light flowing up it.
    if (!reduced && alpha > 0.05) {
      const rows: number[] = [];
      for (let i = 0; i < 4; i++) {
        const hgt = (clockNow * (36 + 90 * p) + i * 62) % 248;
        const bw = Math.max(2, Math.round(drawn * 0.55 * (1 - hgt / 400)));
        for (let k = 0; k < bw; k++) if (threshold(k, Math.floor(hgt)) > hgt / 300) rows.push(X - (bw >> 1) + k, Math.floor(Y - hgt));
      }
      fill(lightG, rows, WHITE, 0.35 * alpha);
    }
    // Where it meets the ground, and the flash where the shaft landed.
    glow(baseGlow, X, Y, drawn * 1.5, drawn * 0.45, GOOD, 0.6 * alpha, 1.3, 4);
    glow(baseCore, X, Y, drawn * 0.7, drawn * 0.22, WHITE, 0.75 * alpha + whiteA * 0.3, 1.2, 3);
    const sinceLand = cur!.age - DROP;
    if (!reduced && lift === null && sinceLand >= 0 && sinceLand < 0.3) glow(impact, X, Y, 50, 40, WHITE, 0.7 * (1 - sinceLand / 0.3), 1.6, 4);
    else impact.visible = false;
    // Lift-off: a white trail from each probe rising back down to the pad, and a flare round it.
    let g = 0;
    if (lift !== null && !reduced && simNow) {
      const a = clamp01(1 - (lift - 0.9) / 0.8);
      for (const i of lifted) {
        const q = simNow.probes[i];
        if (!q) continue;
        const qy = q.y + liftRise(lift, false);
        if (qy > Y - 2 || a <= 0.01) continue;
        streakDown(Math.floor(q.x), Math.floor(qy + 8), Math.min(Y - qy, 420), GOOD, a);
        while (liftGlows.length < g + 2) {
          const s = sprite();
          liftGlows.push(s);
          light.addChildAt(s, light.getChildIndex(moteLayer));
        }
        glow(liftGlows[g++]!, q.x, qy + 4, 16, 22, WHITE, 0.75 * a, 1.3, 4);
        glow(liftGlows[g++]!, q.x, qy + 4, 30, 36, GOOD, 0.4 * a, 1.6, 4);
      }
    }
    for (; g < liftGlows.length; g++) liftGlows[g]!.visible = false;
  }

  /**
   * A streak of light from (x, y) straight down `len` units, like the lasers: a white core with a halo, its end fading
   * in steps (full to 72 %, half to 88 %, a quarter to the end) and breaking up into a dither over its last 30 %.
   */
  function streakDown(x: number, y: number, len: number, halo: number, alpha: number): void {
    const coreL: number[][] = [[], [], []];
    const haloL: number[][] = [[], [], []];
    for (let u = 0; u < len; u++) {
      const fr = u / len;
      const uy = y + u;
      const k = (fr - 0.7) / 0.3;
      if (k > 0 && threshold(x, uy) < k) continue;
      const lvl = fr < 0.72 ? 0 : fr < 0.88 ? 1 : 2;
      coreL[lvl]!.push(x, uy);
      if (fr < 0.6) coreL[lvl]!.push(x + 1, uy);
      if (fr < 0.8) haloL[lvl]!.push(x - 2, uy, x + 2, uy);
    }
    const A = [1, 0.5, 0.25];
    for (let i = 0; i < 3; i++) {
      fill(lightG, coreL[i]!, WHITE, alpha * A[i]!);
      fill(lightG, haloL[i]!, halo, alpha * A[i]! * 0.5);
    }
  }
}

/** Braille dot order (1–8) as (column, row) in a 2 × 4 cell. */
const DOT: readonly (readonly [number, number])[] = [
  [0, 0],
  [0, 1],
  [0, 2],
  [1, 0],
  [1, 1],
  [1, 2],
  [0, 3],
  [1, 3],
];
