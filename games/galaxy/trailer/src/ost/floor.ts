// The light-tile dance floor: 7 rows x 9 columns of flat glass tiles in perspective, running past the frame on both
// sides and to the bottom, with a steel skirting where it meets the wall. Each tile has three tones (its fill, a
// 1-px highlight row at the back, a darker front lip) inside 1 px of grout. The lights follow the bar's pattern
// (`e.floor`), the tiles under the dancers take their colour, and the drop lights every tile at once.
//
// Every light is drawn from its own game ramp (X1 bright, X2, X3 deep), never mixed towards grey: unlit tiles are dark
// glass, a dim tile is dark glass with an X3 edge, a lit tile is X3 with an X2 edge, a bright one steps up to X2 with
// an X1 edge. Lit tiles go to `emit` at a modest alpha, so the floor glows without whiting out.

import type { Art } from './art';
import { colX, FLOOR, type Footprint, ROW_Y, SOLO_BARS, SOLO_SPOT, tileOf } from './layout';
import { age, BAR, BARS, BARS_SPEC, BEAT, clamp, EIGHTH, type Env, hop, kick, mix, mod, P, phase, rand, SECTION_START } from './loop';
import { type Ctx, type Draw, rect } from './px';

const ROWS = FLOOR.rows.length;
const COLS = FLOOR.cols;
/** The centre column, and the front row (the rings start on the centre-front tile). */
const MID = (COLS - 1) / 2;
const FRONT = ROWS - 1;

/** A tile's light: its colour and how strongly it is lit (0..1). */
interface Lit {
  c: string;
  t: number;
}
const OFF: Lit = { c: P.panel, t: 0 };
const brighter = (a: Lit, b: Lit) => (b.t > a.t ? b : a);

const eighthOf = (f: number) => Math.floor(f / EIGHTH);
/** The calm of the breakdown (bars 12-13): the floor dims right down. */
const hushed = (e: Env) => e.bar === 12 || e.bar === 13;

/**
 * A bar's own light pair. The tiles switch on beats, so they take the bar's colours straight (on the downbeat)
 * rather than the crossfaded `e.pair`, whose midpoints between opposite colours go grey.
 */
type Pair = readonly [string, string];
const pairOf = (bar: number): Pair => {
  const [a, b] = BARS_SPEC[mod(bar, BARS)]!.pair;
  return [P[a], P[b]];
};
/** Distance in tiles from the centre-front tile; rows count a little more, so the rings read round in perspective. */
const fromFront = (row: number, col: number) => Math.hypot(col - MID, (FRONT - row) * 1.15);

// ---------------------------------------------------------------------------------------------------------------
// Patterns, one per bar (`e.floor`).

/** Alternating lit tiles in the pair colours; the lit half swaps on every beat. */
function checker(e: Env, pair: Pair, row: number, col: number): Lit {
  const on = mod(row + col + e.beat, 2) === 0;
  // The lit half flashes bright on the beat and holds lit; the other half is dark glass.
  return on ? { c: pair[mod((col - row - e.beat) / 2, 2)]!, t: 0.5 + 0.45 * kick(e.f, BEAT, 10) } : OFF;
}

/** A diagonal band travelling one tile per eighth, with a short trail; it sweeps from the other corner every bar. */
function wave(e: Env, pair: Pair, row: number, col: number): Lit {
  const step = eighthOf(e.f);
  // The riser (bar 7) packs the bands closer beat by beat.
  const gap = e.bar === 7 ? [10, 8, 6, 4][e.beatInBar]! : 12;
  const s = (e.bar % 2 ? COLS - 1 - col : col) + row;
  const k = mod(step - s, gap);
  if (k === 0) return { c: pair[0], t: 0.75 + 0.25 * kick(e.f, EIGHTH, 5) };
  if (k === 1) return { c: pair[1], t: 0.55 };
  if (k === 2) return { c: pair[1], t: 0.25 };
  return OFF;
}

/** Rings expanding from the centre-front tile on every beat, and sparkle tiles on the eighths. */
function rings(e: Env, pair: Pair, row: number, col: number): Lit {
  const r = phase(e.f, BEAT) * 9.5;
  const ring = clamp(1 - Math.abs(fromFront(row, col) - r) / 1.15);
  let lit: Lit = { c: pair[e.beat % 2]!, t: ring * (1 - 0.35 * phase(e.f, BEAT)) };
  // The source tile holds a little light between the rings.
  if (row === FRONT && col === MID) lit = brighter(lit, { c: pair[e.beat % 2]!, t: 0.35 + 0.65 * kick(e.f, BEAT, 8) });
  const n = eighthOf(e.f);
  for (let k = 0; k < 4; k++) {
    if (Math.floor(rand(n, 40 + k) * ROWS * COLS) !== row * COLS + col) continue;
    lit = brighter(lit, { c: pair[1], t: 0.95 * kick(e.f, EIGHTH, 5) });
  }
  // Every bar of the drop lands with the whole floor.
  return brighter(lit, { c: pair[0], t: 0.35 * kick(e.f, BAR, 7) });
}

/**
 * Dim tiles breathing at half time, the breath rippling out from the front. Bars 12-13 hush right down, so the
 * mirror ball's specks carry the room; the riser (bar 14) lifts only the half that frame 0's checker lights, so the
 * groove's checker grows out of the breath.
 */
function breath(e: Env, pair: Pair, row: number, col: number): Lit {
  const lag = Math.round(fromFront(row, col) * 5);
  const half = (row + col) % 2 === 0;
  const level = hushed(e) ? 0.4 : 1;
  const t = level * (0.12 + 0.26 * hop(e.f, 2 * BEAT, lag)) + (half ? 0.45 * e.riser * e.riser : 0);
  return { c: half ? pair[1] : pair[0], t };
}

const PATTERNS = { checker, wave, rings, breath } as const;

/**
 * The phrase fills, in the next bar's colours: the end of bar 3 rolls rows back to front, the end of bar 14 closes
 * columns into the centre (and so into frame 0).
 */
function fill(e: Env, pair: Pair, row: number, col: number): Lit {
  const a = e.f - (4 * BAR - BEAT);
  if (a >= 0 && a < BEAT) {
    const front = Math.floor((a / BEAT) * (ROWS + 1));
    const k = front - row;
    if (k === 0 || k === 1) return { c: pair[row % 2]!, t: k === 0 ? 1 : 0.5 };
    return OFF;
  }
  const b = e.f - (15 * BAR - BEAT);
  if (b >= 0 && b < BEAT) {
    const step = Math.floor((b / BEAT) * (MID + 1));
    const k = step - (MID - Math.abs(col - MID));
    if (k === 0 || k === 1) return { c: pair[col % 2]!, t: k === 0 ? 0.9 : 0.45 };
  }
  return OFF;
}

// ---------------------------------------------------------------------------------------------------------------

/** A light's game ramp: X1 bright, X2, X3 deep. */
type Ramp = readonly [string, string, string];
const RAMP = {
  solar: [P.solar, P.solar2, P.solar3],
  nova: [P.nova, P.nova2, P.nova3],
  terminal: [P.terminal, P.terminal2, P.terminal3],
  uv: [P.uv, P.uv2, P.uv3],
  sky: [P.cyan, P.sky, P.uv2],
} as const satisfies Record<string, Ramp>;
type RampKey = keyof typeof RAMP;

/** The palette's lights on the ramps: the pastels (uvSoft, lilac, pink, ice, cyan) and white join uv or sky. */
const RAMP_OF = new Map<string, RampKey>(
  (
    [
      ['solar', 'solar'],
      ['solar2', 'solar'],
      ['solar3', 'solar'],
      ['nova', 'nova'],
      ['nova2', 'nova'],
      ['nova3', 'nova'],
      ['static', 'nova'],
      ['terminal', 'terminal'],
      ['terminal2', 'terminal'],
      ['terminal3', 'terminal'],
      ['uv', 'uv'],
      ['uv2', 'uv'],
      ['uv3', 'uv'],
      ['uvSoft', 'uv'],
      ['lilac', 'uv'],
      ['pink', 'uv'],
      ['sky', 'sky'],
      ['ice', 'sky'],
      ['cyan', 'sky'],
      ['ink', 'sky'],
    ] as const
  ).map(([tone, ramp]) => [P[tone], ramp]),
);

/** Any other colour goes to the ramp nearest its hue (greys to sky). */
function rampByHue(hex: string): RampKey {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const hi = Math.max(r, g, b);
  const lo = Math.min(r, g, b);
  if (hi - lo < 32) return 'sky';
  const d = hi - lo;
  const h = 60 * (hi === r ? mod((g - b) / d, 6) : hi === g ? (b - r) / d + 2 : (r - g) / d + 4);
  if (h < 20 || h >= 330) return 'nova';
  if (h < 70) return 'solar';
  if (h < 185) return 'terminal';
  if (h < 238) return 'sky';
  return 'uv';
}
const rampOf = (hex: string): Ramp => RAMP[RAMP_OF.get(hex) ?? rampByHue(hex)];

/** The tile's step on its ramp: 0 off, 1 dim (dark glass with a lit edge), 2 lit, 3 bright. */
const stepOf = (t: number) => (t >= 0.8 ? 3 : t >= 0.45 ? 2 : t >= 0.15 ? 1 : 0);
const EMIT_FILL = [0, 0.06, 0.16, 0.28];
const EMIT_TOP = [0, 0.3, 0.45, 0.6];

function tones(l: Lit) {
  const step = stepOf(l.t);
  const [x1, x2, x3] = rampOf(l.c);
  switch (step) {
    case 0:
      return { step, glow: x2, fill: P.panel, top: P.panel2, lip: P.outline };
    case 1:
      return { step, glow: x2, fill: P.panel, top: x3, lip: P.outline };
    case 2:
      return { step, glow: x2, fill: x3, top: x2, lip: mix(x3, P.lip, 0.5) };
    default:
      return { step, glow: x2, fill: x2, top: x1, lip: x3 };
  }
}

/** One tile, scanline by scanline: 1 px of grout on its back and left edges, then its three tones. */
function tile(c: Ctx, row: number, col: number, fill: string, top: string, lip: string, alpha = 1) {
  const ya = ROW_Y[row]!;
  const yb = ROW_Y[row + 1]!;
  for (let y = ya + 1; y < yb; y++) {
    const xl = Math.round(colX(col, y + 0.5)) + 1;
    const xr = Math.round(colX(col + 1, y + 0.5));
    rect(c, xl, y, xr - xl, 1, y === ya + 1 ? top : y === yb - 1 ? lip : fill, alpha);
  }
}

/** The steel strip along the back edge, where the floor meets the wall. */
function skirting(d: Draw) {
  const y = FLOOR.y0;
  rect(d.base, -8, y - 5, 232, 1, P.lip);
  rect(d.base, -8, y - 4, 232, 1, P.steel3);
  rect(d.base, -8, y - 3, 232, 2, P.steel2);
  rect(d.base, -8, y - 1, 232, 1, P.steel);
  for (let x = 4; x < 216; x += 16) {
    rect(d.base, x, y - 3, 1, 1, P.steel4);
    rect(d.base, x + 1, y - 2, 1, 1, P.steel);
  }
}

/**
 * How brightly a dancer's tile lights: a footstep on every beat that lets go within the beat, scaled by the dancer's
 * `strength` and by the bar's energy (so the breakdown stays dim). Many dancers stand on the floor at once, so a
 * steady full light under each one would bury the patterns in a patchwork.
 */
const footstep = (e: Env, strength: number) =>
  clamp(strength) * (0.2 + 0.45 * kick(e.f, BEAT, 9)) * (0.25 + 0.65 * e.energy) * (hushed(e) ? 0.35 : 1);

/** The soloist's tile (bars 9-11) holds a lit Solar under the spotlight's cones and pool, whatever else is lit. */
const SOLO_TILE = tileOf(SOLO_SPOT.x, SOLO_SPOT.y)!;
const soloTile = (): Lit => ({ c: P.solar, t: 0.6 });

export function drawFloor(d: Draw, e: Env, _art: Art, feet: readonly Footprint[]) {
  // The dancers' tiles: the strongest footprint on each tile wins it.
  const under = new Map<number, Footprint>();
  for (const p of feet) {
    const t = tileOf(p.x, p.y);
    if (!t) continue;
    const key = t.row * COLS + t.col;
    const had = under.get(key);
    if (!had || p.strength > had.strength) under.set(key, p);
  }
  const pattern = PATTERNS[e.floor];
  const pair = pairOf(e.bar);
  const next = pairOf(e.bar + 1);
  // The drop: every tile flashes in the bar's first colour, gone within a few frames.
  const dropAge = age(e.f, SECTION_START.drop * BAR);
  const flash = dropAge < BAR ? Math.exp(-dropAge / 5) : 0;
  const solo = SOLO_BARS.includes(e.bar);
  // Beats 2-3 of the solo bars belong to the soloist's spot: everything else calms down.
  const calm = solo && (e.beatInBar === 1 || e.beatInBar === 2) ? 0.4 : 1;

  rect(d.base, -8, FLOOR.y0, 232, FLOOR.y1 - FLOOR.y0 + 8, P.lip);
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      let l = brighter(pattern(e, pair, row, col), fill(e, next, row, col));
      const p = under.get(row * COLS + col);
      if (p) {
        // The dancer's colour wins the tile when its footstep outshines the pattern.
        const s = footstep(e, p.strength);
        if (s >= l.t) l = { c: p.color, t: s };
      }
      if (flash > l.t) l = { c: pair[0], t: flash };
      if (solo && row === SOLO_TILE.row && col === SOLO_TILE.col) l = soloTile();
      else l = { c: l.c, t: l.t * calm };
      const k = tones(l);
      tile(d.base, row, col, k.fill, k.top, k.lip);
      if (k.step > 0) {
        tile(d.emit, row, col, k.glow, k.glow, k.glow, EMIT_FILL[k.step]! + 0.3 * flash);
        const ya = ROW_Y[row]! + 1;
        const xl = Math.round(colX(col, ya + 0.5)) + 1;
        const xr = Math.round(colX(col + 1, ya + 0.5));
        rect(d.emit, xl, ya, xr - xl, 1, k.top, EMIT_TOP[k.step]!);
      }
    }
  }
  skirting(d);
}
