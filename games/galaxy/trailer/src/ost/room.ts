// The room behind the floor and the lights over it. drawRoom paints the back wall of panels, the window onto space
// with its drifting stars, the LED equaliser on both sides of the booth and the truss with its four cans; drawPools
// lays the cans' light on the floor; drawBeams draws, over the crowd, the cans' cones and the drop's lasers.
//
// Everything is mirrored about the room's axis, the coordinate x = 108 (between pixels 107 and 108): pixel p's
// mirror is pixel 215 - p.

import type { Art } from './art';
import { BALL, BOOTH, CANS, EQ, SOLO_BARS, SOLO_SPOT, WINDOW } from './layout';
import { age, BARS_SPEC, BEAT, clamp, EIGHTH, eighth, env, type Env, kick, lerp, LOOP, mod, P, phase, rand, smooth, type Tone, wave } from './loop';
import { both, type Ctx, dot, type Draw, ellipse, line, poly, rect, span } from './px';

/** The wall is painted this far past the frame, so the camera punch never shows an edge. */
const X0 = -4;
const X1 = 220;
const FLOOR_TOP = 112;
const AXIS = 108;
const mirror = (p: number) => 2 * AXIS - 1 - p;

// ---------------------------------------------------------------------------------------------------------------
// The back wall: 24 px panels mirrored about the axis, a lighter bevel on each panel's top and left edge, seams in
// P.lip, a few rivets low down and a steel skirting where the wall meets the floor.

const SEAMS_X = [1, 2, 3, 4, 5].flatMap((k) => [AXIS + 24 * k - 12, mirror(AXIS + 24 * k - 12)]);
const SEAMS_Y = [52, 97];

function wall(c: Ctx) {
  rect(c, X0, -4, X1 - X0, FLOOR_TOP + 4, P.panel);
  for (const y of SEAMS_Y) {
    span(c, X0, X1, y, P.lip);
    span(c, X0, X1, y + 1, P.panel2);
  }
  for (const x of SEAMS_X) {
    rect(c, x, -4, 1, FLOOR_TOP + 4, P.lip);
    rect(c, x + 1, -4, 1, FLOOR_TOP + 4, P.panel2);
  }
  // Rivets in the lower band, two per panel, mirrored.
  for (const x of SEAMS_X) {
    for (const rx of [x + 4, x - 4]) {
      for (const ry of [92, 101]) {
        dot(c, rx, ry, P.steel2);
        dot(c, rx, ry + 1, P.lip);
      }
    }
  }
  // The skirting.
  span(c, X0, X1, 105, P.lip);
  span(c, X0, X1, 106, P.steel2);
  rect(c, X0, 107, X1 - X0, 5, P.steel);
  span(c, X0, X1, 111, P.outline);
  for (const x of SEAMS_X) rect(c, x, 107, 1, 4, P.outline);
  // The ceiling above the truss.
  rect(c, X0, -4, X1 - X0, 4, P.night);
}

// ---------------------------------------------------------------------------------------------------------------
// The window onto space: a steel frame with three mullions and a sill; inside, three layers of stars drifting left
// (1, 2 and 3 laps of the glass per loop), a few twinkling on the beat, and one flat planet drifting slower than all.

const GW = WINDOW.x1 - WINDOW.x0;
const GH = WINDOW.y1 - WINDOW.y0;
const MULLIONS = [AXIS - 1, AXIS - 47, AXIS + 45];

interface StarLayer {
  n: number;
  laps: number;
  tone: Tone;
  salt: number;
}
const STARS: readonly StarLayer[] = [
  { n: 30, laps: 1, tone: 'steel2', salt: 11 },
  { n: 16, laps: 2, tone: 'steel3', salt: 23 },
  { n: 8, laps: 3, tone: 'ice', salt: 37 },
];

const inGlass = (x: number, y: number) => x >= WINDOW.x0 && x < WINDOW.x1 && y >= WINDOW.y0 && y < WINDOW.y1;

function stars(d: Draw, e: Env) {
  const f = e.f;
  for (let L = 0; L < STARS.length; L++) {
    const s = STARS[L]!;
    for (let j = 0; j < s.n; j++) {
      const x = WINDOW.x0 + Math.floor(mod(rand(j, s.salt) * GW - (s.laps * GW * f) / LOOP, GW));
      const y = WINDOW.y0 + 1 + Math.floor(rand(j, s.salt + 1) * (GH - 2));
      dot(d.base, x, y, P[s.tone]);
      if (L === 2) dot(d.emit, x, y, P.ice, 0.5);
      // A few of the nearer stars twinkle on the beat: a small cross that fades over half a beat.
      if (L > 0 && rand(j * 3 + L, e.beat + 500) < 0.16) {
        const k = kick(f, BEAT, 7);
        if (k > 0.2) {
          both(d, (c) => {
            dot(c, x, y, P.ink, k);
            for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
              if (inGlass(x + ox, y + oy)) dot(c, x + ox, y + oy, P.ice, 0.75 * k);
            }
          }, 0.8);
        }
      }
    }
  }
}

/** A flat planet, lit from the top left, drifting one lap (glass plus its own width) per loop, cut by the glass. */
function planet(c: Ctx, f: number) {
  const r = 6;
  const lap = GW + 2 * r + 8;
  // On frame 0 it sits in the right pane, clear of the ball; it passes behind the ball in the build.
  const cx = WINDOW.x0 - r - 4 + mod(lap * 0.84 - (lap * f) / LOOP, lap);
  const cy = WINDOW.y0 + 27;
  for (let y = Math.floor(cy - r); y < Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x < Math.ceil(cx + r); x++) {
      if (!inGlass(x, y)) continue;
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy >= r * r) continue;
      // The shadow is the same disc moved down-right: what is left of the planet is its lit crescent.
      const sx = dx - 2.5;
      const sy = dy - 2;
      const lit = sx * sx + sy * sy >= r * r;
      // A belt across the dark side.
      const belt = !lit && Math.abs(dy - 0.35 * dx - 1) < 1;
      dot(c, x, y, lit ? P.uv2 : belt ? P.steel : P.uv3);
    }
  }
}

function windowFrame(c: Ctx) {
  const { x0, x1, y0, y1 } = WINDOW;
  // Outer shadow, frame, highlight on top, shadow at the bottom.
  rect(c, x0 - 3, y0 - 3, GW + 6, GH + 6, P.lip);
  rect(c, x0 - 2, y0 - 2, GW + 4, 2, P.steel2);
  rect(c, x0 - 2, y1, GW + 4, 2, P.steel2);
  rect(c, x0 - 2, y0, 2, GH, P.steel2);
  rect(c, x1, y0, 2, GH, P.steel2);
  span(c, x0 - 2, x1 + 1, y0 - 2, P.steel3);
  span(c, x0 - 2, x1 + 1, y1 + 1, P.steel);
  // The sill.
  span(c, x0 - 6, x1 + 5, y1 + 2, P.steel3);
  span(c, x0 - 6, x1 + 5, y1 + 3, P.steel);
  span(c, x0 - 6, x1 + 5, y1 + 4, P.lip);
}

function mullions(c: Ctx) {
  for (const m of MULLIONS) {
    rect(c, m, WINDOW.y0, 2, GH, P.steel2);
    rect(c, m + 1, WINDOW.y0, 1, GH, P.steel);
    dot(c, m, WINDOW.y0 - 2, P.ink);
  }
  for (const x of [WINDOW.x0 - 2, WINDOW.x1 + 1]) {
    dot(c, x, WINDOW.y0 - 2, P.steel4);
    dot(c, x, WINDOW.y1 + 1, P.steel3);
  }
}

function windowOntoSpace(d: Draw, e: Env) {
  windowFrame(d.base);
  rect(d.base, WINDOW.x0, WINDOW.y0, GW, GH, P.void);
  stars(d, e);
  planet(d.base, e.f);
  mullions(d.base);
}

// ---------------------------------------------------------------------------------------------------------------
// The EQ wall: two housings of 15 x 10 LEDs (3 x 2 px, 1 px gaps) mirrored about the axis, bass next to the booth.
// Terminal at the bottom, Solar in the middle, Nova at the top; low and UV in the breakdown. Peaks hold, then fall.

const EQ_COLS = 15;
const EQ_ROWS = 10;
/** The left housing is [EQ_X, EQ_X + EQ_W) x [EQ.y0, EQ.y0 + EQ_H); the right one is its mirror. */
const EQ_X = 4;
const EQ_W = EQ_COLS * 4 + 5;
const EQ_H = EQ_ROWS * 3 + 3;
const LED_TOP = EQ.y0 + 2;
const ledX = (i: number) => EQ_X + 3 + 4 * i;
const ledY = (r: number) => LED_TOP + (EQ_ROWS - 1 - r) * 3;
const HOT: readonly Tone[] = ['terminal', 'terminal', 'terminal', 'terminal', 'terminal', 'solar', 'solar', 'solar', 'nova', 'nova'];
/** The same rows a step down: the drop's body, and the cap of each column in the groove and the build. */
const WARM: readonly Tone[] = ['terminal2', 'terminal2', 'terminal2', 'terminal2', 'terminal2', 'solar2', 'solar2', 'solar2', 'nova2', 'nova2'];
/** Two steps down: the body of each column in the groove and the build, a backdrop and never a wall of light. */
const DIM: readonly Tone[] = ['terminal3', 'terminal3', 'terminal3', 'terminal3', 'terminal3', 'solar3', 'solar3', 'solar3', 'nova3', 'nova3'];
const COLD: readonly Tone[] = ['uv2', 'uv2', 'uv2', 'uv', 'uv', 'uv', 'uvSoft', 'uvSoft', 'lilac', 'lilac'];

/** Column c's level at frame `fr` (c 0 is the bass, next to the booth), in LEDs, 0..EQ_ROWS. */
function eqLevel(fr: number, c: number): number {
  const e = env(fr);
  const f = e.f;
  const b = 1 - c / (EQ_COLS - 1);
  const r1 = rand(eighth(f), 300 + c);
  let h: number;
  if (e.section === 'breakdown') {
    // Half-time and low: a slow pump every two beats and a little noise.
    h = 0.08 + 0.2 * b * kick(f, 2 * BEAT, 26) + 0.12 * r1 * (1 - 0.5 * phase(f, EIGHTH)) + 0.05 * (1 + wave(f, 300, c * 12));
  } else {
    const pump = kick(f, BEAT, 11);
    const hat = kick(f, EIGHTH, 5);
    h = e.energy * (0.14 + b * (0.18 + 0.55 * pump) + (0.16 + 0.44 * r1) * (0.6 + 0.4 * hat) * (1 - 0.3 * b));
    // The drop runs near the top.
    if (e.section === 'drop') h += 0.14;
  }
  // The risers and the landing on frame 0 lift the columns in a slope, the bass highest: never one flat block.
  const slope = 0.5 + 0.45 * b;
  if (e.riser > 0) h = Math.max(h, Math.pow(e.riser, 1.4) * slope);
  h = Math.max(h, Math.exp(-age(f, 0) / 18) * slope);
  return clamp(h) * EQ_ROWS;
}

/** The peak marker: the highest recent level, held for 8 frames, then falling one LED every 4 frames. */
function eqPeak(f: number, c: number, now: number): number {
  const n = eighth(f);
  let best = now;
  for (let j = 0; j <= 6; j++) {
    const start = (n - j) * EIGHTH;
    const fall = Math.max(0, f - start - 8) / 4;
    best = Math.max(best, Math.round(eqLevel(start, c)) - fall);
  }
  return Math.round(best);
}

function eqHousing(c: Ctx, x: number) {
  rect(c, x, EQ.y0, EQ_W, EQ_H, P.steel);
  span(c, x, x + EQ_W - 1, EQ.y0, P.steel2);
  rect(c, x + 1, EQ.y0 + 1, EQ_W - 2, EQ_H - 2, P.night);
}

function eqWall(d: Draw, e: Env) {
  eqHousing(d.base, EQ_X);
  eqHousing(d.base, mirror(EQ_X + EQ_W - 1));
  const cold = e.section === 'breakdown';
  const glow = cold ? 0.2 : 0.15 + 0.35 * clamp((e.energy - 0.6) / 0.4);
  // The drop: bright caps on a mid body. Elsewhere: mid caps on a dim body.
  const drop = e.section === 'drop';
  for (let i = 0; i < EQ_COLS; i++) {
    const c = EQ_COLS - 1 - i;
    const xs = [ledX(i), mirror(ledX(i) + 2)];
    const level = eqLevel(e.f, c);
    const lit = Math.round(level);
    const peak = eqPeak(e.f, c, level);
    for (let r = 0; r < EQ_ROWS; r++) {
      const y = ledY(r);
      for (const x of xs) {
        if (r < lit) {
          // In the breakdown's riser the fill climbs back in the hot colours over the cold noise.
          const hot = !cold || (e.riser > 0 && r < Math.pow(e.riser, 1.4) * EQ_ROWS);
          const cap = r === lit - 1;
          const tone = P[(!hot ? COLD : drop ? (cap ? HOT : WARM) : cap ? WARM : DIM)[r]!];
          both(d, (k) => rect(k, x, y, 3, 2, tone), hot ? glow : 0.2);
        } else if (r === peak - 1 && r >= 1) {
          const tone = cold && e.riser === 0 ? P.lilac : drop ? P.ink : P.steel4;
          both(d, (k) => rect(k, x, y, 3, 2, tone, 0.85), glow);
        } else {
          rect(d.base, x, y, 3, 2, P.outline);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The truss (y 0-5) and its four cans. Each can's lens glows in the colour it shines; in the riser bars the cans
// strobe on the eighths.

function truss(c: Ctx) {
  span(c, X0, X1, 0, P.steel2);
  rect(c, X0, 1, X1 - X0, 3, P.lip);
  // The web: a shallow zigzag between the chords, mirrored about the axis.
  const ZIG = [1, 1, 2, 2, 3, 3, 2, 2];
  for (let x = X0; x < X1; x++) dot(c, x, ZIG[mod(x - AXIS, 8)]!, P.steel2);
  span(c, X0, X1, 4, P.steel2);
  span(c, X0, X1, 5, P.lip);
  // Joints where the cans clamp on.
  for (const can of CANS) rect(c, can.x - 2, 0, 4, 5, P.steel3);
}

/** The cans' sprite, 8 x 8, top-left at (x - 4, 4): o outline, s/S body, B bezel, L lens, H/h yoke. */
const CAN = [
  '..HHHH..',
  'H.HSSH.H',
  'HoSSSSoH',
  'Hossssoh',
  'HossssoH',
  '.oBBBBo.',
  '..LLLL..',
  '...LL...',
];
const LENS_Y = 11;

function can(d: Draw, x: number, lens: string, power: number, flash: number) {
  const TONE: Record<string, string> = { o: P.outline, s: P.steel, S: P.steel2, B: P.steel3, H: P.steel2, h: P.steel };
  for (let j = 0; j < CAN.length; j++) {
    const row = CAN[j]!;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i]!;
      if (ch === '.') continue;
      const px = x - 4 + i;
      const py = 4 + j;
      if (ch === 'L') {
        dot(d.base, px, py, P.outline);
        dot(d.base, px, py, lens, 0.35 + 0.65 * power);
        if (flash > 0) dot(d.base, px, py, P.ink, flash);
        dot(d.emit, px, py, lens, power);
        if (flash > 0) dot(d.emit, px, py, P.ink, flash);
      } else dot(d.base, px, py, TONE[ch]!);
    }
  }
}

function cans(d: Draw, e: Env) {
  const lights = spots(e);
  const strobe = e.bar === 7 ? e.riser * kick(e.f, EIGHTH, 3) : 0;
  const pin = pinSpot(e);
  CANS.forEach((c, i) => {
    const s = lights[i]!;
    // The drop's hit flashes every lens white; in the breakdown the pin-spot can glows ice.
    if (i === PIN_CAN && pin > 0) can(d, c.x, P.ice, Math.max(s.a, 0.9 * pin), 0);
    else can(d, c.x, s.color, clamp(s.a), Math.max(strobe, e.dropHit));
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Where the cans point. The outer pair sweeps wide, the inner pair crosses in the middle (periods 600 and 300, 360 and
// 180 in the drop); in the riser they gather in the middle; in the solo bars the inner pair lands on the soloist in Solar.

interface Spot {
  x: number;
  y: number;
  rx: number;
  ry: number;
  color: string;
  /** 0..1 */
  a: number;
  solo: boolean;
}

/** The solo's own beats (2 and 3 of bars 9-11), when the soloist rolls on the spot: the rest of the room steps back. */
const soloFocus = (e: Env) => SOLO_BARS.includes(e.bar) && (e.beatInBar === 1 || e.beatInBar === 2);

/** The breakdown's pin spot, from the left inner can onto the ball: on in bars 12-13, fading out through bar 14. */
const PIN_CAN = 1;
const pinSpot = (e: Env) => (e.section !== 'breakdown' ? 0 : e.bar === 14 ? 1 - smooth(e.riser * 1.5) : 1);

/**
 * The bar's light pair, switched on the downbeat. The cans and lasers do not use the crossfaded `e.pair`: a fade
 * from Nova to Terminal passes through grey, and a light changing colour on the bar is punchier anyway.
 */
const pairOf = (e: Env): readonly [string, string] => {
  const [a, b] = BARS_SPEC[e.bar]!.pair;
  return [P[a], P[b]];
};

function spotPower(e: Env): number {
  if (e.section === 'breakdown') return e.bar === 14 ? lerp(0.08, 0.78, Math.pow(e.riser, 2)) : 0.08;
  let a = 0.5 + 0.4 * e.energy;
  if (e.section === 'drop') a *= 0.85 + 0.15 * kick(e.f, BEAT, 8);
  return a;
}

function spots(e: Env): Spot[] {
  const f = e.f;
  const drop = e.section === 'drop';
  const slow = drop ? 360 : 600;
  const fast = drop ? 180 : 300;
  const solo = SOLO_BARS.includes(e.bar);
  const gather = e.bar === 7 ? smooth(e.riser * 1.3) : 0;
  const power = spotPower(e);
  const pair = pairOf(e);
  return CANS.map((_, i) => {
    const s = i < 2 ? -1 : 1;
    const inner = i === 1 || i === 2;
    let x: number;
    let y: number;
    if (inner) {
      x = AXIS + s * (24 + 30 * wave(f, slow, slow / 4));
      y = 182 + 14 * wave(f, fast, 90);
    } else {
      x = AXIS + s * (66 + 22 * wave(f, slow));
      y = 158 + 24 * wave(f, fast, 30);
    }
    x = lerp(x, AXIS + s * (inner ? 14 : 40), gather);
    y = lerp(y, inner ? 178 : 166, gather);
    let color = pair[inner ? 1 : 0];
    let a = power;
    const isSolo = solo && inner;
    if (isSolo) {
      x = SOLO_SPOT.x;
      y = SOLO_SPOT.y;
      color = P.solar;
      a = 1;
    } else if (solo) a *= soloFocus(e) ? 0.35 : 0.75;
    const rx = isSolo ? 22 : 9 + 0.12 * (y - FLOOR_TOP);
    const ry = isSolo ? 8 : rx * (0.28 + (0.18 * (y - FLOOR_TOP)) / 104);
    return { x, y, rx, ry, color, a, solo: isSolo };
  });
}

// ---------------------------------------------------------------------------------------------------------------

export function drawRoom(d: Draw, e: Env, _art: Art) {
  wall(d.base);
  windowOntoSpace(d, e);
  eqWall(d, e);
  truss(d.base);
  cans(d, e);
  // The house lights dim in the breakdown, so the mirror ball's specks carry the room.
  const dim = e.section === 'breakdown' ? (e.bar === 14 ? 1 - smooth(e.riser) : 1) : 0;
  if (dim > 0) rect(d.base, X0, -4, X1 - X0, FLOOR_TOP + 4, P.void, 0.28 * dim);
}

function pool(d: Draw, s: Spot) {
  const k = s.solo ? 2.5 : 1;
  ellipse(d.base, s.x, s.y, s.rx, s.ry, s.color, 0.13 * s.a * k);
  ellipse(d.base, s.x, s.y, s.rx * 0.62, s.ry * 0.62, s.color, 0.15 * s.a * k);
  ellipse(d.emit, s.x, s.y, s.rx, s.ry, s.color, 0.07 * s.a * k);
  ellipse(d.emit, s.x, s.y, s.rx * 0.62, s.ry * 0.62, s.color, 0.12 * s.a * k);
}

export function drawPools(d: Draw, e: Env, _art: Art) {
  let soloDone = false;
  for (const s of spots(e)) {
    if (s.a < 0.03) continue;
    if (s.solo) {
      if (soloDone) continue;
      soloDone = true;
    }
    pool(d, s);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The beams: soft cones from each lens to its pool, and in the drop two fans of lasers from the booth's top corners.

/** Fan angles in degrees from straight up, positive outwards; one shape per beat of the bar. */
const FANS: readonly (readonly number[])[] = [
  [14, 28, 42, 56, 70],
  [6, 13, 20, 27, 34],
  [30, 42, 54, 66, 78],
  [-24, -10, 4, 18, 32],
];

function lasers(d: Draw, e: Env) {
  const f = e.f;
  const shape = FANS[(e.beatInBar + e.bar) % FANS.length]!;
  // A small step on the off-beat eighth.
  const nudge = phase(f, BEAT) >= 0.5 ? 6 : 0;
  const hit = kick(f, BEAT, 9);
  const swap = e.bar % 2 === 1;
  for (const s of [-1, 1] as const) {
    const ox = s < 0 ? BOOTH.x0 : BOOTH.x1 - 1;
    const oy = BOOTH.top;
    const color = pairOf(e)[(s < 0) !== swap ? 0 : 1];
    for (const deg of shape) {
      const a = ((deg + nudge) * Math.PI) / 180;
      const ex = ox + s * Math.sin(a) * 260;
      const ey = oy - Math.cos(a) * 260;
      both(d, (c) => line(c, ox, oy, ex, ey, color, 0.42 + 0.3 * hit), 1);
    }
    both(d, (c) => rect(c, ox - 1, oy - 1, 2, 2, P.ink, 0.6 + 0.4 * hit), 1);
  }
}

/**
 * A cone fades in three flat steps from the lens to the floor: full near the can, about a third where the dancers
 * are, so the light reads overhead and never washes them out.
 */
const CONE_STEPS = [
  [0, 0.45, 1],
  [0.45, 0.72, 0.6],
  [0.72, 1, 0.32],
] as const;

/** The solo's cones are twice as strong overhead but no stronger on the soloist. */
const SOLO_STEPS = [
  [0, 0.45, 1],
  [0.45, 0.72, 0.5],
  [0.72, 1, 0.16],
] as const;

function cone(c: Ctx, lx: number, s: Spot, top: number, bottom: number, color: string, alpha: number) {
  for (const [t0, t1, m] of s.solo ? SOLO_STEPS : CONE_STEPS) {
    const ya = lerp(LENS_Y, s.y, t0);
    const yb = lerp(LENS_Y, s.y, t1);
    const xa = lerp(lx, s.x, t0);
    const xb = lerp(lx, s.x, t1);
    const wa = lerp(top, s.rx * bottom, t0);
    const wb = lerp(top, s.rx * bottom, t1);
    poly(c, [[xa - wa, ya], [xa + wa, ya], [xb + wb, yb], [xb - wb, yb]], color, alpha * m);
  }
}

export function drawBeams(d: Draw, e: Env, _art: Art) {
  const lights = spots(e);
  const cones = e.section === 'breakdown' ? (e.bar === 14 ? Math.pow(e.riser, 3) : 0) : 1;
  const strobe = e.bar === 7 ? e.riser * kick(e.f, EIGHTH, 3) : 0;
  if (cones > 0) {
    CANS.forEach((c, i) => {
      const s = lights[i]!;
      const a = s.a * cones * (s.solo ? 2.5 : 1) + 0.6 * strobe + 0.8 * e.dropHit;
      if (a < 0.02) return;
      cone(d.base, c.x, s, 2, 0.9, s.color, 0.08 * a);
      cone(d.base, c.x, s, 1, 0.4, s.color, 0.06 * a);
      cone(d.emit, c.x, s, 2, 0.9, s.color, 0.06 * a);
    });
  }
  const pin = pinSpot(e);
  if (pin > 0) {
    // A narrow beam from the lens to the ball (the ball covers its far end), the source of the breakdown's specks.
    const lx = CANS[PIN_CAN]!.x;
    const dx = BALL.x - lx;
    const dy = BALL.y - LENS_Y;
    const len = Math.hypot(dx, dy);
    const px = -dy / len;
    const py = dx / len;
    const w = BALL.r * 0.55;
    const beam: [number, number][] = [
      [lx - px, LENS_Y - py],
      [lx + px, LENS_Y + py],
      [BALL.x + px * w, BALL.y + py * w],
      [BALL.x - px * w, BALL.y - py * w],
    ];
    poly(d.base, beam, P.ice, 0.1 * pin);
    poly(d.emit, beam, P.ice, 0.12 * pin);
  }
  if (e.section === 'drop') lasers(d, e);
}
