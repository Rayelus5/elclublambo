// The Season 3 trailer's edit, frame by frame on the music's grid (src/s3/beats.ts: a beat is 30 frames, a bar 120).
// SHOTS is every cut of footage, WORDS every caption, SKIN_BARS the skin showcases, and FROST when the frost closes
// over the frame and shatters. Everything said comes from COPY and SKINS (src/s3/plan.ts).
//
// Where a shot starts in its clip: a clip frame, or a key moment from the marks (src/s3/marks-*.json) by any of its
// likely names, with a default for when the marks don't have it. To move a shot's start point, change its default
// (`d`) or the moment names; `off` says how many frames into the shot that moment plays (so it lands on a beat).

import { BAR, BEAT } from './beats';
import { clipFrames, moment } from './marks';
import { COPY, type FootageId, SKINS } from './plan';

/** The frame where bar `b` starts, plus `beats` beats. */
export const at = (b: number, beats = 0) => Math.round(b * BAR + beats * BEAT);

/** Where a shot starts in its clip: a clip frame, or a moment (by the vertical or not) that plays `off` frames in. */
export type In = number | { at: (vertical: boolean) => number; off?: number };

const mo =
  (id: FootageId, names: readonly string[], d: number, off = 0): In => ({ at: (v) => moment(id, names, d, v), off });

export interface Shot {
  /** Frames [from, to). */
  from: number;
  to: number;
  clip: FootageId;
  in: In;
  /** A whole-number scale about the frame's centre (arena clips only: the camera follows the probe). */
  zoom?: 1 | 2;
  /** A short punch-in on the cut (8 frames). */
  punch?: boolean;
  /** A cold flash on the cut. */
  flash?: number;
  /**
   * 16:9, over a menu: frozen bars of ice from the frame's top down to `top` px and from `bottom` px to its foot, set
   * where they cover the menu's own header cleanly (measured on the captures); the words sit on one of them.
   */
  bars?: MenuBars;
  /** 9:16: the same, inside the menu square (in the clip's pixels), where a heading would be cut mid-word. */
  squareBars?: MenuBars;
}

/** Frozen bars over a menu, in the clip's pixels: covered down to `top`, and from `bottom`; `flat`: no icicles under the top bar. */
export interface MenuBars {
  top?: number;
  bottom?: number;
  flat?: boolean;
}

// The key moments the edit hangs on (src/s3/marks-arena.json, 2026-12-11 captures), with those frames as defaults.
// s3-frost: Chispa escarcha in a figure eight; the ice builds from none (frame 0) to a carpet, and the probe rides a
// long stretch of it at 542–674. Dashes at 150 (over a trail, onto ice), 350 and 674; skids at 162, 187, 261.
const FROST = {
  /** The long ride on the carpet of ice. */
  ride: (off = 0) => mo('s3-frost', ['ride'], 542, off),
  skid: (off = 0) => mo('s3-frost', ['skid'], 187, off),
  skid2: (off = 0) => mo('s3-frost', ['skid2'], 261, off),
  dash: (off = 0) => mo('s3-frost', ['dash'], 150, off),
  dash2: (off = 0) => mo('s3-frost', ['dash2'], 350, off),
  dash3: (off = 0) => mo('s3-frost', ['dash3'], 674, off),
};
/** Rimed enemies leading their chains of ice plates past the probe (s3-frost 470–530, checked by eye at 2×). */
const LAYING = 470;
// The co-op takes' busiest windows with all four probes in frame (150–270 in both).
const COOP_A = (d: number) => mo('s3-coop-a', ['windows'], d, 150 - d);
const COOP_B = (d: number) => mo('s3-coop-b', ['windows'], d, 150 - d);
const skinClip = (probe: string) => `s3-skin-${probe}` as FootageId;
/** A skin's best 60 frames: the probe centred with its flame, the fewest enemies over it. */
const SKIN = (probe: string, off = 0) => mo(skinClip(probe), ['best'], 90, off);
/** A second stretch of each skin's run where the probe is clear, well away from `best` (checked by eye at 2×). */
const SKIN_ALT: Record<string, number> = { lumen: 64, bastion: 198, spark: 210, sentinel: 104, anchor: 62, prism: 90, comet: 102, echo: 206 };

// s3-boss: La Madre Glaciar (frost-rings) in its last phase, the lote 1.1 attacks back to back: the four beams warn
// from 27 and burn 81–165, the replicas fire at 197, the gravity well pulls at 313 and throws its ring at 385, the rain
// falls 417–537, the kill at 542 starts the 7 s fall (its light rays 782–962), the Núcleo bursts at 962; 1040 frames.
const BOSS = {
  /** The beams ignite one beat into the shot. */
  beams: mo('s3-boss', ['crossBurn'], 81, 30),
  replicas: mo('s3-boss', ['shadows'], 197, 8),
  turning: mo('s3-boss', ['crossBurn'], 81, -50),
  pull: mo('s3-boss', ['gravityPull'], 313, 4),
  ring: mo('s3-boss', ['gravityRing'], 385, 6),
  rain: mo('s3-boss', ['rain'], 417, -24),
  /** The killing blow lands on the cut, with its hit (sfx.json, 2640). */
  kill: mo('s3-boss', ['kill'], 542, 0),
  rays: mo('s3-boss', ['fallRays'], 782, -20),
  /** The burst lands on the downbeat. */
  land: mo('s3-boss', ['burst'], 962, 0),
  after: mo('s3-boss', ['burst'], 962, -18),
};

// ——— The cold open: glimpses of the iced arena through the frost, on beats, quickening on the build (bar 3) ———

/**
 * [frame, length, clip frame]: each glimpse cuts in on a beat and drops back to the dark; the first on frame 0 (the
 * hook, under «Temporada 3»), then every two beats, quickening on the build (bar 3).
 */
export const GLIMPSES: [number, number, number][] = [
  [0, 20, 540],
  [at(0, 2), 10, 300],
  [at(1, 0), 10, 420],
  [at(1, 2), 10, 200],
  [at(2, 0), 10, 470],
  [at(2, 2), 10, 500],
  [at(2, 3), 12, 560],
  [at(3, 0), 16, 600],
  [at(3, 1), 18, 630],
  [at(3, 2), 22, 520],
  [at(3, 3), 30, 680],
];

export const SHOTS: Shot[] = [
  // (The first opens the video under «Temporada 3»: a softer flash, so the words read from its first frame.)
  ...GLIMPSES.map(([from, len, start]): Shot => ({ from, to: from + len, clip: 's3-frost', in: start, flash: from === 0 ? 0.2 : 0.5 })),

  // The drop: «El Gran Frío» over the arena as the first plates of ice spread (the later stretches come next).
  { from: at(4), to: at(5), clip: 's3-frost', in: 60 },

  // Escarcha, shown: rimed enemies laying their plates of ice, then the probe riding the carpet; under «Algunos
  // enemigos dejan hielo / que te frena», the probe skidding on it with shards (a dash ignores ice, so the dashes
  // wait for bar 7's beat cuts with the co-op).
  { from: at(5), to: at(5.5), clip: 's3-frost', in: LAYING, zoom: 2, punch: true },
  { from: at(5.5), to: at(6), clip: 's3-frost', in: FROST.ride(0), punch: true },
  { from: at(6, 0), to: at(6, 1), clip: 's3-frost', in: FROST.skid(2), zoom: 2, punch: true },
  { from: at(6, 1), to: at(6, 2), clip: 's3-frost', in: FROST.skid2(3), zoom: 2, punch: true },
  { from: at(6.5), to: at(7), clip: 's3-frost', in: FROST.ride(-68), zoom: 2, punch: true },
  { from: at(7, 0), to: at(7, 1), clip: 's3-coop-a', in: COOP_A(150), punch: true, flash: 0.35 },
  { from: at(7, 1), to: at(7, 2), clip: 's3-frost', in: FROST.dash2(4), zoom: 2, punch: true },
  { from: at(7, 2), to: at(7, 3), clip: 's3-coop-b', in: COOP_B(150), punch: true, flash: 0.35 },
  { from: at(7, 3), to: at(8), clip: 's3-frost', in: FROST.dash3(4), zoom: 2, punch: true },

  // The skins, one a bar: half a bar of showcase (SKIN_BARS), then its run close up, cut on the beat between two
  // stretches with the probe clear.
  ...SKINS.flatMap(({ probe }, i): Shot[] => [
    { from: at(8 + i, 2), to: at(8 + i, 3), clip: skinClip(probe), in: SKIN(probe), zoom: 2, punch: true },
    { from: at(8 + i, 3), to: at(9 + i), clip: skinClip(probe), in: SKIN_ALT[probe] ?? 150, zoom: 2, punch: true },
  ]),

  // The season shop (the purchase lands on the half-bar), the route (the title «Caminante del hielo» crossing, then
  // the legendary galaxy at its end: the last 60 frames of the clip), the two events: each scanner with its banner
  // (its first second: further down, the 2026-12-11 captures show a «NaN» price), then its featured galaxy face up;
  // on the hush, the scan's gold surge and the card (its name typed) as the frost closes. In 16:9 frozen bars cover
  // each menu's header (the shop's own «Tienda de temporada», the route's «Ruta de temporada»).
  // (The shop's bar has a flat edge: the «Skin nueva» toast lands right under its header.)
  { from: at(16), to: at(17), clip: 's3-shop', in: mo('s3-shop', ['buy', 'bought', 'purchase'], 170, 60), punch: true, flash: 0.35, bars: { top: 144, bottom: 696, flat: true }, squareBars: { top: 144, flat: true } },
  { from: at(17), to: at(17.5), clip: 's3-route', in: mo('s3-route', ['titleCaminante', 'title'], 150), punch: true, bars: { top: 384, bottom: 880 } },
  { from: at(17.5), to: at(18), clip: 's3-route', in: { at: (v) => Math.min(moment('s3-route', ['legendary'], 426, v), clipFrames('s3-route') - 60) }, bars: { top: 384, bottom: 880 } },
  { from: at(18), to: at(18.5), clip: 's3-event-fuegos', in: mo('s3-event-fuegos', ['start'], 0), flash: 0.25, bars: { top: 212 } },
  { from: at(18.5), to: at(19), clip: 's3-event-fuegos', in: mo('s3-event-fuegos', ['galaxy', 'face'], 668), flash: 0.5, bars: { top: 212 } },
  { from: at(19), to: at(19.5), clip: 's3-event-corazones', in: mo('s3-event-corazones', ['start'], 0), punch: true, bars: { top: 212 } },
  { from: at(19, 2), to: at(19, 3), clip: 's3-event-corazones', in: mo('s3-event-corazones', ['surge'], 440), punch: true, bars: { top: 212 } },
  { from: at(19, 3), to: at(20), clip: 's3-event-corazones', in: mo('s3-event-corazones', ['galaxy', 'face'], 668, -20), punch: true, flash: 0.3, bars: { top: 212 } },

  // The Núcleo: its new attacks on beats, the killing blow, the 7 s fall, the burst landing on bar 23.
  { from: at(20), to: at(20.5), clip: 's3-boss', in: BOSS.beams },
  { from: at(20.5), to: at(21), clip: 's3-boss', in: BOSS.replicas, punch: true },
  { from: at(21, 0), to: at(21, 1), clip: 's3-boss', in: BOSS.turning, punch: true },
  { from: at(21, 1), to: at(21, 2), clip: 's3-boss', in: BOSS.pull, punch: true },
  { from: at(21, 2), to: at(21, 3), clip: 's3-boss', in: BOSS.ring, punch: true },
  { from: at(21, 3), to: at(22), clip: 's3-boss', in: BOSS.rain, punch: true },
  { from: at(22), to: at(22.5), clip: 's3-boss', in: BOSS.kill, flash: 0.6 },
  { from: at(22.5), to: at(23), clip: 's3-boss', in: BOSS.rays },
  { from: at(23), to: at(23.5), clip: 's3-boss', in: BOSS.land, flash: 0.9 },
  { from: at(23.5), to: at(24), clip: 's3-boss', in: BOSS.after, zoom: 2, punch: true },

  // The montage: a cut on every beat, all busy, ending on the loudest (the four beams burning) into the shatter.
  { from: at(24, 0), to: at(24, 1), clip: 's3-coop-a', in: COOP_A(210), punch: true, flash: 0.4 },
  { from: at(24, 1), to: at(24, 2), clip: 's3-frost', in: FROST.dash(4), zoom: 2, punch: true },
  { from: at(24, 2), to: at(24, 3), clip: 's3-coop-b', in: COOP_B(180), punch: true },
  { from: at(24, 3), to: at(25, 0), clip: 's3-boss', in: mo('s3-boss', ['rain'], 417, -63), punch: true },
  { from: at(25, 0), to: at(25, 1), clip: 's3-coop-a', in: COOP_A(120), zoom: 2, punch: true },
  // The fall's light rays (native in both shapes; the scanner's warp is a letterboxed strip in 9:16).
  { from: at(25, 1), to: at(25, 2), clip: 's3-boss', in: mo('s3-boss', ['fallRays'], 782, -90), punch: true },
  { from: at(25, 2), to: at(25, 3), clip: 's3-coop-b', in: COOP_B(0), zoom: 2, punch: true },
  { from: at(25, 3), to: at(26), clip: 's3-boss', in: mo('s3-boss', ['crossBurn'], 81, -39), punch: true },
];

// ——— Words ———

export interface Words {
  from: number;
  to: number;
  lines: readonly string[];
  /** Which line is the big one (the other is the small one); 'both' sets both big. */
  big: 0 | 1 | 'both';
  /** Over a menu (16:9), the frozen bar (the shot's `bars`) the words sit on. */
  band?: 'top' | 'bottom';
  /** Frames after `from` when the second line slams (default one beat). */
  second?: number;
}

export const WORDS: Words[] = [
  { from: at(5), to: at(6), lines: COPY.anomaly, big: 1 },
  { from: at(6), to: at(7), lines: COPY.anomalyHow, big: 'both' },
  { from: at(16), to: at(17), lines: COPY.shop, big: 0, band: 'bottom' },
  { from: at(17), to: at(18), lines: COPY.route, big: 0, band: 'top' },
  { from: at(18), to: at(19), lines: COPY.fuegos, big: 0, band: 'top' },
  { from: at(19), to: at(20), lines: COPY.corazones, big: 0, band: 'top' },
  { from: at(20), to: at(21), lines: COPY.nucleos, big: 0 },
];

// ——— The skins: half a bar of showcase each (bars 8–15) ———

export const SKIN_BARS = SKINS.map((s, i) => ({ ...s, from: at(8 + i), to: at(8 + i, 2), label: i === 0 ? COPY.skins : i === SKINS.length - 1 ? COPY.skinsWhere : null }));

// ——— Frost: it closes over the frame and shatters on the big downbeats ———

/** The shatters: the frozen frame breaks on these downbeats (the drop, the Núcleo, the end card). */
export const SHATTERS = [at(4), at(20), at(26)];
/** How long each shatter's shards fly: the Núcleo's is short, so it shows under «Núcleos» at once. */
export const SHATTER_FLY = [48, 20, 48];

/**
 * How far the frost has crept in at frame `f` (0: none, 1: the whole frame), as keys [frame, amount] it moves between;
 * it creeps in spurts on the beats (frost.tsx). Between the closes, a thin rim keeps the frame cold.
 */
export const FROST_KEYS: [number, number][] = [
  [0, 0],
  [at(1), 0.12],
  [at(2), 0.22],
  [at(3), 0.34],
  [at(3, 2), 0.55],
  [at(4) - 1, 1.08],
  // It breaks on the drop; a thin rim grows back.
  [at(4), 0],
  [at(4, 1), 0],
  [at(5), 0.1],
  [at(19), 0.1],
  // The hush closes it again for the Núcleo: it slams shut on the second half of its last beat.
  [at(19, 3), 0.14],
  [at(19, 3) + 14, 0.2],
  [at(19, 3) + 22, 0.55],
  [at(20) - 1, 1.08],
  // It breaks on the climax and stays away through the fight and the montage (the frost is an event again)...
  [at(20), 0],
  [at(25, 2), 0],
  // ...then closes for the end card, the same way.
  [at(25, 3), 0.12],
  [at(25, 3) + 14, 0.18],
  [at(25, 3) + 22, 0.55],
  [at(26) - 1, 1.08],
  [at(26), 0],
  [at(26, 1), 0],
  [at(27), 0.1],
  [at(28), 0.12],
  // The last bar: it creeps back in as the music fades, short of the words.
  [at(29) - 1, 0.35],
];

/**
 * On the end card the frost stops short of the URL: with a 2-cell margin the field reaches its pill at 0.25 in 16:9
 * and at 0.163 in 9:16 (the narrower frame freezes in further from its sides), so the creep is capped per format.
 */
export const END_FROST_CAP = { from: at(26), h: 0.24, v: 0.15 };

/** Where the rim is thinner (× this): the menus show more of the frame. [from, to, scale]. */
export const RIM_SCALE: [number, number, number][] = [[at(16), at(19, 3), 0.4]];
