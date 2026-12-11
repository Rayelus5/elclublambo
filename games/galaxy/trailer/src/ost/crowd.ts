// The crowd: the eight probes and ten enemies dancing together, and two Núcleos cheering from the back corners.
//
// Every dancer has a home on the floor (the cover pose at frame 0) and one motion per moment of the arc, all pure
// functions of the frame:
//   groove (bars 0-3)  bounce on the beat (the back row on the off-beat), step-touch sway, turns, a fill at bar 3
//   conga  (bars 4-6)  everyone joins a line on the CONGA ellipse, one lap per 2 bars, hop-hop-hop-kick
//   crouch (bar 7)     back home in 2 beats, then down with the riser and a tremble: the anticipation of the drop
//   jump   (bars 8-11) the big jump on the drop, then pogo (unison, two alternating groups, unison); a soloist per bar
//                      (9, 10, 11) leaps to SOLO_SPOT, barrel-rolls and spins, then leaps home
//   slow   (bars 12-14) probe + enemy couples face each other and rock in half time; bar 14 eases back into the groove,
//                      so frame 1799 flows into frame 0
// Sections hand over by blending positions (smooth over whole beats), and every hop lands on a beat or an eighth.

import { type Art, type SpriteId, SPRITES } from './art';
import { CONGA, type Footprint, GUESTS, SOLO_SPOT } from './layout';
import { age, BAR, BEAT, clamp, EIGHTH, type Env, hop, lerp, LOOP, mod, P, phase, rand, smooth, wave } from './loop';
import { blitFeet, type Draw, ellipse } from './px';

type Kind = 'probe' | 'enemy' | 'tiny';
type Style = 'bounce' | 'flipper' | 'stomp' | 'double';

interface Spec {
  id: SpriteId;
  kind: Kind;
  style: Style;
  /** Home: the feet on the floor in the cover pose. */
  x: number;
  y: number;
  /** The dancer's own colour (it lights the tile under it). */
  color: string;
  /** Empty rows under the art, the content's centre minus the box's (x), and the content's width. */
  pad: number;
  off: number;
  cw: number;
}

// Back to front, left to right. The back row (feet < 145) bounces on the off-beat; big ones stand further back.
const CAST: readonly Spec[] = [
  { id: 'enemy-medusa-de-bruma', kind: 'enemy', style: 'bounce', x: 64, y: 140, color: P.lilac, pad: 0, off: 0, cw: 12 },
  { id: 'probe-sentinel', kind: 'probe', style: 'flipper', x: 87, y: 141, color: P.terminal, pad: 2, off: -1, cw: 18 },
  { id: 'enemy-eco-errante', kind: 'enemy', style: 'stomp', x: 110, y: 138, color: P.uv, pad: 1, off: 0, cw: 12 },
  { id: 'probe-prism', kind: 'probe', style: 'bounce', x: 134, y: 142, color: P.ice, pad: 2, off: -1, cw: 22 },
  { id: 'enemy-golem-de-escoria', kind: 'enemy', style: 'stomp', x: 157, y: 139, color: P.solar3, pad: 1, off: 0, cw: 14 },

  { id: 'probe-bastion', kind: 'probe', style: 'bounce', x: 48, y: 162, color: P.solar, pad: 2, off: -0.5, cw: 21 },
  { id: 'enemy-colonia', kind: 'enemy', style: 'flipper', x: 73, y: 159, color: P.nova, pad: 1, off: 0, cw: 14 },
  { id: 'probe-spark', kind: 'probe', style: 'flipper', x: 99, y: 163, color: P.uvSoft, pad: 3, off: 0, cw: 18 },
  { id: 'enemy-anguila-voltaica', kind: 'enemy', style: 'bounce', x: 123, y: 160, color: P.solar, pad: 1, off: 0, cw: 16 },
  { id: 'probe-anchor', kind: 'probe', style: 'bounce', x: 148, y: 163, color: P.lilac, pad: 2, off: -1, cw: 22 },
  { id: 'enemy-coral-artillero', kind: 'enemy', style: 'flipper', x: 171, y: 159, color: P.solar2, pad: 0, off: 0, cw: 12 },

  { id: 'enemy-manta-de-vacio', kind: 'enemy', style: 'flipper', x: 32, y: 186, color: P.sky, pad: 0, off: -0.5, cw: 13 },
  { id: 'enemy-ascua', kind: 'tiny', style: 'double', x: 82, y: 187, color: P.solar2, pad: 0, off: 0, cw: 8 },
  { id: 'enemy-glitch', kind: 'tiny', style: 'double', x: 134, y: 187, color: P.pink, pad: 0, off: 0, cw: 8 },
  { id: 'enemy-narval-de-escarcha', kind: 'enemy', style: 'bounce', x: 186, y: 186, color: P.ice, pad: 1, off: 0, cw: 16 },

  { id: 'probe-comet', kind: 'probe', style: 'bounce', x: 60, y: 207, color: P.cyan, pad: 6, off: -0.5, cw: 21 },
  { id: 'probe-lumen', kind: 'probe', style: 'bounce', x: 108, y: 197, color: P.ink, pad: 2, off: -0.5, cw: 19 },
  { id: 'probe-echo', kind: 'probe', style: 'flipper', x: 157, y: 207, color: P.solar2, pad: 2, off: -1, cw: 20 },
];

/** The slow dance's couples (a probe with an enemy); eco-errante and glitch dance alone. */
const COUPLES: readonly (readonly [SpriteId, SpriteId])[] = [
  ['probe-sentinel', 'enemy-medusa-de-bruma'],
  ['probe-prism', 'enemy-golem-de-escoria'],
  ['probe-bastion', 'enemy-colonia'],
  ['probe-spark', 'enemy-anguila-voltaica'],
  ['probe-anchor', 'enemy-coral-artillero'],
  ['probe-comet', 'enemy-manta-de-vacio'],
  ['probe-echo', 'enemy-narval-de-escarcha'],
  ['probe-lumen', 'enemy-ascua'],
];

/** The drop's soloists, one per bar 9, 10, 11 (SOLO_BARS). The last one, lumen, lives next to the spot. */
const SOLOISTS: readonly SpriteId[] = ['probe-sentinel', 'probe-echo', 'probe-lumen'];
/** Room made around the spot in the solo bars: lumen steps to the front-left until its own solo, the tiny ones widen. */
const ROOM: Partial<Record<SpriteId, readonly [number, number]>> = {
  'probe-lumen': [-26, 11],
  'probe-comet': [-6, 0],
  'enemy-ascua': [-6, 0],
  'enemy-glitch': [6, 0],
};

const GUEST_SPECS = [
  { id: 'boss-la-reina-falsa' as SpriteId, color: P.solar, pad: 1, off: -0.5, cw: 37 },
  { id: 'boss-la-anemona-rey' as SpriteId, color: P.pink, pad: 1, off: -0.5, cw: 39 },
];

// The arc's landmarks (frames).
const CONGA_IN = 4 * BAR;
const CROUCH = 7 * BAR;
const DROP = 8 * BAR;
const SLOW = 12 * BAR;
const HOME_AGAIN = 14 * BAR;
const LAP = 2 * BAR;

interface Dancer extends Spec {
  i: number;
  /** Lift when resting: probes hover. */
  hover: number;
  /** Bounces on the off-beat in the groove. */
  back: boolean;
  /** Facing at home: towards the middle of the room. */
  face: boolean;
  amp: number;
  sway: number;
  swayDir: number;
  group: number;
  ripple: number;
  partner: number;
  slot: number;
  frames: number;
}

const N = CAST.length;

// The conga ellipse resampled by arc length, so the line keeps an even spacing round the bends.
const ARC_K = 720;
const ARC: readonly { x: number; y: number }[] = (() => {
  const M = 4096;
  const pts: [number, number][] = [];
  const cum: number[] = [0];
  for (let j = 0; j <= M; j++) {
    const th = (2 * Math.PI * j) / M;
    pts.push([CONGA.cx + CONGA.rx * Math.cos(th), CONGA.cy + CONGA.ry * Math.sin(th)]);
    if (j > 0) cum.push(cum[j - 1]! + Math.hypot(pts[j]![0] - pts[j - 1]![0], pts[j]![1] - pts[j - 1]![1]));
  }
  const len = cum[M]!;
  const out: { x: number; y: number }[] = [];
  let j = 0;
  for (let k = 0; k < ARC_K; k++) {
    const target = (len * k) / ARC_K;
    while (cum[j + 1]! < target) j++;
    const t = (target - cum[j]!) / (cum[j + 1]! - cum[j]!);
    out.push({ x: lerp(pts[j]![0], pts[j + 1]![0], t), y: lerp(pts[j]![1], pts[j + 1]![1], t) });
  }
  return out;
})();

/** A point on the conga ellipse, `s` in laps (it wraps). */
function arcAt(s: number) {
  const u = mod(s, 1) * ARC_K;
  const j = Math.floor(u);
  const a = ARC[j]!;
  const b = ARC[(j + 1) % ARC_K]!;
  return { x: lerp(a.x, b.x, u - j), y: lerp(a.y, b.y, u - j) };
}

/**
 * Laps the line has run: one per 2 bars from bar 4; from bar 6's last beat it speeds up and whips round to exactly
 * 2 laps by bar 7's third beat (Hermite: in at its own speed, out at a stop), so every dancer ends next to home and
 * peels off. The line only lives in bars 4-7, so it runs on its own clock (240 frames does not divide the loop).
 */
const WHIP = 3 * BAR - BEAT;
const WHIP_LEN = 3 * BEAT;
function laps(f: number) {
  const a = age(f, CONGA_IN);
  const l0 = WHIP / LAP;
  if (a <= WHIP) return a / LAP;
  const t = clamp((a - WHIP) / WHIP_LEN);
  const v0 = WHIP_LEN / LAP / (2 - l0);
  const g = -2 * t ** 3 + 3 * t ** 2 + v0 * (t ** 3 - 2 * t ** 2 + t);
  return l0 + (2 - l0) * g;
}

/** Slot k's place on the line at frame f, its front moving right. */
const slotAt = (slot: number, f: number) => arcAt(slot / N - laps(f));

const DANCERS: readonly Dancer[] = (() => {
  const byX = CAST.map((s, i) => [s.x, i] as const).sort((a, b) => a[0] - b[0]);
  const ds: Dancer[] = CAST.map((s, i) => ({
    ...s,
    i,
    hover: s.kind === 'probe' ? 3 : 1,
    back: s.y < 145,
    face: s.x > 112,
    amp: s.kind === 'probe' ? 3 + Math.floor(rand(i, 1) * 2) : s.kind === 'tiny' ? 3 : 2 + Math.floor(rand(i, 1) * 2),
    sway: 1 + Math.floor(rand(i, 2) * 2),
    swayDir: rand(i, 3) < 0.5 ? -1 : 1,
    group: i % 2,
    ripple: byX.findIndex((p) => p[1] === i) * 4,
    partner: -1,
    slot: 0,
    frames: SPRITES[s.id].frames,
  }));
  for (const [a, b] of COUPLES) {
    const ia = ds.findIndex((d) => d.id === a);
    const ib = ds.findIndex((d) => d.id === b);
    ds[ia]!.partner = ib;
    ds[ib]!.partner = ia;
  }
  // Slots: each dancer walks to the slot that passes near home as the line forms (and comes back round to it in bar
  // 7). Start from the order round the ellipse, then swap any two dancers whose walks get shorter: no crossings.
  const nearest = (x: number, y: number) => {
    let best = 0;
    let bd = Infinity;
    ARC.forEach((p, k) => {
      const dd = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (dd < bd) {
        bd = dd;
        best = k;
      }
    });
    return best / ARC_K;
  };
  const walk = (i: number, slot: number) => {
    const d = ds[i]!;
    let cost = 0;
    for (const f of [CONGA_IN, CONGA_IN + BEAT]) {
      const p = slotAt(slot, f);
      cost += Math.hypot(p.x - d.x, p.y - d.y);
    }
    return cost;
  };
  const order = ds.map((d) => [nearest(d.x, d.y), d.i] as const).sort((a, b) => a[0] - b[0]);
  let bestC = 0;
  let bestCost = Infinity;
  for (let c = 0; c < N; c++) {
    const cost = order.reduce((sum, [, i], r) => sum + walk(i, (r + c) % N), 0);
    if (cost < bestCost) {
      bestCost = cost;
      bestC = c;
    }
  }
  order.forEach(([, i], r) => {
    ds[i]!.slot = (r + bestC) % N;
  });
  for (let pass = 0, swapped = true; swapped && pass < 50; pass++) {
    swapped = false;
    for (let i = 0; i < N; i++)
      for (let j = i + 1; j < N; j++) {
        const a = ds[i]!;
        const b = ds[j]!;
        if (walk(i, b.slot) + walk(j, a.slot) < walk(i, a.slot) + walk(j, b.slot) - 0.01) {
          [a.slot, b.slot] = [b.slot, a.slot];
          swapped = true;
        }
      }
  }
  return ds;
})();

const SOLO_OF = SOLOISTS.map((id) => DANCERS.findIndex((d) => d.id === id));

// ---------------------------------------------------------------------------------------------------------------
// Shapes of one hop.

/** A hop over one period: on the ground for the first `contact` of it, then a parabola `h` high. */
function arc(ph: number, h: number, contact: number) {
  if (ph < contact) return 0;
  const t = (ph - contact) / (1 - contact);
  return h * 4 * t * (1 - t);
}

/**
 * The squash and stretch of that hop: squashed just after the landing (the contact frame itself keeps the shape, so
 * the frame on the beat, and the cover, show the art whole), stretched in the air, neutral just before landing.
 */
function sq(ph: number, h: number, contact: number, deep = 2) {
  if (h < 1.5 || ph < 0.034) return 0;
  if (ph < contact * 0.6) return -deep;
  if (ph < contact) return -1;
  const t = (ph - contact) / (1 - contact);
  return t < 0.8 ? 1 : 0;
}

interface St {
  x: number;
  y: number;
  lift: number;
  dy: number;
  flip: boolean;
  rot: number;
  glow: number;
}

function mixSt(a: St, b: St, w: number): St {
  return {
    x: lerp(a.x, b.x, w),
    y: lerp(a.y, b.y, w),
    lift: lerp(a.lift, b.lift, w),
    dy: lerp(a.dy, b.dy, w),
    flip: w < 0.5 ? a.flip : b.flip,
    rot: w < 0.5 ? a.rot : b.rot,
    glow: lerp(a.glow, b.glow, w),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// groove (bars 0-3, and the way back in at the end of bar 14). Periodic: frame 1799 flows into frame 0.

function groove(d: Dancer, f: number): St {
  const off = d.back ? EIGHTH : 0;
  const k = Math.floor(mod(f - off, LOOP) / BEAT);
  const ph = phase(f, BEAT, off);
  const b = Math.floor(f / BAR);
  // Step-touch: one side per beat, stepping over the first part of the beat.
  const side = (k % 2 ? 1 : -1) * d.swayDir;
  const x = d.x + d.sway * lerp(-side, side, smooth(ph / 0.4));
  const amp = d.amp + (b === 2 || b === 3 ? 1 : 0);
  let lift = d.hover;
  let dy = 0;
  let flip = d.face;
  if (d.style === 'stomp') {
    lift += arc(ph, 1.5, 0.25);
    dy = ph < 0.12 ? -2 : ph < 0.25 ? -1 : ph > 0.45 && ph < 0.7 ? 1 : 0;
  } else if (d.style === 'double') {
    const p8 = phase(f, EIGHTH);
    lift += arc(p8, amp, 0.2);
    dy = sq(p8, amp, 0.2);
  } else {
    lift += arc(ph, amp, 0.16);
    dy = sq(ph, amp, 0.16);
    if (d.style === 'flipper' && Math.floor(k / 2) % 2 === 1) flip = !flip;
  }
  // The fill on bar 3's last beat: two quick eighth hops, turning on each (the back row, still in the air on the
  // beat, joins for the second).
  const fill = f - (4 * BAR - BEAT);
  if (fill >= (d.back ? EIGHTH : 0) && fill < BEAT) {
    const p8 = (fill % EIGHTH) / EIGHTH;
    lift = d.hover + arc(p8, 3, 0.15);
    dy = sq(p8, 3, 0.15);
    flip = fill < EIGHTH ? !d.face : d.face;
  }
  return { x, y: d.y, lift, dy, flip, rot: 0, glow: 0 };
}

// ---------------------------------------------------------------------------------------------------------------
// conga (bars 4-6) and the walk home with the crouch (bar 7).

/** Where the dancer stands on the floor, before hops: home, the line, or on the way between them. */
function congaPlace(d: Dancer, f: number) {
  const home = { x: d.x, y: d.y };
  const line = slotAt(d.slot, f);
  if (f < CROUCH) {
    const w = smooth((f - CONGA_IN) / (2 * BEAT));
    return { x: lerp(home.x, line.x, w), y: lerp(home.y, line.y, w) };
  }
  const w = smooth((f - CROUCH - BEAT / 2) / (1.5 * BEAT));
  return { x: lerp(line.x, home.x, w), y: lerp(line.y, home.y, w) };
}

function conga(d: Dancer, f: number): St {
  const p = congaPlace(d, f);
  const a = f - CONGA_IN;
  const ph = phase(f, BEAT);
  const beatInBar = Math.floor(mod(f, BAR) / BEAT);
  // hop, hop, hop, kick
  const h = d.kind === 'tiny' ? 3 : beatInBar === 3 ? 5 : 2;
  let lift = d.hover + arc(ph, h, 0.18);
  let dy = sq(ph, h, 0.18);
  // Face the way the dancer travels; on the line's bends, keep facing out of the bend.
  const q = congaPlace(d, f + 2);
  const o = congaPlace(d, f - 2);
  const vx = q.x - o.x;
  let flip = Math.abs(vx) > 0.2 ? vx < 0 : p.x < CONGA.cx;
  let x = p.x;
  const glow = 0;
  if (f >= CROUCH) {
    // Bar 7: home in 2 beats, hopping; then down with the riser, trembling in the last beat.
    const c = f - CROUCH;
    if (c >= 2 * BEAT) {
      flip = d.face;
      const down = smooth((c - 2 * BEAT) / (2 * BEAT - 6));
      lift = lerp(d.hover, Math.max(0, d.hover - 2), down);
      dy = -Math.round(3 * down);
      if (c >= 3 * BEAT) x += Math.floor(f / 5) % 2 ? (d.i % 2 ? 1 : -1) : 0;
      else if (Math.floor(f / EIGHTH) % 2) x += d.i % 2 ? 1 : -1;
    }
  } else if (a < 2 * BEAT && d.kind !== 'tiny') {
    // Stepping out of the groove: the hop grows into the conga's.
    lift = d.hover + arc(ph, lerp(d.amp, h, smooth(a / (2 * BEAT))), 0.18);
  }
  return { x, y: p.y, lift, dy, flip, rot: 0, glow };
}

// ---------------------------------------------------------------------------------------------------------------
// jump (bars 8-11): the drop, the pogo and the solos.

function roomOffset(d: Dancer, f: number) {
  const r = ROOM[d.id];
  if (!r) return { x: 0, y: 0 };
  const inW = smooth((f - 9 * BAR) / BEAT);
  // Lumen stays aside until its own solo (bar 11) takes it back to the spot; the tiny ones close in again at the end.
  const outW = d.id === SOLOISTS[2] ? 0 : smooth((f - (12 * BAR - BEAT)) / BEAT);
  const w = inW * (1 - outW);
  return { x: r[0] * w, y: r[1] * w };
}

function pogo(d: Dancer, f: number): St {
  const a = f - DROP;
  const b = 8 + Math.floor(a / BAR);
  const bt = Math.floor(mod(a, BAR) / BEAT);
  const ph = phase(f, BEAT);
  const big = d.kind === 'probe' ? 13 : d.kind === 'tiny' ? 15 : 11;
  let h: number;
  let flip = d.face;
  let contact = 0.12;
  if (a < BEAT) {
    // The drop: straight up from the crouch, no ground time.
    h = big;
    contact = 0;
  } else if (b === 8) h = d.kind === 'probe' ? 8 : 6;
  else if (b === 11) h = bt === 3 ? big - 2 : d.kind === 'probe' ? 8 : 6;
  else {
    const mine = bt % 2 === d.group;
    h = mine ? (d.kind === 'probe' ? 9 : 7) : 1;
    // Turners spin on every jump of their own.
    if (d.style === 'flipper' && mine && Math.floor(bt / 2) % 2 === 1) flip = !flip;
  }
  // The landing is squashed as deep as the jump before it was high.
  const prevBig = a >= BEAT && a < 2 * BEAT;
  let lift = d.hover + arc(ph, h, contact);
  let dy = a < BEAT ? (ph < 0.5 ? 2 : 1) : sq(ph, Math.max(h, 2), contact, prevBig ? 3 : 2);
  if (d.kind === 'tiny' && a >= BEAT) {
    // The little ones bounce on every eighth.
    const p8 = phase(f, EIGHTH);
    lift = d.hover + arc(p8, 5, 0.2);
    dy = sq(p8, 5, 0.2);
  }
  const r = roomOffset(d, f);
  return { x: d.x + r.x, y: d.y + r.y, lift, dy, flip, rot: 0, glow: 0 };
}

/** The soloist's bar: leap to the spot (beat 1), barrel rolls on the eighths (beats 2-3), spin home (beat 4). */
function solo(d: Dancer, f: number, bar: number, rest: St): St {
  const a = f - bar * BAR;
  const spot = { x: SOLO_SPOT.x, y: SOLO_SPOT.y };
  const home = { x: d.x, y: d.y };
  const from = { x: rest.x, y: rest.y };
  if (a < BEAT) {
    const t = a / BEAT;
    const w = smooth(t);
    const vx = spot.x - from.x;
    return {
      x: lerp(from.x, spot.x, w),
      y: lerp(from.y, spot.y, w),
      lift: d.hover + 15 * 4 * t * (1 - t),
      dy: t < 0.6 ? 2 : 1,
      flip: Math.abs(vx) > 2 ? vx < 0 : d.face,
      rot: 0,
      glow: 0.4 * w,
    };
  }
  if (a < 3 * BEAT) {
    const u = a - BEAT;
    const land = u < 4;
    const rise = smooth((u - 4) / 10);
    return {
      x: spot.x,
      y: spot.y,
      lift: land ? d.hover : d.hover + 7 * rise + 2 * hop(f, EIGHTH),
      dy: land ? -3 : 0,
      flip: false,
      rot: land ? 0 : Math.floor(u / EIGHTH) % 4,
      glow: 0.45,
    };
  }
  const t = (a - 3 * BEAT) / BEAT;
  const w = smooth(t);
  const spin = a - 3 * BEAT < EIGHTH;
  return {
    x: lerp(spot.x, home.x, w),
    y: lerp(spot.y, home.y, w),
    lift: lerp(d.hover + 7, d.hover, t) + 10 * 4 * t * (1 - t),
    dy: t < 0.7 ? 1 : 0,
    flip: spin ? !d.face : d.face,
    rot: 0,
    glow: 0.45 * (1 - w),
  };
}

function jump(d: Dancer, f: number): St {
  const bar = Math.floor(f / BAR);
  const s = SOLO_OF.indexOf(d.i);
  if (s >= 0 && bar === 9 + s) return solo(d, f, bar, pogo(d, bar * BAR));
  return pogo(d, f);
}

// ---------------------------------------------------------------------------------------------------------------
// slow (bars 12-14): couples side by side, facing each other, rocking together in half time with 1 px bobs that
// ripple across the floor; the enemy turns once on bar 13's third beat. Bar 14 eases everyone back into the groove.

function slow(d: Dancer, f: number): St {
  const a = f - SLOW;
  const win = smooth(a / (2 * BEAT));
  let tx = d.x;
  let ty = d.y;
  let flip = d.face;
  let rock = d.ripple;
  if (d.partner >= 0) {
    const p = DANCERS[d.partner]!;
    const left = d.x < p.x;
    tx = (d.x + p.x) / 2 + (left ? -1 : 1) * ((d.cw + p.cw) / 4 + 0.5);
    ty = (d.y + p.y) / 2;
    flip = !left;
    rock = Math.min(d.ripple, p.ripple);
    if (d.kind !== 'probe' && f >= 13 * BAR + 2 * BEAT && f < 13 * BAR + 3 * BEAT) flip = !flip;
  } else if (d.kind === 'tiny') {
    // glitch, alone: a 1 px jitter.
    tx += rand(Math.floor(f / 5), 91) < 0.3 ? (rand(Math.floor(f / 5), 92) < 0.5 ? -1 : 1) : 0;
  }
  const sway = wave(f, BAR, rock) * (d.partner >= 0 ? 1.5 : 2);
  const bob = hop(f, 2 * BEAT, d.ripple) > 0.5 ? 1 : 0;
  const ghost = d.partner < 0 && d.kind !== 'tiny' ? 2 * hop(f, BAR, d.ripple) : 0;
  const st: St = {
    x: lerp(d.x, tx, win) + sway * win,
    y: lerp(d.y, ty, win),
    lift: d.hover + bob + ghost,
    dy: 0,
    flip: win > 0.5 ? flip : d.face,
    rot: 0,
    glow: 0,
  };
  if (a < BEAT / 2) {
    // The landing from bar 11's last jump.
    st.dy = a < 4 ? -2 : -1;
    st.lift = d.hover;
  }
  if (f >= HOME_AGAIN) return mixSt(st, groove(d, f), smooth((f - HOME_AGAIN) / (3 * BEAT)));
  return st;
}

function dancerState(d: Dancer, f: number): St {
  if (f < CONGA_IN) return groove(d, f);
  if (f < DROP) return conga(d, f);
  if (f < SLOW) return jump(d, f);
  return slow(d, f);
}

// ---------------------------------------------------------------------------------------------------------------
// The two Núcleos: half-time stomp, cheering in the conga, a crouch, hops on the drop, a slow sway.

function guestState(g: number, f: number): St {
  const home = GUESTS[g]!;
  const base: St = { x: home.x, y: home.feet, lift: 0, dy: 0, flip: g === 1, rot: 0, glow: 0 };
  const halfTime = (st: St) => {
    const ph = phase(f, 2 * BEAT, g * BEAT);
    st.lift = arc(ph, 2, 0.2);
    st.dy = ph < 0.1 ? -2 : ph < 0.2 ? -1 : 0;
    st.x = home.x + wave(f, BAR, g * 2 * BEAT);
    return st;
  };
  if (f < CONGA_IN) return halfTime(base);
  if (f < CROUCH) {
    // Cheering: a hop and a turn on every beat (blended in over an eighth from the half-time stomp).
    const ph = phase(f, BEAT);
    base.lift = arc(ph, 3, 0.2);
    base.dy = sq(ph, 3, 0.2);
    base.flip = (Math.floor(f / BEAT) % 2 === 1) !== (g === 1);
    const w = smooth((f - CONGA_IN) / EIGHTH);
    return w < 1 ? mixSt(halfTime({ ...base, flip: g === 1 }), base, w) : base;
  }
  if (f < DROP) {
    const c = f - CROUCH;
    const down = smooth((c - 2 * BEAT) / (2 * BEAT - 6));
    base.dy = -Math.round(3 * down);
    if (c >= 3 * BEAT) base.x += Math.floor(f / 5) % 2 ? (g ? 1 : -1) : 0;
    return base;
  }
  if (f < SLOW) {
    const a = f - DROP;
    const ph = phase(f, BEAT);
    const down = mod(a, BAR) < BEAT;
    const h = down ? 4 : 2;
    base.lift = arc(ph, h, a < BEAT ? 0 : 0.15);
    base.dy = a < BEAT ? (ph < 0.5 ? 2 : 1) : sq(ph, h, 0.15, mod(a, BAR) < 4 ? 3 : 2);
    return base;
  }
  const slowSt: St = {
    ...base,
    x: home.x + wave(f, BAR, g * BEAT) * 1.5,
    lift: hop(f, 2 * BEAT, g * BEAT) > 0.5 ? 1 : 0,
  };
  if (f < SLOW + 4) slowSt.dy = -2;
  if (f >= HOME_AGAIN) return mixSt(slowSt, halfTime({ ...base }), smooth((f - HOME_AGAIN) / (3 * BEAT)));
  return slowSt;
}

// ---------------------------------------------------------------------------------------------------------------
// Poses: what gets drawn, back to front.

export interface Pose {
  id: SpriteId;
  frame: number;
  /** The ground point: feet on the floor (x is the content's centre). */
  x: number;
  y: number;
  lift: number;
  hover: number;
  dy: number;
  dx: number;
  flip: boolean;
  rot: number;
  pad: number;
  off: number;
  cw: number;
  color: string;
  glow: number;
  big: boolean;
}

function spriteFrame(id: SpriteId, frames: number, i: number, f: number, fast: boolean): number {
  if (id.startsWith('probe-')) return (Math.floor(f / (fast ? 3 : 6)) + i) % frames;
  return (Math.floor(f / (fast ? EIGHTH : BEAT)) + i) % frames;
}

/** Every dancer and both Núcleos at this moment, sorted back to front by their feet. */
export function poses(e: Env): Pose[] {
  const f = e.f;
  const hot = f >= DROP && f < SLOW;
  const out: Pose[] = [];
  for (const d of DANCERS) {
    const st = dancerState(d, f);
    const dy = Math.round(st.dy);
    out.push({
      id: d.id,
      frame: spriteFrame(d.id, d.frames, d.i, f, hot || (f >= CONGA_IN && f < DROP && d.kind !== 'probe')),
      x: Math.round(st.x),
      y: Math.round(st.y),
      lift: Math.max(0, Math.round(st.lift)),
      hover: d.hover,
      dy: d.kind === 'tiny' ? clamp(dy, -1, 1) : dy,
      dx: d.kind === 'tiny' ? 0 : dy <= -2 ? 1 : dy >= 2 ? -1 : 0,
      flip: st.flip,
      rot: st.rot,
      pad: d.pad,
      off: d.off,
      cw: d.cw,
      color: d.color,
      glow: st.glow,
      big: false,
    });
  }
  GUEST_SPECS.forEach((g, gi) => {
    const st = guestState(gi, f);
    const dy = Math.round(st.dy);
    out.push({
      id: g.id,
      frame: Math.floor(f / (hot ? EIGHTH : BEAT)) % 2,
      x: Math.round(st.x),
      y: Math.round(st.y),
      lift: Math.max(0, Math.round(st.lift)),
      hover: 0,
      dy,
      dx: dy <= -2 ? 1 : 0,
      flip: st.flip,
      rot: 0,
      pad: g.pad,
      off: g.off,
      cw: g.cw,
      color: g.color,
      glow: 0,
      big: true,
    });
  });
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

export function footprints(e: Env): Footprint[] {
  return poses(e).map((p) => ({
    x: p.x,
    y: p.y,
    color: p.color,
    strength: clamp(1 - (p.lift - p.hover) / (p.big ? 8 : 14), 0.15, 1),
  }));
}

export function drawCrowd(d: Draw, e: Env, art: Art) {
  const ps = poses(e);
  // Shadows first, all on the floor; they shrink and fade as the dancer goes up.
  for (const p of ps) {
    const up = clamp((p.lift - p.hover) / 18);
    const rx = Math.max(2, (p.big ? 0.42 : 0.46) * p.cw * (1 - 0.45 * up));
    const ry = p.big ? 3 : p.cw > 10 ? 2 : 1.5;
    ellipse(d.base, p.x, p.y, rx, ry, P.lip, 0.42 * (1 - 0.4 * up));
  }
  // The drop's first frames: the dancers' silhouettes flash white, a beat-hit sparkle under the room's own flash.
  const flash = e.dropHit > 0.75 ? 0.65 * e.dropHit : 0;
  for (const p of ps) {
    const cx = p.x - (p.rot ? 0 : p.flip ? -p.off : p.off);
    const feet = p.y - p.lift + p.pad;
    const o = { flip: p.flip, rot: p.rot, dy: p.dy, dx: p.dx, tint: flash ? P.ink : undefined, tintAlpha: flash };
    blitFeet(d.base, art, p.id, p.frame, cx, feet, o);
    if (p.glow > 0) blitFeet(d.emit, art, p.id, p.frame, cx, feet, { ...o, alpha: p.glow });
  }
}
