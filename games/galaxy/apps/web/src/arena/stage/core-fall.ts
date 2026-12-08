import { type BiomeId, iceRadius, type Sim, type SimEvent, ticks } from '@galaxy/sim';
import { Container, Graphics, Sprite, Texture, TextureSource } from 'pixi.js';
import type { SpriteDef } from '../sprites';
import { type Atlas, BAYER } from './atlas';
import { createRayTextures } from './beams';
import { bossAnchor, bossScale, type OpaqueBox } from './boss-scale';

// The Núcleo's fall on screen (lote 1.1, SIM 1.22.0; the owner's approved demo «caída», DESIGN_SYSTEM §8 quater). The
// sim stops the fight for a few seconds where the Núcleo fell (systems/fall.ts); this draws the show over it, in the
// game's camera and pixels:
// - the blow (golpe): the Núcleo freezes white for an instant, a white shock ring and sparks fly, the screen flashes;
// - the wave (onda): a ring of light runs out from it at the sim's own speed, and each enemy it reaches breaks up into
//   its own pixels (the `dissolve` events), floating off;
// - the streaks (estelas): it fills with white light, trembling, throwing light rings, white streaks that fade at the
//   tip like the game's rays (beams.ts) and small pixel blasts (the fx-boom drawing, tinted by the biome's accent),
//   while the camera leans a third of the way towards it and a veil darkens the field so the light reads;
// - the implosion: streaks and motes are drawn back into it, it shrinks to one white point and holds its breath;
// - the burst (estallido): a white-out, three rings, a hundred sparks, its pixels flying apart and big blasts; then the
//   camera comes home to the probe and the loot (the sim's) lies on the ground.
// The Núcleo keeps the size of its body the stage draws it at (boss-scale.ts), so nothing jumps at the blow.
// The Escarcha's ice (SIM 1.22.0) lives here too: dithered discs on the ground that shrink and fade as they melt, and
// the shards a probe kicks up skidding on them. Reduced motion keeps the light but drops the camera move, the shake (the
// stage's), the jitter and the flicker, and halves the particles.

/** How long the blow freezes the Núcleo white (s). */
export const FALL_STOP = 0.14;
/** The light of a fall, by biome (the demo's accents): its rings' and streaks' halo, its small blasts, its motes. */
export const FALL_ACCENT: Record<BiomeId, number> = { nebula: 0xb39dff, ice: 0x6fe3ff, reef: 0x3fe0d0, forge: 0xff9a3c, rift: 0xe05cff };
/** The share of the way from the probe to the Núcleo the camera leans at most. */
const PULL = 0.35;
/** The most the camera leans (world units): half a 1280 screen at zoom 2 is 320. */
const PULL_MAX = 120;
/** The most of the fall's time (s) one frame throws streaks, blasts and motes for. */
const MAX_SPAWN_STEP = 0.1;
/** The most pixels of debris and light alive at once (half with reduced motion). */
const MAX_BITS = 1600;
const WHITE = 0xffffff;
const GOLD = 0xffc94a;
const RED = 0xff4d6d;
const VEIL = 0x02030c;
/** The Escarcha's ice and its shards. */
const ICE = 0xbfe3ff;
const ICE_SHARDS = [0xffffff, 0xbfe3ff, 0x6fe3ff] as const;
/** The contour colour of the game's sprites (left out of the debris). */
const CONTOUR = '#0b0c24';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const inOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) * (-2 * t + 2)) / 2);

/** One frame of the fall's timeline: what shows and how often things are thrown (per second of the fall). */
export interface FallFrame {
  /** The blow's instant: the Núcleo all white, nothing moves yet. */
  frozen: boolean;
  /** How white the Núcleo is (its white copy's opacity), and how big (1 until it draws in). */
  white: number;
  shrink: number;
  /** Its own colours show (0 once the implosion has taken them). */
  colour: number;
  /** The held breath: only one white point left. */
  held: boolean;
  /** How far the implosion has gone (0–1). */
  implode: number;
  /** How far the camera leans towards it (0–1). */
  camK: number;
  /** The veil over the field. */
  veil: number;
  /** How far it trembles (texels). */
  jitter: number;
  /** Seconds between its light rings (Infinity: none now). */
  ringEvery: number;
  /** Per second: streaks out of it, small blasts on its body, motes lifting off it, streaks and motes drawn back in. */
  streaks: number;
  booms: number;
  motes: number;
  inward: number;
  pull: number;
  /** Its glows: the accent's outer one and the white inner one, in multiples of its radius, and their light. */
  outer: number;
  outerA: number;
  inner: number;
  innerA: number;
}

/** The fall's timeline at `k` (0–1) of a fall `seconds` long (the demo's, as numbers). */
export function fallFrame(k: number, seconds: number, reduced: boolean): FallFrame {
  const t = k * seconds;
  const frozen = t < FALL_STOP;
  const kk = clamp01((k - 0.05) / 0.8);
  const q = clamp01((k - 0.85) / 0.12);
  const wk = kk ** 1.5;
  const building = k > 0.05 && k < 0.85;
  const implosion = k >= 0.85 && k < 0.97;
  const half = reduced ? 0.5 : 1;
  const hr = 1 - 0.85 * q ** 1.1;
  return {
    frozen,
    white: frozen ? 1 : Math.min(1, 0.85 * wk + q * 2),
    shrink: 1 - 0.9 * clamp01((q - 0.15) / 0.85) ** 2,
    colour: frozen || q >= 0.45 ? 0 : 1,
    held: k >= 0.97,
    implode: q,
    camK: reduced ? 0 : inOut(clamp01((t - FALL_STOP) / 0.95)),
    veil: k < 0.85 ? 0.2 : k < 0.97 ? 0.2 + 0.22 * q : 0.46,
    jitter: k < 0.05 || reduced || k > 0.97 ? 0 : 1 + 2 * kk,
    ringEvery: building ? 0.9 - 0.65 * kk : Infinity,
    streaks: building ? (1 + 9 * kk ** 1.3) * (reduced ? 0.6 : 1) : 0,
    booms: building ? (1.4 + 8 * kk ** 1.2) * half : 0,
    motes: building ? (10 + 40 * kk) * half : 0,
    inward: implosion ? (reduced ? 7 : 16) : 0,
    pull: implosion ? (reduced ? 40 : 110) : 0,
    outer: (1.6 + 2.4 * wk) * hr,
    outerA: (0.1 + 0.32 * wk) * (1 + q),
    inner: (1.05 + 1.5 * wk) * hr,
    innerA: (0.12 + 0.45 * wk) * (1 + 0.6 * q),
  };
}

/** After the burst, `pt` seconds on: the camera coming home, the white-out, the afterglow and the veil lifting. */
export function afterFrame(pt: number, reduced: boolean): { camK: number; flash: number; glow: number; veil: number } {
  return {
    camK: reduced ? 0 : 1 - inOut(clamp01((pt - 0.45) / 1.5)),
    flash: (reduced ? 0.35 : 0.9) * (1 - clamp01(pt / (reduced ? 0.6 : 0.35))),
    glow: 1 - clamp01(pt / 0.6),
    veil: Math.max(0, 0.46 - 0.6 * pt),
  };
}

/**
 * Where the camera looks: from `focus` (the probe) a share of the way to the Núcleo at `at`, as far as `camK` says, and
 * never more than PULL_MAX away (a teammate far from the fall keeps their probe on screen).
 */
export function pullFocus(focus: { x: number; y: number }, at: { x: number; y: number }, camK: number): { x: number; y: number } {
  const dx = at.x - focus.x;
  const dy = at.y - focus.y;
  const d = Math.hypot(dx, dy);
  const k = d > 0 ? (Math.min(PULL * d, PULL_MAX) / d) * camK : 0;
  return { x: focus.x + dx * k, y: focus.y + dy * k };
}

/** The share of `want` new particles there is `room` for (all of them, some or none). */
export function keepShare(want: number, room: number): number {
  return want <= 0 ? 1 : clamp01(room / want);
}

/**
 * A Núcleo's opaque pixels (its contour left out) as the stage draws it, at the size of its body (boss-scale.ts): from
 * the centre of its opaque box, each texel 2r / its widest side. As [dx, dy, colour], in world units.
 */
export function bodyPixels(def: SpriteDef, box: OpaqueBox, radius: number): [number, number, number][] {
  const k = (2 * radius) / Math.max(1, box.w, box.h);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const out: [number, number, number][] = [];
  const rows = def.frames[0]!;
  for (let y = 0; y < def.h; y++) {
    for (let x = 0; x < def.w; x++) {
      const ch = rows[y]![x]!;
      if (ch === '.') continue;
      const hex = def.palette[ch];
      if (!hex || hex === CONTOUR) continue;
      out.push([(x + 0.5 - cx) * k, (y + 0.5 - cy) * k, Number.parseInt(hex.slice(1), 16)]);
    }
  }
  return out;
}

/** The Bayer threshold of a texel, in (0, 1). */
const threshold = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)]! + 0.5) / 16;

/**
 * The light (0–1) of texel (x, y) of a patch of ice of radius `r` (a texture 2r + 1 wide, its centre at texel r): a
 * bright rim, a dithered sheet inside and a few crystal spikes from the middle out; nothing outside.
 */
export function iceTexel(x: number, y: number, r: number): number {
  const dx = x - r;
  const dy = y - r;
  const d = Math.hypot(dx, dy);
  if (d > r) return 0;
  if (d > r - 1.5) return threshold(x, y) < 0.85 ? 0.9 : 0;
  // Six spikes, the same in every patch of a size (they turn with nothing: ice, not a wheel).
  const a = Math.atan2(dy, dx);
  const spoke = ((a / (Math.PI * 2)) * 6 + 6.25) % 1;
  if (d > r * 0.35 && Math.abs(spoke - 0.5) < 0.6 / Math.max(2, d)) return 0.75;
  return threshold(x, y) < 0.45 ? 0.35 : 0;
}

function canvasTexture(w: number, h: number, light: (x: number, y: number) => number): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = light(x, y);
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

/** A dithered glow of radius `r` texels: a few levels of light, like pixel art (the demo's K.glowTex). */
function glowTexture(r: number): Texture {
  return canvasTexture(2 * r + 1, 2 * r + 1, (x, y) => {
    const d = Math.hypot(x - r, y - r) / (r + 0.5);
    if (d >= 1) return 0;
    const v = (1 - d) ** 1.5 * 4;
    const base = Math.floor(v);
    const lvl = base + (threshold(x, y) < v - base ? 1 : 0);
    return Math.min(1, lvl / 4);
  });
}

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: number;
  /** Its colour in its first instant (debris flashes white as it breaks off), or null. */
  c0: number | null;
  age: number;
  life: number;
  size: number;
  drag: number;
  gy: number;
  lit: boolean;
  /** Drawn back into a point (the implosion): its centre and speed. */
  pull: { cx: number; cy: number; sp: number } | null;
}

interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  age: number;
  life: number;
  thick: number;
  color: number;
  a: number;
  ease: boolean;
}

interface Streak {
  ang: number;
  /** Out of it: how far from its centre it starts. In: how far out it starts falling from. */
  o: number;
  len: number;
  age: number;
  life: number;
  seed: number;
  w: number;
  inward: boolean;
}

interface Boom {
  x: number;
  y: number;
  age: number;
  dur: number;
  sc: number;
  tint: number;
}

interface Show {
  x: number;
  y: number;
  sprite: string;
  R: number;
  start: number;
  total: number;
  lastK: number;
  /** Its opaque pixels (from its anchor), shuffled: where the blasts and motes break out. */
  cracks: [number, number][];
  jx: number;
  jy: number;
  jt: number;
  acc: { ring: number; streak: number; boom: number; mote: number; inward: number; pull: number };
}

export interface CoreFallOptions {
  atlas: Atlas;
  biome: BiomeId;
  reduced: boolean;
  /** A Núcleo's drawing and its hit radius, by id. */
  bossLook(id: string): { sprite: string; radius: number } | null;
  /** An enemy's drawing, by its type. */
  enemySprite(type: number): string;
  /** The camera's zoom now (screen pixels per world unit): a Núcleo is drawn at its body's size in whole pixels. */
  zoom(): number;
}

export interface CoreFall {
  /** Over the fauna and the shots, under the probes: the veil, the Núcleo, its light and the debris. */
  readonly layer: Container;
  /** On the ground, under everything: the Escarcha's ice. */
  readonly ice: Container;
  /** Over the world (screen pixels): the white-outs. */
  readonly flash: Graphics;
  /** A step's events (bossDown, dissolve, coreBurst). */
  feed(e: SimEvent): void;
  /** Where the camera looks this frame: the probe's point, leant towards a falling Núcleo. */
  focus(probe: { x: number; y: number }): { x: number; y: number };
  /** Draws a frame: `view` is the world rect on screen, `screen` the canvas's size. */
  draw(sim: Sim, alpha: number, dt: number, view: { x: number; y: number; w: number; h: number }, screen: { w: number; h: number }): void;
  setReduced(on: boolean): void;
  destroy(): void;
}

export function createCoreFall(opts: CoreFallOptions): CoreFall {
  let reduced = opts.reduced;
  const accent = FALL_ACCENT[opts.biome] ?? FALL_ACCENT.nebula;
  const { atlas } = opts;
  // A small deterministic wobble (frames stay comparable in screenshots).
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;

  const layer = new Container({ label: 'coreFall' });
  const veil = new Graphics();
  const core = new Sprite();
  const coreWhite = new Sprite();
  core.anchor.set(0.5);
  coreWhite.anchor.set(0.5);
  const light = new Container();
  light.blendMode = 'add';
  const glowOuter = new Sprite();
  const glowInner = new Sprite();
  const halo = new Sprite();
  for (const s of [glowOuter, glowInner, halo]) s.anchor.set(0.5);
  const lines = new Graphics();
  const streakLayer = new Container();
  const litBits = new Container();
  light.addChild(glowOuter, glowInner, halo, lines, streakLayer, litBits);
  const boomLayer = new Container();
  const solidBits = new Container();
  layer.addChild(veil, core, coreWhite, light, boomLayer, solidBits);
  const ice = new Container({ label: 'ice' });
  const flash = new Graphics({ label: 'coreFlash' });

  const glowSmall = glowTexture(16);
  const glowBig = glowTexture(48);
  glowOuter.texture = glowBig;
  glowInner.texture = glowBig;
  const rays = createRayTextures(8);
  const iceTex = new Map<number, Texture>();
  const iceSprites: Sprite[] = [];

  const bits: Bit[] = [];
  const rings: Ring[] = [];
  const streaks: Streak[] = [];
  const booms: Boom[] = [];
  const bitSprites = { lit: [] as Sprite[], solid: [] as Sprite[] };
  const streakSprites: { halo: Sprite; core: Sprite }[] = [];
  const boomSprites: { body: Sprite; core: Sprite }[] = [];
  const pixelCache = new Map<string, [number, number, number][]>();
  let show: Show | null = null;
  let after: { x: number; y: number; pt: number; sprite: string; R: number } | null = null;
  let blowFlash = 0;
  let veilNow = 0;
  let clock = 0;
  let skidDue = 0;

  const room = () => (reduced ? MAX_BITS / 2 : MAX_BITS) - bits.length;
  function addBit(b: Omit<Bit, 'age' | 'pull' | 'c0' | 'gy' | 'size' | 'drag'> & Partial<Bit>): void {
    if (room() <= 0) return;
    bits.push({ age: 0, pull: null, c0: null, gy: 0, size: 1, drag: 0, ...b });
  }

  /** A Núcleo's pixels at the size of its body (bodyPixels), or its plain ones if the atlas has no box for it. */
  function corePixels(id: string, radius: number): [number, number, number][] {
    const key = `${id}@${radius}`;
    let out = pixelCache.get(key);
    if (out) return out;
    const def = atlas.defs[id];
    const box = atlas.box(id);
    out = def && box ? bodyPixels(def, box, radius) : pixelsOf(id);
    pixelCache.set(key, out);
    return out;
  }

  /** A drawing's opaque pixels from its anchor, as [dx, dy, colour], its contour left out. */
  function pixelsOf(id: string): [number, number, number][] {
    let out = pixelCache.get(id);
    if (out) return out;
    out = [];
    const def: SpriteDef | undefined = atlas.defs[id];
    if (def) {
      const rows = def.frames[0]!;
      for (let y = 0; y < def.h; y++) {
        for (let x = 0; x < def.w; x++) {
          const ch = rows[y]![x]!;
          if (ch === '.') continue;
          const hex = def.palette[ch];
          if (!hex || hex === CONTOUR) continue;
          out.push([x + 0.5 - def.w * def.anchor[0], y + 0.5 - def.h * def.anchor[1], Number.parseInt(hex.slice(1), 16)]);
        }
      }
    }
    pixelCache.set(id, out);
    return out;
  }

  /** Turns a drawing's pixels (`list`, from its centre) at (x, y) into debris flying away from `from`. */
  function shatter(list: readonly [number, number, number][], x: number, y: number, from: { x: number; y: number }, o: { speed: number; up: number; jit: number; drag: number; life: number; keep: number; gy: number }): void {
    const keep = o.keep * keepShare(list.length, room());
    for (const [ax, ay, color] of list) {
      if (rnd() > keep) continue;
      const wx = x + ax;
      const wy = y + ay;
      const dx = wx - from.x;
      const dy = wy - from.y;
      const d = Math.hypot(dx, dy) || 1;
      const sp = o.speed * (0.4 + rnd());
      addBit({ x: wx, y: wy, vx: (dx / d) * sp + (rnd() - 0.5) * o.jit, vy: (dy / d) * sp + (rnd() - 0.5) * o.jit - o.up, drag: o.drag, gy: o.gy, color, c0: WHITE, life: o.life * (0.6 + rnd() * 0.8), lit: false });
    }
  }

  function start(x: number, y: number, boss: string, total: number, startTick: number, blow: boolean): void {
    const look = opts.bossLook(boss);
    const sprite = look?.sprite ?? 'hive';
    const R = look?.radius ?? 30;
    const cracks = corePixels(sprite, R).map(([dx, dy]) => [dx, dy] as [number, number]);
    for (let i = cracks.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [cracks[i], cracks[j]] = [cracks[j]!, cracks[i]!];
    }
    if (!cracks.length) cracks.push([0, 0]);
    show = { x, y, sprite, R, start: startTick, total: Math.max(1, total), lastK: 0, cracks, jx: 0, jy: 0, jt: 0, acc: { ring: 0, streak: 0, boom: 0, mote: 0, inward: 0, pull: 0 } };
    after = null;
    streaks.length = 0;
    if (!blow) return;
    blowFlash = reduced ? 0.12 : 0.28;
    rings.push({ x, y, r0: R, r1: R * 3.2, age: -FALL_STOP, life: 0.55, thick: 3, color: WHITE, a: 1, ease: false });
    for (let i = 0; i < (reduced ? 12 : 26); i++) {
      const a = rnd() * Math.PI * 2;
      const v = 90 + rnd() * 140;
      addBit({ x: x + Math.cos(a) * R * 0.8, y: y + Math.sin(a) * R * 0.8, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 4, color: rnd() < 0.6 ? WHITE : accent, life: 0.35 + rnd() * 0.3, lit: true, age: -FALL_STOP });
    }
  }

  function burst(x: number, y: number): void {
    const s = show;
    const sprite = s?.sprite ?? 'hive';
    const R = s?.R ?? 30;
    show = null;
    streaks.length = 0;
    for (let i = bits.length - 1; i >= 0; i--) if (bits[i]!.pull) bits.splice(i, 1);
    after = { x, y, pt: 0, sprite, R };
    rings.push({ x, y, r0: 6, r1: 340, age: 0, life: 0.75, thick: 3, color: WHITE, a: 1, ease: true });
    rings.push({ x, y, r0: 4, r1: 220, age: -0.05, life: 0.95, thick: 2, color: accent, a: 0.9, ease: true });
    rings.push({ x, y, r0: 2, r1: 140, age: -0.1, life: 1.15, thick: 1, color: GOLD, a: 0.9, ease: true });
    const sparks = [GOLD, GOLD, WHITE, WHITE, RED, accent] as const;
    for (let i = 0; i < (reduced ? 45 : 96); i++) {
      const a = rnd() * Math.PI * 2;
      const v = 80 + rnd() * 230;
      addBit({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.6, color: pick(sparks), life: 0.5 + rnd() * 0.9, lit: true, size: rnd() < 0.3 ? 2 : 1 });
    }
    shatter(corePixels(sprite, R), x, y, { x, y }, { speed: 150, up: 0, jit: 60, drag: 2.4, life: 1.3, keep: reduced ? 0.25 : 0.55, gy: 0 });
    for (let i = 0; i < (reduced ? 3 : 6); i++) {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * 18;
      booms.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, age: -i * 0.05, dur: 0.55, sc: 3, tint: GOLD });
    }
    for (let i = 0; i < (reduced ? 4 : 10); i++) {
      const a = rnd() * Math.PI * 2;
      const d = 30 + rnd() * 70;
      booms.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, age: -0.08 - rnd() * 0.5, dur: 0.42, sc: rnd() < 0.4 ? 2 : 1, tint: accent });
    }
  }

  function dissolve(e: Extract<SimEvent, { t: 'dissolve' }>): void {
    const from = { x: e.x, y: e.y };
    for (let i = 0; i + 2 < e.enemies.length; i += 3) {
      const x = e.enemies[i]!;
      const y = e.enemies[i + 1]!;
      shatter(pixelsOf(opts.enemySprite(e.enemies[i + 2]!)), x, y, from, { speed: 22, up: 14, jit: 16, drag: 1.6, life: 1.1, keep: reduced ? 0.5 : 1, gy: -6 });
      for (let k = 0; k < (reduced ? 2 : 5); k++) addBit({ x: x + (rnd() - 0.5) * 12, y: y + (rnd() - 0.5) * 12, vx: (rnd() - 0.5) * 10, vy: -20 - rnd() * 25, drag: 1, color: accent, life: 0.8 + rnd() * 0.6, lit: true });
    }
  }

  /** Throws what the timeline asks for over `ds` seconds of the fall. */
  function spawn(s: Show, f: FallFrame, ds: number): void {
    const kk = clamp01((s.lastK - 0.05) / 0.8);
    const a = s.acc;
    if (Number.isFinite(f.ringEvery)) {
      a.ring -= ds;
      if (a.ring <= 0) {
        a.ring = f.ringEvery;
        rings.push({ x: s.x, y: s.y, r0: s.R * 0.95, r1: s.R * (2.2 + 1.4 * kk), age: 0, life: 0.75, thick: kk > 0.5 ? 2 : 1, color: rings.length % 2 ? accent : WHITE, a: 0.55 + 0.4 * kk, ease: false });
      }
    }
    for (a.streak += ds * f.streaks; a.streak >= 1; a.streak--) {
      const len = (40 + 260 * kk) * (0.75 + rnd() * 0.5);
      streaks.push({ ang: rnd() * Math.PI * 2, o: s.R * (0.3 + rnd() * 0.45), len, age: 0, life: 0.42 + rnd() * 0.25, seed: rnd(), w: rnd() < 0.25 + kk * 0.4 ? 2 : 1, inward: false });
    }
    for (a.boom += ds * f.booms; a.boom >= 1; a.boom--) {
      const [dx, dy] = pick(s.cracks);
      const big = rnd() < 0.12 + kk * 0.3;
      booms.push({ x: s.x + dx, y: s.y + dy, age: 0, dur: big ? 0.5 : 0.4, sc: big ? 2 : 1, tint: accent });
      for (let i = 0; i < (reduced ? 2 : 5); i++) {
        const ang = rnd() * Math.PI * 2;
        const v = 30 + rnd() * 70;
        addBit({ x: s.x + dx, y: s.y + dy, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, drag: 5, color: pick([WHITE, accent, GOLD]), life: 0.3 + rnd() * 0.3, lit: true });
      }
    }
    for (a.mote += ds * f.motes; a.mote >= 1; a.mote--) {
      const [dx, dy] = pick(s.cracks);
      addBit({ x: s.x + dx, y: s.y + dy, vx: (rnd() - 0.5) * 14, vy: -18 - rnd() * 30, drag: 0.6, color: rnd() < 0.6 ? WHITE : accent, life: 0.6 + rnd() * 0.6, lit: true });
    }
    for (a.inward += ds * f.inward; a.inward >= 1; a.inward--) {
      streaks.push({ ang: rnd() * Math.PI * 2, o: 130 + rnd() * 170, len: 40 + rnd() * 50, age: 0, life: 0.3 + rnd() * 0.12, seed: rnd(), w: 1, inward: true });
    }
    for (a.pull += ds * f.pull; a.pull >= 1; a.pull--) {
      const ang = rnd() * Math.PI * 2;
      const d = 90 + rnd() * 170;
      addBit({ x: s.x + Math.cos(ang) * d, y: s.y + Math.sin(ang) * d, vx: 0, vy: 0, color: rnd() < 0.5 ? WHITE : accent, life: 0.5, lit: true, size: rnd() < 0.3 ? 2 : 1, pull: { cx: s.x, cy: s.y, sp: 40 } });
    }
    if (f.implode > 0) for (const st of streaks) if (!st.inward) st.len *= Math.exp(-7 * ds);
    if (f.held && streaks.length) {
      streaks.length = 0;
      for (let i = bits.length - 1; i >= 0; i--) if (bits[i]!.pull) bits.splice(i, 1);
    }
  }

  /** Ages a list by `dt` and drops what has lived its time. */
  function age<T extends { age: number }>(list: T[], dt: number, life: (it: T) => number): void {
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i]!;
      it.age += dt;
      if (it.age >= life(it)) list.splice(i, 1);
    }
  }

  function step(dt: number): void {
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!;
      b.age += dt;
      if (b.age >= b.life) {
        bits[i] = bits[bits.length - 1]!;
        bits.pop();
        continue;
      }
      if (b.age < 0) continue;
      if (b.pull) {
        const p = b.pull;
        p.sp += 520 * dt;
        const dx = p.cx - b.x;
        const dy = p.cy - b.y;
        const d = Math.hypot(dx, dy);
        if (d < 4) {
          b.age = b.life;
          continue;
        }
        b.vx = (dx / d) * p.sp;
        b.vy = (dy / d) * p.sp;
      } else {
        const k = Math.exp(-b.drag * dt);
        b.vx *= k;
        b.vy *= k;
        b.vy += b.gy * dt;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    age(rings, dt, (r) => r.life);
    age(streaks, dt, (r) => r.life);
    age(booms, dt, (r) => r.dur);
  }

  function bitSprite(lit: boolean, i: number): Sprite {
    const pool = lit ? bitSprites.lit : bitSprites.solid;
    let s = pool[i];
    if (!s) {
      s = new Sprite(atlas.pixel);
      pool.push(s);
      (lit ? litBits : solidBits).addChild(s);
    }
    s.visible = true;
    return s;
  }

  function drawBits(): void {
    let lit = 0;
    let solid = 0;
    for (const b of bits) {
      if (b.age < 0) continue;
      const k = b.age / b.life;
      const fade = k < 0.5 ? 1 : k < 0.72 ? 0.66 : k < 0.9 ? 0.4 : 0.18;
      const s = bitSprite(b.lit, b.lit ? lit++ : solid++);
      s.tint = b.c0 !== null && b.age < 0.07 ? b.c0 : b.color;
      s.alpha = fade;
      s.position.set(Math.round(b.x - b.size / 2), Math.round(b.y - b.size / 2));
      s.scale.set(b.size);
    }
    for (let i = lit; i < bitSprites.lit.length; i++) bitSprites.lit[i]!.visible = false;
    for (let i = solid; i < bitSprites.solid.length; i++) bitSprites.solid[i]!.visible = false;
  }

  /** A streak's textures: one of a few lengths (scaled to its own), its halo and white core. */
  function rayOf(len: number, w: number) {
    const L = len <= 48 ? 48 : len <= 96 ? 96 : len <= 192 ? 192 : 320;
    return { tex: rays.get(L, w > 1 ? 5 : 3, w > 1 ? 2 : 1), L };
  }

  function drawStreaks(at: { x: number; y: number }): void {
    let n = 0;
    for (const st of streaks) {
      const e = st.age / st.life;
      let x: number;
      let y: number;
      let len: number;
      let alpha: number;
      if (st.inward) {
        const hgt = st.o * (1 - e) ** 1.6;
        x = at.x + Math.cos(st.ang) * hgt;
        y = at.y + Math.sin(st.ang) * hgt;
        len = st.len * (1 - e * 0.6);
        alpha = 0.9;
      } else {
        const reach = reduced ? 1 : 1 - (1 - clamp01(st.age / 0.08)) ** 3;
        const env = Math.min(clamp01(st.age / 0.05), clamp01((1 - e) / 0.35));
        const flick = reduced ? 1 : 0.75 + 0.25 * Math.abs(Math.sin(clock * 40 + st.seed * 100));
        x = at.x + Math.cos(st.ang) * st.o;
        y = at.y + Math.sin(st.ang) * st.o;
        len = st.len * reach;
        alpha = env * flick;
      }
      if (len < 1 || alpha <= 0.01) continue;
      let pair = streakSprites[n];
      if (!pair) {
        pair = { halo: new Sprite(), core: new Sprite() };
        for (const s of [pair.halo, pair.core]) {
          s.anchor.set(0, 0.5);
          streakLayer.addChild(s);
        }
        streakSprites.push(pair);
      }
      n++;
      const { tex, L } = rayOf(len, st.w);
      // An inward streak falls towards the centre head first, its tail fading out behind it.
      const ang = st.ang;
      for (const [s, t, tint, a] of [
        [pair.halo, tex.halo, accent, alpha * 0.5],
        [pair.core, tex.core, WHITE, alpha],
      ] as const) {
        s.visible = true;
        s.texture = t;
        s.tint = tint;
        s.alpha = a;
        s.position.set(Math.round(x), Math.round(y));
        s.rotation = ang;
        s.scale.set(len / L, 1);
      }
    }
    for (let i = n; i < streakSprites.length; i++) {
      streakSprites[i]!.halo.visible = false;
      streakSprites[i]!.core.visible = false;
    }
  }

  function drawBooms(): void {
    const body = atlas.frames['fx-boom'];
    const heart = atlas.frames['fx-boom-core'];
    let n = 0;
    if (body && heart) {
      for (const b of booms) {
        if (b.age < 0) continue;
        const f = Math.floor((b.age / b.dur) * body.length);
        if (f < 0 || f >= body.length) continue;
        let pair = boomSprites[n];
        if (!pair) {
          pair = { body: new Sprite(), core: new Sprite() };
          for (const s of [pair.body, pair.core]) {
            s.anchor.set(0.5);
            boomLayer.addChild(s);
          }
          boomSprites.push(pair);
        }
        n++;
        pair.body.texture = body[f]!;
        pair.body.tint = b.tint;
        pair.core.texture = heart[f]!;
        for (const s of [pair.body, pair.core]) {
          s.visible = true;
          s.position.set(Math.round(b.x), Math.round(b.y));
          s.scale.set(b.sc);
        }
      }
    }
    for (let i = n; i < boomSprites.length; i++) {
      boomSprites[i]!.body.visible = false;
      boomSprites[i]!.core.visible = false;
    }
  }

  function drawRings(): void {
    for (const r of rings) {
      if (r.age < 0) continue;
      const e = r.age / r.life;
      const rad = r.ease ? r.r0 + (r.r1 - r.r0) * (1 - (1 - e) ** 3) : r.r0 + (r.r1 - r.r0) * e;
      lines.circle(r.x, r.y, rad).stroke({ width: r.thick, color: r.color, alpha: r.a * (reduced ? 1 - e : 1 - e * 0.5) });
    }
  }

  function iceTexture(r: number): Texture {
    let t = iceTex.get(r);
    if (t) return t;
    t = canvasTexture(2 * r + 1, 2 * r + 1, (x, y) => iceTexel(x, y, r));
    iceTex.set(r, t);
    return t;
  }

  /** The Escarcha's ice on the ground, and the shards a probe kicks up skidding on it. */
  function drawIce(sim: Sim, dt: number): void {
    const F = sim.anomaly?.frost;
    const patches = F && sim.frost ? sim.frost.patches : [];
    let n = 0;
    for (const patch of patches) {
      const r = Math.round(iceRadius(patch, sim.tick, F!));
      if (r < 2) continue;
      let s = iceSprites[n];
      if (!s) {
        s = new Sprite();
        s.anchor.set(0.5);
        iceSprites.push(s);
        ice.addChild(s);
      }
      n++;
      const left = 1 - clamp01((sim.tick - patch.born) / Math.max(1, ticks(F!.seconds)));
      s.visible = true;
      s.texture = iceTexture(r);
      s.tint = ICE;
      s.alpha = 0.25 + 0.4 * left;
      s.position.set(Math.round(patch.x), Math.round(patch.y));
    }
    for (let i = n; i < iceSprites.length; i++) iceSprites[i]!.visible = false;
    if (!F) return;
    // Skidding: shards thrown sideways from a probe moving on the ice (a third with reduced motion).
    skidDue += dt * (reduced ? 4 : 12);
    const due = Math.floor(skidDue);
    skidDue -= due;
    if (!due) return;
    for (const p of sim.probes) {
      if (p.fx['onIce'] !== 1 || p.life !== 'up') continue;
      const vx = p.x - p.px;
      const vy = p.y - p.py;
      const sp = Math.hypot(vx, vy);
      if (sp < 0.05) continue;
      for (let k = 0; k < due; k++) {
        const side = rnd() < 0.5 ? -1 : 1;
        const v = 20 + rnd() * 30;
        addBit({ x: p.x - (vx / sp) * 6, y: p.y - (vy / sp) * 6 + 4, vx: (-vy / sp) * v * side - (vx / sp) * 10, vy: (vx / sp) * v * side - (vy / sp) * 10, drag: 6, color: pick(ICE_SHARDS), life: 0.25 + rnd() * 0.2, lit: false });
      }
    }
  }

  return {
    layer,
    ice,
    flash,
    feed(e) {
      if (e.t === 'bossDown') {
        // The show's own clock is the sim's: the fall started on the tick before this event is drawn.
        start(e.x, e.y, e.boss, e.ticks, -1, true);
      } else if (e.t === 'dissolve') dissolve(e);
      else if (e.t === 'coreBurst') burst(e.x, e.y);
    },
    focus(probe) {
      if (show) {
        const k = clamp01(show.lastK);
        return pullFocus(probe, show, fallFrame(k, show.total / 60, reduced).camK);
      }
      if (after) return pullFocus(probe, after, afterFrame(after.pt, reduced).camK);
      return probe;
    },
    draw(sim, alpha, dt, view, screen) {
      clock += dt;
      const fall = sim.fall;
      // A fall already going when this stage began (or a blow this stage missed): the show joins it.
      if (fall && (!show || show.start < 0)) {
        if (!show || show.x !== fall.x || show.y !== fall.y) start(fall.x, fall.y, fall.boss, fall.total, fall.start, false);
        show!.start = fall.start;
        show!.total = fall.total;
      }
      // The run ended mid-fall (no burst): the show goes.
      if (!fall && show && show.start >= 0) show = null;
      lines.clear();
      veil.clear();
      flash.clear();
      let veilTo = 0;
      if (show) {
        const s = show;
        const k = clamp01((sim.tick - 1 + alpha - s.start) / s.total);
        const seconds = s.total / 60;
        const f = fallFrame(k, seconds, reduced);
        // At most a tenth of a second of throwing per frame: a lag spike, a tab coming back or a replay that jumps would
        // otherwise throw seconds of streaks and blasts at once.
        const ds = Math.min(MAX_SPAWN_STEP, Math.max(0, (k - s.lastK) * seconds));
        s.lastK = k;
        if (!f.frozen) spawn(s, f, ds);
        veilTo = f.veil;
        // The tremble, 30 times a second.
        s.jt -= dt;
        if (s.jt <= 0) {
          s.jt = 1 / 30;
          s.jx = Math.round((rnd() * 2 - 1) * f.jitter);
          s.jy = Math.round((rnd() * 2 - 1) * f.jitter);
        }
        const x = Math.round(s.x) + s.jx;
        const y = Math.round(s.y) + s.jy;
        const frames = atlas.frames[s.sprite];
        const whites = atlas.white[s.sprite];
        const def = atlas.defs[s.sprite];
        const fr = frames && def?.fps ? Math.floor(clock * def.fps * (1 + 3 * clamp01((k - 0.05) / 0.8))) % frames.length : 0;
        core.visible = !!frames && f.colour > 0 && !f.held;
        coreWhite.visible = !!whites && !f.held;
        halo.visible = !!whites && !f.held;
        if (frames) core.texture = frames[fr]!;
        if (whites) {
          coreWhite.texture = whites[fr]!;
          halo.texture = whites[fr]!;
        }
        // At the size of its body, as the stage drew it a moment ago (boss-scale.ts).
        const box = atlas.box(s.sprite);
        const body = box ? bossScale(box, s.R, opts.zoom()) : 1;
        const pivot = box && def ? bossAnchor(def, box) : { x: 0.5, y: 0.5 };
        for (const sp of [core, coreWhite, halo]) sp.anchor.set(pivot.x, pivot.y);
        for (const sp of [core, coreWhite]) {
          sp.position.set(x, y);
          sp.scale.set(f.shrink * body);
        }
        coreWhite.alpha = f.white;
        halo.position.set(x, y);
        halo.scale.set(f.shrink * body * 1.12);
        halo.alpha = f.frozen ? 0.8 : Math.min(1, 0.25 + 0.75 * f.white) * 0.45;
        // Its glows: the accent's, wide, and the white one, closer.
        glowOuter.visible = glowInner.visible = !f.held && !f.frozen;
        glowOuter.texture = glowInner.texture = glowBig;
        glowOuter.position.set(s.x, s.y);
        glowOuter.width = glowOuter.height = s.R * f.outer * 2;
        glowOuter.tint = accent;
        glowOuter.alpha = Math.min(1, f.outerA);
        glowInner.position.set(s.x, s.y);
        glowInner.width = glowInner.height = s.R * f.inner * 2;
        glowInner.tint = WHITE;
        glowInner.alpha = Math.min(1, f.innerA);
        if (f.held) {
          // The held breath: one white point, pulsing (still with reduced motion).
          const pulse = reduced ? 1 : 0.75 + 0.25 * Math.sin(clock * 40);
          glowInner.visible = true;
          glowInner.texture = glowSmall;
          glowInner.width = glowInner.height = 19;
          glowInner.alpha = pulse;
          const cx = Math.floor(s.x);
          const cy = Math.floor(s.y);
          lines.rect(cx - 6, cy, 13, 1).fill({ color: WHITE, alpha: 0.9 * pulse });
          lines.rect(cx, cy - 6, 1, 13).fill({ color: WHITE, alpha: 0.9 * pulse });
        }
        // The wave that dissolves the fauna, at the sim's own speed, until it leaves the screen.
        const r = (sim.content.coreFall.wave * Math.max(0, sim.tick - 1 + alpha - s.start)) / 60;
        const reach = Math.hypot(view.w, view.h) / 2 + Math.hypot(view.x + view.w / 2 - s.x, view.y + view.h / 2 - s.y);
        const fade = 1 - clamp01((r - reach) / 60);
        if (r > 1 && fade > 0) {
          lines.circle(s.x, s.y, r).stroke({ width: 2, color: WHITE, alpha: 0.9 * fade });
          if (r > 6) lines.circle(s.x, s.y, r - 4).stroke({ width: 4, color: accent, alpha: 0.4 * fade });
          if (r > 18) lines.circle(s.x, s.y, r - 12).stroke({ width: 8, color: accent, alpha: 0.18 * fade });
        }
      } else {
        core.visible = coreWhite.visible = halo.visible = false;
        glowOuter.visible = glowInner.visible = false;
      }
      if (after) {
        const a = afterFrame(after.pt, reduced);
        after.pt += dt;
        veilTo = a.veil;
        if (a.glow > 0) {
          const e = 1 - a.glow;
          glowOuter.visible = glowInner.visible = true;
          glowOuter.texture = glowInner.texture = glowBig;
          glowInner.position.set(after.x, after.y);
          glowInner.width = glowInner.height = 300 * (0.6 + 0.4 * e);
          glowInner.tint = WHITE;
          glowInner.alpha = 0.9 * a.glow;
          glowOuter.position.set(after.x, after.y);
          glowOuter.width = glowOuter.height = 460;
          glowOuter.tint = accent;
          glowOuter.alpha = 0.5 * a.glow;
        }
        if (a.flash > 0.003) flash.rect(0, 0, screen.w, screen.h).fill({ color: WHITE, alpha: a.flash });
        if (a.camK <= 0 && a.flash <= 0 && a.veil <= 0 && a.glow <= 0) after = null;
      }
      if (blowFlash > 0.003) {
        flash.rect(0, 0, screen.w, screen.h).fill({ color: WHITE, alpha: blowFlash });
        blowFlash = Math.max(0, blowFlash - dt * (0.28 / 0.12));
      }
      // The veil eases to where the timeline wants it.
      veilNow += (veilTo - veilNow) * (1 - Math.exp(-4 * dt));
      if (veilNow > 0.004) veil.rect(view.x - 4, view.y - 4, view.w + 8, view.h + 8).fill({ color: VEIL, alpha: veilNow });
      step(dt);
      drawIce(sim, dt);
      drawRings();
      drawStreaks(show ?? after ?? { x: 0, y: 0 });
      drawBooms();
      drawBits();
    },
    setReduced(on) {
      reduced = on;
    },
    destroy() {
      rays.destroy();
      glowSmall.destroy(true);
      glowBig.destroy(true);
      for (const t of iceTex.values()) t.destroy(true);
      iceTex.clear();
    },
  };
}
