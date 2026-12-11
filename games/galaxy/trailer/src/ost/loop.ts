// The OST loop's clock (the «Club espacial» loop, 1080 x 1080, 30 s at 60 fps). Everything in src/ost is drawn from the
// frame number alone, and every motion repeats over the loop, so frame 1800 is frame 0 again.
//
// Rules for every file in src/ost:
//  - Periods go through `period(p)`: it throws unless p divides LOOP (1800). Beat 30, eighth 15, bar 120, 3 bars 360,
//    5 bars 600, 900, 1800 are fine; 2 bars (240), 4 bars (480) and a sixteenth (7.5) are not (15 bars is odd).
//    Something that only lives inside one section counts from its start instead: age(f, start) / length.
//  - Anything that travels does whole laps per loop (x0 + k * W * f / LOOP, k an integer), or goes through `phase`.
//  - Something with a lifetime uses `age(f, start)`, so it can cross the seam.
//  - No Math.random, no Date, no trig on the raw frame: use `wave`, `hop`, `kick`, `phase` and `rand`.

export const FPS = 60;
/** 120 BPM: a beat is half a second. */
export const BEAT = 30;
export const EIGHTH = 15;
export const BAR = 120;
export const BARS = 15;
export const LOOP = 1800;
/** The virtual canvas: 216 x 216 pixels, shown at x5 (a probe is 24 px, a ninth of the frame). */
export const VW = 216;
export const VH = 216;
export const PX = 5;

export const mod = (a: number, n: number) => ((a % n) + n) % n;
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};

/** A period in frames, checked: it must divide the loop. */
export function period(p: number): number {
  if (!Number.isInteger(p) || p <= 0 || LOOP % p !== 0) throw new Error(`period ${p} does not divide ${LOOP}`);
  return p;
}

/** The frame inside the loop (0..1799). */
export const wrap = (f: number) => mod(f, LOOP);
/** Where f sits in a period p, from 0 up to (not including) 1; `off` shifts it by frames. */
export const phase = (f: number, p: number, off = 0) => mod(f - off, period(p)) / p;
/** Frames since `start`, counted forward around the loop (0..1799). */
export const age = (f: number, start: number) => mod(f - start, LOOP);

/** Beat 0..59, bar 0..14, beat in its bar 0..3, eighth 0..119. */
export const beat = (f: number) => Math.floor(wrap(f) / BEAT);
export const bar = (f: number) => Math.floor(wrap(f) / BAR);
export const beatInBar = (f: number) => beat(f) % 4;
export const eighth = (f: number) => Math.floor(wrap(f) / EIGHTH);
/** 0..1 inside the current beat or bar. */
export const inBeat = (f: number) => phase(f, BEAT);
export const inBar = (f: number) => phase(f, BAR);

/** A sine over a period: -1..1. */
export const wave = (f: number, p: number, off = 0) => Math.sin(2 * Math.PI * phase(f, p, off));
/** A hop over a period: 0 at its ends, 1 in the middle. */
export const hop = (f: number, p: number, off = 0) => Math.sin(Math.PI * phase(f, p, off));
/** A hit that decays: 1 on each start of the period, then exp(-frames / decay). */
export const kick = (f: number, p = BEAT, decay = 6, off = 0) => Math.exp(-mod(f - off, period(p)) / decay);

/** Cyclic keyframes over the loop: [[frame, value], ...] in any order; linear between keys, wrapping 1799 to 0. */
export function tween(f: number, keys: readonly (readonly [number, number])[], ease: (t: number) => number = (t) => t): number {
  if (keys.length === 0) return 0;
  const k = [...keys].map(([at, v]) => [wrap(at), v] as const).sort((a, b) => a[0] - b[0]);
  const x = wrap(f);
  let i = k.length - 1;
  for (let j = 0; j < k.length; j++) if (k[j]![0] <= x) i = j;
  const a = k[i]!;
  const b = k[(i + 1) % k.length]!;
  const span = mod(b[0] - a[0], LOOP) || LOOP;
  const t = mod(x - a[0], LOOP) / span;
  return lerp(a[1], b[1], ease(t));
}

/** A stateless random number in [0, 1) for an integer `i` and a `salt`. */
export function rand(i: number, salt = 0): number {
  let h = Math.imul((i | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((salt | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------------------------------------------
// The 30 s arc: groove (bars 0-3), build (4-7), drop (8-11), breakdown (12-14), back into the groove at frame 0.

export type Section = 'groove' | 'build' | 'drop' | 'breakdown';
export type FloorPattern = 'checker' | 'wave' | 'rings' | 'breath';
export type MoveSet = 'groove' | 'conga' | 'crouch' | 'jump' | 'slow';

export const SECTION_OF_BAR: readonly Section[] = ['groove', 'groove', 'groove', 'groove', 'build', 'build', 'build', 'build', 'drop', 'drop', 'drop', 'drop', 'breakdown', 'breakdown', 'breakdown'];
/** First bar of each section. */
export const SECTION_START: Record<Section, number> = { groove: 0, build: 4, drop: 8, breakdown: 12 };
export const SECTION_BARS: Record<Section, number> = { groove: 4, build: 4, drop: 4, breakdown: 3 };

/** The game's colours (apps/web/src/styles/app.css), plus a few cool steels for the room. */
export const P = {
  void: '#070a1c',
  night: '#0b0d26',
  lip: '#0b0c24',
  outline: '#15163f',
  panel: '#181a3d',
  panel2: '#20234f',
  steel: '#2b2f66',
  steel2: '#454b8f',
  steel3: '#6d74b8',
  steel4: '#a3a9e0',
  ink: '#f3f5ff',
  solar: '#ffc94a',
  solar2: '#ff9a3c',
  solar3: '#c25f1c',
  nova: '#ff6b7a',
  nova2: '#e8435a',
  nova3: '#9c2238',
  terminal: '#45e3a6',
  terminal2: '#17b07e',
  terminal3: '#0b7352',
  uv: '#7259ee',
  uv2: '#5a43d6',
  uv3: '#3a2a9a',
  uvSoft: '#9b86ff',
  sky: '#4767f2',
  ice: '#bfe3ff',
  static: '#ff4d6d',
  pink: '#ff4fd8',
  cyan: '#6fe3ff',
  lilac: '#b39dff',
} as const;
export type Tone = keyof typeof P;

interface BarSpec {
  energy: number;
  /** The bar's light pair: spotlights, lasers, the EQ's accent. */
  pair: readonly [Tone, Tone];
  floor: FloorPattern;
  moves: MoveSet;
}

/** One row per bar (0..14). */
export const BARS_SPEC: readonly BarSpec[] = [
  { energy: 0.62, pair: ['solar', 'uv'], floor: 'checker', moves: 'groove' },
  { energy: 0.62, pair: ['nova', 'terminal'], floor: 'checker', moves: 'groove' },
  { energy: 0.66, pair: ['solar', 'uv'], floor: 'checker', moves: 'groove' },
  { energy: 0.7, pair: ['nova', 'terminal'], floor: 'wave', moves: 'groove' },
  { energy: 0.66, pair: ['uvSoft', 'nova'], floor: 'wave', moves: 'conga' },
  { energy: 0.7, pair: ['solar', 'nova'], floor: 'wave', moves: 'conga' },
  { energy: 0.78, pair: ['terminal', 'uvSoft'], floor: 'wave', moves: 'conga' },
  { energy: 0.86, pair: ['nova', 'solar'], floor: 'wave', moves: 'crouch' },
  { energy: 1, pair: ['solar', 'nova'], floor: 'rings', moves: 'jump' },
  { energy: 1, pair: ['terminal', 'uv'], floor: 'rings', moves: 'jump' },
  { energy: 1, pair: ['ice', 'nova'], floor: 'rings', moves: 'jump' },
  { energy: 1, pair: ['solar', 'terminal'], floor: 'rings', moves: 'jump' },
  { energy: 0.36, pair: ['uv', 'uvSoft'], floor: 'breath', moves: 'slow' },
  { energy: 0.36, pair: ['uv', 'lilac'], floor: 'breath', moves: 'slow' },
  { energy: 0.48, pair: ['uvSoft', 'ice'], floor: 'breath', moves: 'slow' },
];

export interface Env {
  /** The frame inside the loop. */
  f: number;
  bar: number;
  beat: number;
  beatInBar: number;
  section: Section;
  /** 0..1 through the current section. */
  sectionT: number;
  /** 0..1, crossfaded over the last beat of each bar into the next (bar 14 into bar 0). */
  energy: number;
  /** The light pair, crossfaded like the energy. */
  pair: readonly [string, string];
  floor: FloorPattern;
  moves: MoveSet;
  /** 0..1 across the riser bars (7 and 14), 0 elsewhere. */
  riser: number;
  /** The drop's hit at frame 960 (bar 8): 1 then decaying, 0 elsewhere. */
  dropHit: number;
}

/** Hex colours mixed in RGB. */
export function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const c = (s: number) => Math.round(lerp((pa >> s) & 255, (pb >> s) & 255, clamp(t)));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

/** Everything a layer needs to know about this moment of the arc. */
export function env(frame: number): Env {
  const f = wrap(frame);
  const b = bar(f);
  const next = (b + 1) % BARS;
  const s = SECTION_OF_BAR[b]!;
  const cur = BARS_SPEC[b]!;
  const nxt = BARS_SPEC[next]!;
  // The crossfade into the next bar runs over this bar's last beat.
  const x = smooth((f - (b * BAR + BAR - BEAT)) / BEAT);
  const riser = b === 7 || b === 14 ? inBar(f) : 0;
  const dropAge = age(f, SECTION_START.drop * BAR);
  return {
    f,
    bar: b,
    beat: beat(f),
    beatInBar: beatInBar(f),
    section: s,
    sectionT: (b - SECTION_START[s] + inBar(f)) / SECTION_BARS[s],
    energy: lerp(cur.energy, nxt.energy, x),
    pair: [mix(P[cur.pair[0]], P[nxt.pair[0]], x), mix(P[cur.pair[1]], P[nxt.pair[1]], x)],
    floor: cur.floor,
    moves: cur.moves,
    riser,
    dropHit: dropAge < BAR ? Math.exp(-dropAge / 10) : 0,
  };
}
