// The probe's death on screen (the owner's storyboard, 2026-12-12; DESIGN_SYSTEM «La muerte de la sonda»). Until then a
// lost probe simply vanished under «Sonda perdida». Now, in at most 5 s:
// - the blow (golpe): the killing hit turns the probe white and time slows for a moment;
// - the charge (carga): the camera leans in and tilts, the world fades to black and white and then to black while a
//   black pixel vignette closes in, and the probe, the only light left, fills with white glints;
// - the implosion and the flash (destello): its light pinches to a point and the screen goes white, as at a Núcleo's
//   death;
// - the burst (estallido): it breaks into its own pixels and the loot it carried spills out, while the colours, the zoom
//   and the tilt come home;
// - the mosaic (mosaico): the screen breaks into ever bigger pixels and goes black into the results.
// In a group each player sees only their own (the owner): a fall that can still be revived is a short version (the blow,
// the white, a small flash and sparks) and the probe stays down to be revived; the burst comes when the whole group is
// down (my own probe bursts where it lies); a player already watching a teammate only sees the mosaic; a probe whose
// bleed-out ends breaks up quietly. It is all drawing: the sim is never touched (it has already stopped for a solo death).
// Reduced motion keeps the light and the order but drops the tilt, the zoom, the tremble and the slow motion, softens
// the flash and fades instead of the mosaic, in about half the time.

import { ColorMatrixFilter, Container, Graphics, Sprite, Texture, TextureSource } from 'pixi.js';
import type { SpriteDef } from '../sprites';
import type { Atlas } from './atlas';
import { createMosaicFilter, type MosaicFilter } from './mosaic-filter';
import { glowLevel } from './player-fx';

/** Who is dying and how (see above). */
export const DEATH_VARIANTS = ['solo', 'fall', 'wipe', 'watch', 'out'] as const;
export type DeathVariant = (typeof DEATH_VARIANTS)[number];

/** The moments of a variant (s from its start). */
export interface DeathTimes {
  /** End of the blow: the hit's white and the slow motion. */
  impact: number;
  /** End of the charge: the world at its blackest, the implosion starts. */
  charge: number;
  /** The white flash (Infinity: none). */
  flash: number;
  /** When the probe breaks up (Infinity: it stays, as a fallen probe in a group). */
  pop: number;
  /** The colours, the zoom and the tilt are home. */
  back: number;
  /** The mosaic (or the fade) starts. */
  mosaic: number;
  end: number;
  /** From when a click or a key may skip (Infinity: never), and where it jumps. */
  skipFrom: number;
  skipTo: number;
  /** The probe bursts with its loot at the flash. */
  burst: boolean;
}

type Shape = Omit<DeathTimes, 'skipTo'> & {
  /** How strong the charge is (the group's fall is half). */
  strength: number;
  /** How close the camera comes, and how far it tilts (rad), at the charge's end. */
  zoom: number;
  tilt: number;
  /** The flash's peak. */
  flashPeak: number;
  /** The white of the hit itself (0: the white grows from nothing). */
  hitWhite: number;
  /** Slow motion during the blow. */
  slow: boolean;
};

const NONE = Number.POSITIVE_INFINITY;
/** How long the flash fades, and the mosaic runs (normal motion). */
const FLASH_FADE = 0.35;
const FLASH_FADE_REDUCED = 0.6;
const MOSAIC_S = 1.2;
/** How long the slow motion lasts and how slow it starts. */
const SLOW_S = 0.8;
const SLOW_MIN = 0.3;
/** The world's light at the charge's darkest (1: untouched). */
const DARKEST = 0.08;

const SHAPES: Record<DeathVariant, { full: Shape; reduced: Shape }> = {
  solo: {
    full: { impact: 0.3, charge: 2.0, flash: 2.2, pop: 2.2, back: 3.4, mosaic: 3.4, end: 4.8, skipFrom: 2.2, burst: true, strength: 1, zoom: 1, tilt: 0.05, flashPeak: 0.9, hitWhite: 1, slow: true },
    reduced: { impact: 0.2, charge: 1.0, flash: 1.1, pop: 1.1, back: 1.6, mosaic: 1.6, end: 2.2, skipFrom: 1.1, burst: true, strength: 1, zoom: 0, tilt: 0, flashPeak: 0.35, hitWhite: 1, slow: false },
  },
  fall: {
    // No slow motion here: the group's world keeps running, and slowed sparks over it would read as a glitch.
    full: { impact: 0.3, charge: 1.2, flash: 1.35, pop: NONE, back: 2.0, mosaic: 2.0, end: 2.0, skipFrom: NONE, burst: false, strength: 0.5, zoom: 0.4, tilt: 0.025, flashPeak: 0.5, hitWhite: 1, slow: false },
    reduced: { impact: 0.2, charge: 0.6, flash: 0.7, pop: NONE, back: 1.1, mosaic: 1.1, end: 1.1, skipFrom: NONE, burst: false, strength: 0.5, zoom: 0, tilt: 0, flashPeak: 0.3, hitWhite: 1, slow: false },
  },
  wipe: {
    full: { impact: 0, charge: 1.0, flash: 1.2, pop: 1.2, back: 2.0, mosaic: 2.0, end: 3.2, skipFrom: 1.2, burst: true, strength: 1, zoom: 0.7, tilt: 0.035, flashPeak: 0.9, hitWhite: 0, slow: false },
    reduced: { impact: 0, charge: 0.5, flash: 0.6, pop: 0.6, back: 1.0, mosaic: 1.0, end: 1.6, skipFrom: 0.6, burst: true, strength: 1, zoom: 0, tilt: 0, flashPeak: 0.35, hitWhite: 0, slow: false },
  },
  watch: {
    full: { impact: 0, charge: 0, flash: NONE, pop: 0, back: 0, mosaic: 0.2, end: 1.4, skipFrom: 0, burst: false, strength: 0, zoom: 0, tilt: 0, flashPeak: 0, hitWhite: 0, slow: false },
    reduced: { impact: 0, charge: 0, flash: NONE, pop: 0, back: 0, mosaic: 0.2, end: 1.0, skipFrom: 0, burst: false, strength: 0, zoom: 0, tilt: 0, flashPeak: 0, hitWhite: 0, slow: false },
  },
  out: {
    full: { impact: 0.3, charge: 0.3, flash: NONE, pop: 0.3, back: 0.3, mosaic: 0.8, end: 0.8, skipFrom: NONE, burst: false, strength: 0, zoom: 0, tilt: 0, flashPeak: 0, hitWhite: 0, slow: false },
    reduced: { impact: 0.2, charge: 0.2, flash: NONE, pop: 0.2, back: 0.2, mosaic: 0.6, end: 0.6, skipFrom: NONE, burst: false, strength: 0, zoom: 0, tilt: 0, flashPeak: 0, hitWhite: 0, slow: false },
  },
};

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const inOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) * (-2 * t + 2)) / 2);
const span = (t: number, from: number, to: number) => (to <= from ? (t >= to ? 1 : 0) : clamp01((t - from) / (to - from)));

/** The moments of `variant` (see DeathTimes). */
export function deathTimes(variant: DeathVariant, reduced: boolean): DeathTimes {
  const s = SHAPES[variant][reduced ? 'reduced' : 'full'];
  return { impact: s.impact, charge: s.charge, flash: s.flash, pop: s.pop, back: s.back, mosaic: s.mosaic, end: s.end, skipFrom: s.skipFrom, skipTo: s.mosaic, burst: s.burst };
}

/** One frame of a death: what shows, how strong, and what the rest of the stage does. */
export interface DeathFrame {
  /** The probe is still there to draw (until it breaks up). */
  shown: boolean;
  /** Its white copy's opacity over it. */
  white: number;
  /** Its glow (0–1) and how far the implosion has drawn it into a point (0–1). */
  glow: number;
  pinch: number;
  /** The world's colour drained (0–1) and its light (1: untouched). */
  grey: number;
  light: number;
  /** The black pixel vignette (0–1). */
  vignette: number;
  /** How much closer the camera comes (1: as it was) and how far it tilts (rad). */
  zoom: number;
  tilt: number;
  /** The speed of the effects' time (slow motion: under 1). */
  timeScale: number;
  /** How far the probe trembles (texels). */
  jitter: number;
  /** Per second: white glints around it, and motes drawn into it (the implosion). */
  glints: number;
  inward: number;
  /** The screen's white flash (0–1). */
  flash: number;
  /** The mosaic's progress (0–1) and the black over everything (0–1). */
  mosaic: number;
  fade: number;
  /** A click or a key may skip now. */
  skippable: boolean;
  done: boolean;
}

/** The death of `variant`, `t` seconds in. */
export function deathFrame(t: number, variant: DeathVariant, reduced: boolean): DeathFrame {
  const s = SHAPES[variant][reduced ? 'reduced' : 'full'];
  const shown = t < s.pop;
  // The charge rises over the blow and the charge; after the flash (or the pop) it all comes home by `back`.
  const after = Math.min(s.flash, s.pop, s.end);
  const rise = s.strength > 0 ? inOut(span(t, 0, s.charge)) : 0;
  const home = 1 - inOut(span(t, after, s.back));
  const k = t < after ? rise : Number.isFinite(after) ? home * (s.charge > 0 ? 1 : 0) : rise;
  const pinch = shown && t >= s.charge && t < s.pop ? span(t, s.charge, s.pop) : 0;
  let white = 0;
  if (shown) {
    if (t < s.impact && s.hitWhite > 0) white = s.hitWhite;
    else if (t < s.charge) white = s.hitWhite > 0 ? 0.7 + 0.3 * span(t, s.impact, s.charge) : span(t, 0, Math.max(s.impact, s.charge));
    else if (t < after) white = 1;
    else white = s.pop === NONE ? home : 1;
  }
  const flashFade = reduced ? FLASH_FADE_REDUCED : FLASH_FADE;
  const flash = Number.isFinite(s.flash) && t >= s.flash ? s.flashPeak * (1 - span(t, s.flash, s.flash + flashFade)) : 0;
  const mosaic = !reduced && t >= s.mosaic && s.end > s.mosaic && variant !== 'out' ? inOut(span(t, s.mosaic, s.mosaic + Math.min(MOSAIC_S, s.end - s.mosaic))) : 0;
  const ending = variant === 'solo' || variant === 'wipe' || variant === 'watch';
  const fadeFrom = reduced ? s.mosaic : s.mosaic + 0.4;
  const fadeTo = reduced ? Math.max(fadeFrom, s.end - 0.2) : s.mosaic + Math.min(MOSAIC_S, s.end - s.mosaic);
  const fade = ending ? span(t, fadeFrom, fadeTo) : 0;
  const charging = shown && t >= s.impact && t < s.charge;
  return {
    shown,
    white,
    glow: shown ? Math.max(white * 0.6, k) : 0,
    pinch,
    grey: k * Math.min(1, s.strength * 2),
    light: 1 - (1 - (s.strength >= 1 ? DARKEST : 0.55)) * k,
    vignette: k * s.strength,
    zoom: reduced ? 1 : 1 + s.zoom * k,
    tilt: reduced ? 0 : s.tilt * k,
    timeScale: s.slow && !reduced ? SLOW_MIN + (1 - SLOW_MIN) * inOut(span(t, 0, SLOW_S)) : 1,
    jitter: reduced || !charging ? 0 : 1.5 * span(t, s.impact, s.charge) * s.strength,
    glints: charging ? (6 + 24 * span(t, s.impact, s.charge)) * s.strength * (reduced ? 0.5 : 1) : 0,
    inward: pinch > 0 ? (reduced ? 8 : 18) * s.strength : 0,
    flash,
    mosaic,
    fade,
    skippable: t >= s.skipFrom,
    done: t >= s.end,
  };
}

/**
 * How many coins (or dust) spill out of a probe that carried `amount`: a few for a little, more for more (the square
 * root), at most `cap`; none for nothing.
 */
export function spillCount(amount: number, cap: number): number {
  if (!(amount > 0)) return 0;
  return Math.min(cap, Math.max(3, Math.round(Math.sqrt(amount))));
}

/**
 * The colour matrix that drains the world (`grey` 0–1) and darkens it (`light`: 1 untouched), as the 20 numbers of a
 * ColorMatrixFilter (rows r, g, b, a; the fifth column an offset).
 */
export function deathMatrix(grey: number, light: number): number[] {
  const g = clamp01(grey);
  const l = Math.max(0, light);
  // Luma weights (Rec. 601), mixed with the identity by `g`, then scaled by the light.
  const lum = [0.299, 0.587, 0.114];
  const row = (i: number) => [0, 1, 2].map((j) => ((1 - g) * (i === j ? 1 : 0) + g * lum[j]!) * l);
  return [...row(0), 0, 0, ...row(1), 0, 0, ...row(2), 0, 0, 0, 0, 0, 1, 0];
}

const WHITE = 0xffffff;
const GOLD = 0xffc94a;
/** A fallen probe's look in a group (stage.ts drawProbes), which the short version ends on. */
const DOWN_TINT = 0x8890c4;
const DOWN_ALPHA = 0.6;
const BLACK = 0x000000;
/** The most pixels of light and debris alive at once (half with reduced motion). */
const MAX_BITS = 700;
/** The contour colour of the game's sprites (left out of the debris). */
const CONTOUR = '#0b0c24';
/** The vignette's frames (from the edge in), each a little lighter. */
const VIGNETTE_BANDS = 9;

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: number;
  age: number;
  life: number;
  size: number;
  drag: number;
  /** Drawn into the probe (the implosion). */
  inward: boolean;
}

interface Ring {
  r0: number;
  r1: number;
  age: number;
  life: number;
  color: number;
  /** Its centre from the probe's (an echo's), 0 by default. */
  x?: number;
  y?: number;
}

interface Loot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** A small hop over the ground (world units) and its speed: coins jump out and land. */
  z: number;
  vz: number;
  frames: Texture[];
  phase: number;
}

/** What the stage hands a death when it starts: where my probe is and how it is drawn there. */
export interface DeathStart {
  variant: DeathVariant;
  probe: number;
  x: number;
  y: number;
  /** The frame on screen, its white copy, its mirror (-1 or 1) and its drawing (for the debris). */
  texture: Texture;
  white: Texture;
  flip: number;
  def: SpriteDef | undefined;
  /** The loot the death costs (half the run's, GDD §5): it spills out. */
  coins: number;
  dust: number;
}

export interface ProbeDeath {
  /** Over the world, with its transform (the stage copies it): the probe, its light, its debris and its loot. */
  readonly layer: Container;
  /** Over everything, in screen pixels: the vignette, the flash and the black. */
  readonly screen: Graphics;
  /** Drains and darkens the world's layers while a death plays. */
  readonly filter: ColorMatrixFilter;
  /** Breaks the whole screen into big pixels at the end (null without WebGL). */
  readonly mosaic: MosaicFilter | null;
  start(s: DeathStart): void;
  /** Advances the death by `dt` real seconds and answers its frame (null: none playing). */
  advance(dt: number): DeathFrame | null;
  /** The probe the stage must not draw itself now (the death draws it, or it is gone), or -1. */
  hides(): number;
  /** Where the dying probe is (world units), the centre of the camera's lean; null when none. */
  at(): { x: number; y: number } | null;
  /** Draws the death; `screen` is the canvas's size and `zoom` the camera's (texels for the vignette). */
  draw(screen: { w: number; h: number }, zoom: number): void;
  /** A click or a key: jumps to the mosaic when it may, and answers how long is left (s), or null. */
  skip(): number | null;
  /** How long is left of the death playing (s), 0 when none. */
  left(): number;
  /** The variant playing, or null. */
  playing(): DeathVariant | null;
  /** Ends the death playing now (my probe stood up mid-fall, or came back at a new layer): nothing of it stays. */
  stop(): void;
  /** Reduced motion from the next death on: the one playing keeps its own timeline (the screens wait for it). */
  setReduced(on: boolean): void;
  destroy(): void;
}

function glowTexture(r: number): Texture {
  const size = 2 * r + 1;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = glowLevel(x, y, r);
      if (a <= 0) continue;
      const i = (y * size + x) * 4;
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

/** A drawing's opaque pixels from its centre, as [dx, dy, colour], its contour left out. */
export function probePixels(def: SpriteDef | undefined, flip = 1): [number, number, number][] {
  const out: [number, number, number][] = [];
  if (!def) return out;
  const rows = def.frames[0]!;
  for (let y = 0; y < def.h; y++) {
    for (let x = 0; x < def.w; x++) {
      const ch = rows[y]![x]!;
      if (ch === '.') continue;
      const hex = def.palette[ch];
      if (!hex || hex === CONTOUR) continue;
      out.push([(x + 0.5 - def.w / 2) * flip, y + 0.5 - def.h / 2, Number.parseInt(hex.slice(1), 16)]);
    }
  }
  return out;
}

/** The death of my own probe on the stage (see the top of this file). */
export function createProbeDeath(opts: { atlas: Atlas; reduced: boolean; webgl: boolean; shake?: (amount: number) => void }): ProbeDeath {
  /** The reduced motion of the death playing (fixed when it starts) and the one the next death takes. */
  let reduced = opts.reduced;
  let reducedNext = opts.reduced;
  const { atlas } = opts;
  let seed = 11;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };

  const layer = new Container({ label: 'probeDeath' });
  const light = new Container();
  light.blendMode = 'add';
  const glowBig = glowTexture(40);
  const glow = new Sprite(glowBig);
  const halo = new Sprite(glowBig);
  // The burst's white blast: a disc of light that swells and fades at the flash.
  const blast = new Sprite(glowBig);
  glow.anchor.set(0.5);
  halo.anchor.set(0.5);
  blast.anchor.set(0.5);
  blast.visible = false;
  const lines = new Graphics();
  const bitLayer = new Container();
  light.addChild(glow, halo, blast, lines, bitLayer);
  const body = new Sprite();
  const bodyWhite = new Sprite();
  body.anchor.set(0.5);
  bodyWhite.anchor.set(0.5);
  const lootLayer = new Container();
  const debrisLayer = new Container();
  layer.addChild(lootLayer, light, body, bodyWhite, debrisLayer);
  layer.visible = false;
  const screen = new Graphics({ label: 'probeDeathScreen' });
  const filter = new ColorMatrixFilter();
  const mosaic = opts.webgl ? createMosaicFilter() : null;

  const bits: Bit[] = [];
  const debris: Bit[] = [];
  const rings: Ring[] = [];
  const loot: Loot[] = [];
  const bitSprites: Sprite[] = [];
  const debrisSprites: Sprite[] = [];
  const lootSprites: Sprite[] = [];
  let now: DeathStart | null = null;
  let t = 0;
  let frame: DeathFrame | null = null;
  let popped = false;
  let flashed = false;
  let acc = { glint: 0, inward: 0 };
  /** The blast's age (s) and size (a whole burst or a group's small one); Infinity: none. */
  let blastAge = Number.POSITIVE_INFINITY;
  let blastBig = true;
  /** Smaller bursts that follow the big one around it, like a Núcleo's, each at its time. */
  const echoes: { x: number; y: number; at: number }[] = [];
  const shake = (amount: number) => {
    if (!reduced) opts.shake?.(amount);
  };

  const room = () => (reduced ? MAX_BITS / 2 : MAX_BITS) - bits.length - debris.length;
  function addBit(list: Bit[], b: Omit<Bit, 'age' | 'inward' | 'size' | 'drag'> & Partial<Bit>): void {
    if (room() <= 0) return;
    list.push({ age: 0, inward: false, size: 1, drag: 0, ...b });
  }

  function hit(): void {
    if (!now) return;
    shake(3);
    rings.push({ r0: 6, r1: 26, age: 0, life: 0.45, color: WHITE });
    for (let i = 0; i < (reduced ? 10 : 22); i++) {
      const a = rnd() * Math.PI * 2;
      const v = 50 + rnd() * 90;
      addBit(bits, { x: Math.cos(a) * 5, y: Math.sin(a) * 5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 4, color: WHITE, life: 0.3 + rnd() * 0.3 });
    }
  }

  /** The flash's sparks: the whole burst with its debris and loot, or (a group's fall) a small one. */
  function pop(full: boolean): void {
    if (!now) return;
    shake(full ? 10 : 4);
    blastAge = 0;
    blastBig = full;
    rings.push({ r0: 4, r1: full ? 260 : 70, age: 0, life: full ? 0.75 : 0.5, color: WHITE });
    if (full) {
      rings.push({ r0: 3, r1: 170, age: -0.06, life: 0.95, color: GOLD });
      rings.push({ r0: 2, r1: 110, age: -0.12, life: 1.1, color: WHITE });
      // A few smaller bursts go off around it in the next moments.
      for (let i = 0; i < (reduced ? 2 : 4); i++) {
        const a = rnd() * Math.PI * 2;
        const d = 14 + rnd() * 22;
        echoes.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, at: 0.08 + i * 0.07 + rnd() * 0.04 });
      }
    }
    sparkle(0, 0, full ? (reduced ? 60 : 130) : reduced ? 10 : 24, full ? 300 : 130, full);
    if (!full) return;
    // Its own pixels fly apart (white as they break off, then their colour).
    const keep = reduced ? 0.5 : 1;
    for (const [dx, dy, color] of probePixels(now.def, now.flip)) {
      if (rnd() > keep) continue;
      const d = Math.hypot(dx, dy) || 1;
      const sp = 60 + rnd() * 110;
      addBit(debris, { x: dx, y: dy, vx: (dx / d) * sp + (rnd() - 0.5) * 50, vy: (dy / d) * sp + (rnd() - 0.5) * 50, drag: 2.2, color, life: 1.1 + rnd() * 0.6 });
    }
    // The loot it carried spills out and lands around it.
    const spill = (n: number, frames: Texture[] | undefined) => {
      if (!frames?.length) return;
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2;
        const v = 45 + rnd() * 75;
        loot.push({ x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, z: 0, vz: 70 + rnd() * 60, frames, phase: rnd() * 4 });
      }
    };
    spill(spillCount(now.coins, reduced ? 12 : 24), atlas.frames.coin);
    spill(spillCount(now.dust, reduced ? 8 : 16), atlas.frames.dust);
  }

  /** `n` sparks from (x, y), white and some Solar, at up to `speed`; bigger ones in a whole burst. */
  function sparkle(x: number, y: number, n: number, speed: number, big: boolean): void {
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const v = speed * (0.25 + 0.75 * rnd());
      addBit(bits, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.6, color: rnd() < 0.7 ? WHITE : GOLD, life: 0.5 + rnd() * 0.8, size: big && rnd() < 0.4 ? 2 : 1 });
    }
  }

  /** A fallen probe whose time ran out: it comes apart quietly, its pixels lifting off. */
  function dissolve(): void {
    if (!now) return;
    for (const [dx, dy, color] of probePixels(now.def, now.flip)) {
      if (rnd() > (reduced ? 0.5 : 0.9)) continue;
      addBit(debris, { x: dx, y: dy, vx: (rnd() - 0.5) * 20, vy: -12 - rnd() * 22, drag: 1, color, life: 0.5 + rnd() * 0.4 });
    }
  }

  function spawn(f: DeathFrame, ds: number): void {
    acc.glint += f.glints * ds;
    while (acc.glint >= 1) {
      acc.glint -= 1;
      const a = rnd() * Math.PI * 2;
      const d = 6 + rnd() * 14;
      addBit(bits, { x: Math.cos(a) * d, y: Math.sin(a) * d, vx: Math.cos(a) * 12, vy: Math.sin(a) * 12, color: WHITE, life: 0.18 + rnd() * 0.25, size: rnd() < 0.25 ? 2 : 1 });
    }
    acc.inward += f.inward * ds;
    while (acc.inward >= 1) {
      acc.inward -= 1;
      const a = rnd() * Math.PI * 2;
      const d = 30 + rnd() * 30;
      addBit(bits, { x: Math.cos(a) * d, y: Math.sin(a) * d, vx: -Math.cos(a) * 120, vy: -Math.sin(a) * 120, color: WHITE, life: d / 120, inward: true });
    }
  }

  function stepBits(list: Bit[], ds: number): void {
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i]!;
      b.age += ds;
      if (b.age >= b.life) {
        list.splice(i, 1);
        continue;
      }
      const k = Math.exp(-b.drag * ds);
      b.vx *= k;
      b.vy *= k;
      b.x += b.vx * ds;
      b.y += b.vy * ds;
    }
  }

  function sync(list: readonly Bit[], sprites: Sprite[], into: Container, alphaOf: (b: Bit) => number): void {
    for (let i = 0; i < list.length; i++) {
      let s = sprites[i];
      if (!s) {
        s = new Sprite(atlas.pixel);
        s.anchor.set(0.5);
        sprites.push(s);
        into.addChild(s);
      }
      const b = list[i]!;
      s.visible = true;
      s.position.set(Math.round(b.x), Math.round(b.y));
      s.scale.set(b.size);
      s.tint = b.color;
      s.alpha = alphaOf(b);
    }
    for (let i = list.length; i < sprites.length; i++) sprites[i]!.visible = false;
  }

  function reset(): void {
    blastAge = Number.POSITIVE_INFINITY;
    echoes.length = 0;
    bits.length = 0;
    debris.length = 0;
    rings.length = 0;
    loot.length = 0;
    acc = { glint: 0, inward: 0 };
    popped = false;
    flashed = false;
  }

  return {
    layer,
    screen,
    filter,
    mosaic,
    start(s) {
      reset();
      reduced = reducedNext;
      now = s;
      t = 0;
      frame = deathFrame(0, s.variant, reduced);
      layer.visible = true;
      layer.position.set(0, 0);
      if (s.variant === 'solo' || s.variant === 'fall') hit();
    },
    advance(dt) {
      if (!now) return null;
      const times = deathTimes(now.variant, reduced);
      t += dt;
      const f = deathFrame(t, now.variant, reduced);
      // A group's fall and a bleed-out end in the run: the stage draws the probe (or nothing) again by itself.
      if (f.done && (now.variant === 'fall' || now.variant === 'out')) {
        now = null;
        frame = null;
        reset();
        return null;
      }
      frame = f;
      // The effects' own time runs slow while the frame says so.
      const ds = dt * f.timeScale;
      if (!popped && t >= times.pop) {
        popped = true;
        if (times.burst) pop(true);
        else if (now.variant === 'out') dissolve();
      }
      if (!flashed && t >= times.flash) {
        flashed = true;
        if (!times.burst) pop(false);
      }
      if (f.shown) spawn(f, ds);
      blastAge += ds;
      for (let i = echoes.length - 1; i >= 0; i--) {
        const e = echoes[i]!;
        e.at -= ds;
        if (e.at > 0) continue;
        echoes.splice(i, 1);
        rings.push({ r0: 2, r1: 34 + rnd() * 20, age: 0, life: 0.4, color: rnd() < 0.5 ? WHITE : GOLD, x: e.x, y: e.y });
        sparkle(e.x, e.y, reduced ? 6 : 14, 160, true);
        shake(4);
      }
      stepBits(bits, ds);
      stepBits(debris, ds);
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]!;
        r.age += ds;
        if (r.age >= r.life) rings.splice(i, 1);
      }
      for (const l of loot) {
        const k = Math.exp(-2.2 * ds);
        l.vx *= k;
        l.vy *= k;
        l.x += l.vx * ds;
        l.y += l.vy * ds;
        l.vz -= 260 * ds;
        l.z = Math.max(0, l.z + l.vz * ds);
        if (l.z === 0 && l.vz < 0) l.vz = Math.abs(l.vz) > 40 ? -l.vz * 0.35 : 0;
        l.phase += ds * 8;
      }
      return f;
    },
    hides() {
      // A group's fall keeps the stage's own fallen probe (its revive arcs too) under the white; the rest draw it here.
      if (!now || !frame || now.variant === 'fall') return -1;
      return now.probe;
    },
    at() {
      return now ? { x: now.x, y: now.y } : null;
    },
    draw(size, zoom) {
      screen.clear();
      lines.clear();
      if (!now || !frame) {
        layer.visible = false;
        return;
      }
      const f = frame;
      const s = now;
      layer.visible = true;
      // The probe: its own colours under its white copy (a group's fallen probe in its fallen look), trembling.
      const jx = f.jitter > 0 ? Math.round((rnd() - 0.5) * 2 * f.jitter) : 0;
      const jy = f.jitter > 0 ? Math.round((rnd() - 0.5) * 2 * f.jitter) : 0;
      const shrink = 1 - 0.85 * f.pinch ** 2;
      for (const [sprite, tex] of [
        [body, s.texture],
        [bodyWhite, s.white],
      ] as const) {
        sprite.texture = tex;
        sprite.visible = f.shown && !f.done && (sprite === bodyWhite || s.variant !== 'fall');
        sprite.position.set(Math.round(s.x) + jx, Math.round(s.y) + jy);
        sprite.scale.set(s.flip * shrink, shrink);
      }
      // A probe that was already down keeps its fallen look under the white (solo: its own colours).
      const fallen = s.variant === 'wipe' || s.variant === 'out';
      body.tint = fallen ? DOWN_TINT : WHITE;
      body.alpha = fallen ? DOWN_ALPHA : 1;
      bodyWhite.alpha = f.white;
      // Its light: a wide glow that grows with the charge and a hot core that pinches with it.
      glow.visible = halo.visible = f.shown && f.glow > 0.01;
      glow.position.set(Math.round(s.x), Math.round(s.y));
      halo.position.set(Math.round(s.x), Math.round(s.y));
      glow.scale.set((0.5 + 0.9 * f.glow) * (1 - 0.7 * f.pinch));
      glow.alpha = 0.35 * f.glow;
      halo.scale.set((0.25 + 0.3 * f.glow) * shrink);
      halo.alpha = 0.6 * f.glow;
      // Rings, sparks and glints in light; debris in its colours; the loot on the ground.
      for (const r of rings) {
        if (r.age < 0) continue;
        const k = r.age / r.life;
        const e = 1 - (1 - k) ** 3;
        lines.circle(Math.round(s.x + (r.x ?? 0)), Math.round(s.y + (r.y ?? 0)), r.r0 + (r.r1 - r.r0) * e).stroke({ width: k < 0.5 ? 2 : 1, color: r.color, alpha: 0.9 * (1 - k) });
      }
      // The blast: swells fast and fades (a whole burst's covers the probe's surroundings; a fall's is small).
      const BLAST_S = 0.45;
      blast.visible = blastAge < BLAST_S;
      if (blast.visible) {
        const k = blastAge / BLAST_S;
        blast.position.set(Math.round(s.x), Math.round(s.y));
        blast.scale.set((blastBig ? 0.8 + 2.8 * (1 - (1 - k) ** 3) : 0.4 + 0.8 * k) * (reduced ? 0.7 : 1));
        blast.alpha = (1 - k) ** 1.5;
      }
      bitLayer.position.set(Math.round(s.x), Math.round(s.y));
      debrisLayer.position.set(Math.round(s.x), Math.round(s.y));
      lootLayer.position.set(Math.round(s.x), Math.round(s.y));
      sync(bits, bitSprites, bitLayer, (b) => (b.inward ? Math.min(1, b.age * 6) : 1 - (b.age / b.life) ** 2));
      sync(debris, debrisSprites, debrisLayer, (b) => 1 - (b.age / b.life) ** 3);
      for (let i = 0; i < debris.length; i++) if (debris[i]!.age < 0.12) debrisSprites[i]!.tint = WHITE;
      for (let i = 0; i < loot.length; i++) {
        let sp = lootSprites[i];
        if (!sp) {
          sp = new Sprite();
          sp.anchor.set(0.5);
          lootSprites.push(sp);
          lootLayer.addChild(sp);
        }
        const l = loot[i]!;
        sp.visible = true;
        sp.texture = l.frames[Math.floor(l.phase) % l.frames.length]!;
        sp.position.set(Math.round(l.x), Math.round(l.y - l.z));
      }
      for (let i = loot.length; i < lootSprites.length; i++) lootSprites[i]!.visible = false;
      // The world drained and darkened.
      filter.matrix = deathMatrix(f.grey, f.light) as ColorMatrixFilter['matrix'];
      if (mosaic) mosaic.block = 1 + Math.round(31 * f.mosaic);
      // On screen: the pixel vignette from the edges in (in texels of the camera's zoom), the flash and the black.
      if (f.vignette > 0.01) {
        const px = Math.max(1, Math.round(zoom));
        const band = Math.max(2, Math.round((size.h * 0.03) / px) * px);
        const n = VIGNETTE_BANDS;
        for (let i = 0; i < n; i++) {
          // From the edge in, in steps of art pixels; it closes in as the death darkens.
          const o = Math.round(i * band * (0.4 + 0.6 * f.vignette));
          const a = Math.min(1, f.vignette * 1.15) * (1 - i / n) ** 1.3;
          if (o * 2 + band * 2 > Math.min(size.w, size.h)) break;
          screen.rect(o, o, size.w - 2 * o, band).fill({ color: BLACK, alpha: a });
          screen.rect(o, size.h - o - band, size.w - 2 * o, band).fill({ color: BLACK, alpha: a });
          screen.rect(o, o + band, band, size.h - 2 * (o + band)).fill({ color: BLACK, alpha: a });
          screen.rect(size.w - o - band, o + band, band, size.h - 2 * (o + band)).fill({ color: BLACK, alpha: a });
        }
      }
      if (f.flash > 0.005) screen.rect(0, 0, size.w, size.h).fill({ color: WHITE, alpha: f.flash });
      if (f.fade > 0.005) screen.rect(0, 0, size.w, size.h).fill({ color: BLACK, alpha: f.fade });
    },
    skip() {
      if (!now || !frame || !frame.skippable || frame.done) return null;
      const times = deathTimes(now.variant, reduced);
      if (t < times.skipTo) {
        // What the skipped part would have thrown is dropped; the burst has already happened.
        t = times.skipTo;
        frame = deathFrame(t, now.variant, reduced);
      }
      return Math.max(0, times.end - t);
    },
    left() {
      if (!now) return 0;
      return Math.max(0, deathTimes(now.variant, reduced).end - t);
    },
    playing: () => now?.variant ?? null,
    stop() {
      now = null;
      frame = null;
      reset();
    },
    setReduced(on) {
      reducedNext = on;
      if (!now) reduced = on;
    },
    destroy() {
      glowBig.destroy(true);
      layer.destroy({ children: true });
      screen.destroy();
      filter.destroy();
      mosaic?.destroy();
    },
  };
}
