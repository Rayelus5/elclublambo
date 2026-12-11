// The mirror ball made of a galaxy: a sphere of 3 px facets with 1 px grout, turning 3 times per loop, its texture
// two flat spiral galaxies on opposite sides (UV and ice, Nova and Solar), so the ball changes colour as it turns.
// Lit from the top left: a darker side, one highlight facet, glints on the beat; and the specks it throws across the
// wall (drifting left) and the floor (drifting right), the room's main light in the breakdown.

import type { Art } from './art';
import { BALL, floorPoint, WINDOW } from './layout';
import { BEAT, clamp, eighth, type Env, lerp, LOOP, mix, mod, P, phase, rand } from './loop';
import { both, disc, dot, type Draw, rect } from './px';

const TAU = Math.PI * 2;
/** Facets of about 4 px (3 px of mirror and 1 px of grout): an odd number of rows, so one runs along the equator. */
const ROWS_EVEN = Math.round((Math.PI * BALL.r) / 4);
const NROW = ROWS_EVEN % 2 ? ROWS_EVEN : ROWS_EVEN - 1;
/** Facets round the equator; rows nearer the poles have fewer. */
const NCOL = Math.round((TAU * BALL.r) / 4);
const D_LAT = Math.PI / NROW;
const rowLat = (row: number) => (row + 0.5) * D_LAT - Math.PI / 2;
const colsOf = (row: number) => Math.max(4, Math.round(NCOL * Math.cos(rowLat(row))));
const wrapPi = (a: number) => mod(a + Math.PI, TAU) - Math.PI;

// The light comes from the top left and a little in front; h is the half-way vector for the highlight.
const LIGHT = norm(-0.5, -0.55, 0.67);
const HALF = norm(LIGHT[0], LIGHT[1], LIGHT[2] + 1);
function norm(x: number, y: number, z: number): [number, number, number] {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

// ---------------------------------------------------------------------------------------------------------------
// The sphere's pixels: their screen longitude and latitude never change, only the turn does.

interface BallPx {
  x: number;
  y: number;
  lon: number;
  row: number;
}
const X0 = Math.floor(BALL.x - BALL.r);
const Y0 = Math.floor(BALL.y - BALL.r);
const SIDE = 2 * BALL.r;
let PIXELS: BallPx[] | null = null;
function ballPixels(): BallPx[] {
  if (PIXELS) return PIXELS;
  const out: BallPx[] = [];
  for (let y = Y0; y < Y0 + SIDE; y++) {
    for (let x = X0; x < X0 + SIDE; x++) {
      const nx = (x + 0.5 - BALL.x) / BALL.r;
      const ny = (y + 0.5 - BALL.y) / BALL.r;
      const q = 1 - nx * nx - ny * ny;
      if (q <= 0) continue;
      const lat = Math.asin(ny);
      out.push({ x, y, lon: Math.atan2(nx, Math.sqrt(q)), row: clamp(Math.floor((lat + Math.PI / 2) / D_LAT), 0, NROW - 1) });
    }
  }
  PIXELS = out;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The texture, by facet: two spiral galaxies on a field of dark mirror tiles.

/** Each ramp, darkest first; a texel is a ramp and a level 1..4, the shading moves it down. */
const RAMPS = {
  uv: [P.night, P.uv3, P.uv2, P.uvSoft, P.ice],
  nova: [P.night, P.nova3, P.nova2, P.nova, P.solar],
  space: [P.lip, P.panel2, P.steel, P.steel2, P.steel4],
} as const;
type Ramp = keyof typeof RAMPS;

interface Galaxy {
  lon: number;
  lat: number;
  r: number;
  spin: number;
  ramp: Ramp;
}
const GALAXIES: readonly Galaxy[] = [
  { lon: 0, lat: -0.22, r: 1.2, spin: 1, ramp: 'uv' },
  { lon: Math.PI, lat: 0.2, r: 1.2, spin: -1, ramp: 'nova' },
];

function texel(id: number, lon: number, lat: number): { ramp: Ramp; level: number } {
  for (const g of GALAXIES) {
    const du = wrapPi(lon - g.lon) * Math.cos(lat);
    const dv = (lat - g.lat) / 0.8;
    const rho = Math.hypot(du, dv) / g.r;
    if (rho >= 1) continue;
    if (rho < 0.2) return { ramp: g.ramp, level: 4 };
    if (rho < 0.36) return { ramp: g.ramp, level: 3 };
    // Two arms winding outwards.
    const arm = Math.cos(2 * g.spin * Math.atan2(dv, du) - 7 * rho);
    if (arm > 0.2) return { ramp: g.ramp, level: 3 };
    return { ramp: g.ramp, level: rho < 0.85 ? 2 : 1 };
  }
  // Plain mirror tiles, each catching a different bit of the room.
  const r = rand(id, 7);
  return { ramp: 'space', level: r < 0.12 ? 4 : r < 0.4 ? 3 : r < 0.75 ? 2 : 1 };
}

interface Facet {
  color: string;
  glow: number;
  /** Screen position of its centre and how squarely it faces us. */
  x: number;
  y: number;
  nz: number;
}

/** The turn: 3 per loop, the front moving right. */
const turnOf = (f: number) => TAU * phase(f, LOOP / 3);
/** Which galaxy faces the room: 1 for the UV one, 0 for the Nova one. */
const uvFacing = (f: number) => (1 + Math.cos(turnOf(f))) / 2;

function facet(row: number, col: number, turn: number, hiId: number, lift: number): Facet {
  const n = colsOf(row);
  const id = row * 64 + col;
  const lonBall = ((col + 0.5) * TAU) / n;
  const lat = rowLat(row);
  const lon = wrapPi(lonBall + turn);
  const cl = Math.cos(lat);
  const nx = Math.sin(lon) * cl;
  const ny = Math.sin(lat);
  const nz = Math.cos(lon) * cl;
  const x = BALL.x + BALL.r * nx;
  const y = BALL.y + BALL.r * ny;
  if (id === hiId) return { color: P.ink, glow: 1, x, y, nz };
  const t = texel(id, lonBall, lat);
  const lambert = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
  // A thin shadow crescent drops one step, never to black; the lit side and the drop's hit lift one.
  const shift = lambert < 0.12 ? -1 : lambert > 0.8 ? 1 : 0;
  const level = clamp(t.level + shift + lift, 1, 4);
  const color = RAMPS[t.ramp][level]!;
  const glow = level >= 4 ? 0.6 : level === 3 ? 0.3 : 0;
  return { color, glow, x, y, nz };
}

const facetId = (p: BallPx, turn: number) => {
  const n = colsOf(p.row);
  const col = Math.floor(mod(p.lon - turn, TAU) / (TAU / n)) % n;
  return p.row * 64 + col;
};

function sphere(d: Draw, e: Env) {
  const turn = turnOf(e.f);
  const px = ballPixels();
  const ids = new Map<number, number>();
  for (const p of px) ids.set(p.y * 256 + p.x, facetId(p, turn));
  // The highlight sits on whichever facet covers the specular point.
  const hx = Math.floor(BALL.x + BALL.r * HALF[0]);
  const hy = Math.floor(BALL.y + BALL.r * HALF[1]);
  const hiId = ids.get(hy * 256 + hx) ?? -1;
  const facets = new Map<number, Facet>();
  const facetOf = (id: number) => {
    let fc = facets.get(id);
    if (!fc) {
      fc = facet(Math.floor(id / 64), id % 64, turn, hiId, e.dropHit > 0.3 ? 1 : 0);
      facets.set(id, fc);
    }
    return fc;
  };
  for (const p of px) {
    const id = ids.get(p.y * 256 + p.x)!;
    const left = ids.get(p.y * 256 + p.x - 1);
    const up = ids.get((p.y - 1) * 256 + p.x);
    // Grout on each facet's left and top edge, and round the rim.
    const grout = left === undefined || up === undefined || left !== id || up !== id;
    if (grout) {
      dot(d.base, p.x, p.y, P.outline);
      continue;
    }
    const fc = facetOf(id);
    dot(d.base, p.x, p.y, fc.color);
    if (fc.glow > 0) dot(d.emit, p.x, p.y, fc.color, fc.glow);
  }
  // A halo in the colour of the galaxy facing us: the ball is the top half's light, and it flares on the drop.
  disc(d.emit, BALL.x, BALL.y, BALL.r + 4, mix(P.nova, P.uvSoft, uvFacing(e.f)), 0.22 + 0.4 * e.dropHit);
  return { facets: facetOf, ids: new Set(ids.values()) };
}

// ---------------------------------------------------------------------------------------------------------------
// Glints: on each beat a few front facets flash a 4-point sparkle that shrinks over half a beat.

function glints(d: Draw, e: Env, facetOf: (id: number) => Facet, ids: Set<number>) {
  const t = mod(e.f, BEAT);
  if (t >= 16) return;
  const arm = t < 4 ? 3 : t < 9 ? 2 : 1;
  const alpha = 1 - t / 18;
  const p = e.section === 'drop' ? 0.07 : e.section === 'breakdown' ? 0.045 : 0.05;
  const chance = p + 0.25 * e.dropHit;
  for (const id of ids) {
    if (rand(id, e.beat * 7 + 3) >= chance) continue;
    const fc = facetOf(id);
    if (fc.nz < 0.4) continue;
    const x = Math.floor(fc.x);
    const y = Math.floor(fc.y);
    both(d, (c) => {
      dot(c, x, y, P.ink, alpha);
      for (let k = 1; k <= arm; k++) {
        const tone = k === arm && arm > 1 ? P.ice : P.ink;
        dot(c, x + k, y, tone, alpha);
        dot(c, x - k, y, tone, alpha);
        dot(c, x, y + k, tone, alpha);
        dot(c, x, y - k, tone, alpha);
      }
    }, 1);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The chain from the truss.

function chain(d: Draw) {
  const top = 6;
  const bottom = Y0;
  for (let y = top; y < bottom; y++) rect(d.base, BALL.x - 1, y, 2, 1, (y - top) % 2 ? P.steel : P.steel3);
  rect(d.base, BALL.x - 3, bottom - 1, 6, 1, P.steel2);
  rect(d.base, BALL.x - 2, bottom, 4, 1, P.steel);
}

// ---------------------------------------------------------------------------------------------------------------
// The specks: light thrown by the facets. Those on the wall drift left two laps of the room per loop; those on the
// floor drift right, one lap at the back and two at the front. More and brighter in the breakdown, bright in the drop.

const SPECKS = 48;
const ROOM_W = 224;

/** How many specks show, how bright, how many of them are 2 px wide and how much they bloom. */
function speckSetting(e: Env): { n: number; a: number; big: number; glow: number } {
  switch (e.section) {
    case 'breakdown': {
      // Bar 14 hands the room back to the cans: the specks recede to the groove's setting by frame 0.
      const t = e.riser;
      return { n: Math.round(lerp(48, 30, t)), a: lerp(1, 0.5, t), big: lerp(0.6, 0.25, t), glow: lerp(1, 0.5, t) };
    }
    case 'drop':
      return { n: 40, a: 0.85, big: 0.4, glow: 0.8 };
    case 'build':
      return { n: 34, a: 0.55, big: 0.3, glow: 0.55 };
    default:
      return { n: 30, a: 0.5, big: 0.25, glow: 0.5 };
  }
}

function specks(d: Draw, e: Env) {
  const f = e.f;
  const { n, a, big, glow } = speckSetting(e);
  const uvFront = uvFacing(f);
  const n8 = eighth(f);
  // In the breakdown the specks are the room's light: every one at least 2 x 2 (3 x 2 on the front of the floor),
  // shrinking back one by one through bar 14.
  const bloom = e.section === 'breakdown' ? 1 - e.riser : 0;
  for (let i = 0; i < SPECKS; i++) {
    if (rand(i, 40) * SPECKS >= n) continue;
    const onFloor = rand(i, 41) < 0.42;
    const large = rand(i, 49) < big;
    const full = rand(i, 55) < bloom;
    let x: number;
    let y: number;
    let w = 1;
    let h = 1;
    if (onFloor) {
      // Across the visible floor, the front half twice as fast (perspective); stretched sideways, bigger in front.
      const v = 0.04 + rand(i, 47) * 0.92;
      const laps = v > 0.5 ? 2 : 1;
      x = -4 + Math.floor(mod(rand(i, 43) * ROOM_W + (laps * ROOM_W * f) / LOOP, ROOM_W));
      y = Math.floor(floorPoint(0.5, v).y);
      if (v > 0.4 || large) w = 2;
      if (v > 0.7 && large) h = 2;
      if (full) {
        w = v > 0.5 ? 3 : 2;
        h = 2;
      }
    } else {
      x = -4 + Math.floor(mod(rand(i, 43) * ROOM_W - (2 * ROOM_W * f) / LOOP, ROOM_W));
      y = 50 + Math.floor(rand(i, 47) * 56);
      if (large || full) {
        w = 2;
        h = 2;
      }
    }
    if (x < -4 || x > 220) continue;
    if (y < WINDOW.y1 + 2 && x >= WINDOW.x0 - 2 && x < WINDOW.x1 + 2) continue;
    // White mostly; the rest take the colour of the galaxy facing the room.
    const r = rand(i, 51);
    const uv = uvFront > rand(i, 53);
    const tone = r < 0.5 ? P.ink : r < 0.8 ? (uv ? P.ice : P.solar) : uv ? P.lilac : P.nova;
    const k = a * (0.7 + 0.3 * rand(i, n8 + 900));
    both(d, (c) => {
      if (w * h === 1) {
        dot(c, x, y, tone, k);
        return;
      }
      // A bigger speck is a soft body round a hot core, so it reads as light and not as dust.
      rect(c, x, y, w, h, tone, 0.7 * k);
      dot(c, x + Math.floor((w - 1) / 2), y, P.ink, k);
    }, glow);
  }
}

export function drawBall(d: Draw, e: Env, _art: Art) {
  specks(d, e);
  chain(d);
  const { facets, ids } = sphere(d, e);
  glints(d, e, facets, ids);
}
