import { ditherAt, disc, dotLine, dotRing, glow, line, px, type Raster, ring, sheetAt, streak } from './player-fx';
import { SPLIT_GOLD, STEEL, type Tones, VOID_DARK } from './weapon-style';

// The rest of the arsenal's looks (beta 1.2, V2; DESIGN_SYSTEM §8 quater, «Lenguaje visual de los ataques»; the demo the
// owner approved on 2026-12-09, its armas-b.js). Pure drawing on the texels with the kit (player-fx.ts): weapon-fx.ts
// keeps each shot's and area's state and calls these. The player's language throughout: ice, cyan, white and Solar gold
// tinted by the element, light that adds up, never the enemies' red. Each evolution adds one flourish over its base:
// - **Pulso láser:** a streak with a white heart; the storm's split fragments leave a gold streak.
// - **Onda de choque:** a ring with a white front and a dithered wave behind it; the collapse's wave comes back in.
// - **Lanza de plasma:** afterimages it leaves behind and a long streak; the neutron lance's rail of light.
// - **Satélites:** a trail of light along each orbit; the asteroid belt shows its whole orbit, dotted.
// - **Dron centinela:** its thruster's glow and its bolts' streaks; the swarm linked by a dotted line with a bead.
// - **Esquirlas:** a glinting trail on each; the crown's outline flashes between them.
// - **Minas:** cyan light, an arming ring, the trigger's dotted reach; the minefield leaves a frost where they go off.
// - **Disco de retorno:** afterimages and dotted motion; the reaper's life motes fly back to you (weapon-fx.ts).
// - **Bombardeo orbital:** a cyan and white sight with corner brackets closing in, then a ray falling from the sky; the
//   orbital lance's two rails close on it.
// - **Torreta:** its glow and a muzzle flash; the battery linked by a dotted perimeter.
// - **Arpón:** a chain of ice and steel links with a glint running along it; the tow harpoon's double chain.
// - **Honda:** two arcs of gravity turning around the thrown body; the catapult's brief well where it lands.
// - **Señuelo:** a projector, its cone of light and one scanline over the hologram; the legion's net of light.
// With reduced motion nothing turns, twinkles or runs along: the same drawing, still. A teammate's leave out their widest
// dithered light (a wave's band, a sight's heart, a frost's ice, a hologram's cone; a thinner, shorter ray).

const TAU = Math.PI * 2;
const WHITE = 0xffffff;
const ICE = 0xbfe3ff;
const DEEP = 0x1b318f;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (k: number) => 1 - (1 - k) ** 3;

/** Where and how a look draws this frame: the two rasters, the arena's clock, reduced motion, its owner's light. */
export interface Paint {
  under: Raster;
  over: Raster;
  clock: number;
  reduced: boolean;
  /** Its owner's light (a teammate's 70 %). */
  A: number;
  /** Your own probe's: a teammate's looks leave out their widest dithered light (fewer texels, the same reading). */
  mine: boolean;
}

/** Light at a texel when the dither lets `dens` (0–1) of them through. */
function dithered(p: Paint['over']['add'], x: number, y: number, color: number, a: number, dens: number): void {
  const qx = Math.round(x);
  const qy = Math.round(y);
  if (ditherAt(qx, qy) < dens) p.put(qx, qy, color, a);
}

/** A ring with `dens` of its texels lit (the dither decides which). */
export function ditherRing(b: Paint['over']['add'], x: number, y: number, r: number, color: number, a: number, dens: number): void {
  if (a <= 0 || dens <= 0 || r < 1) return;
  const n = Math.ceil(TAU * r);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    dithered(b, x + Math.cos(t) * r, y + Math.sin(t) * r, color, Math.min(1, a), dens);
  }
}

/** A disc with `dens` of its texels lit. */
function ditherDisc(b: Paint['over']['add'], x: number, y: number, r: number, color: number, a: number, dens: number): void {
  if (a <= 0 || dens <= 0) return;
  const cx = Math.round(x);
  const cy = Math.round(y);
  const R = Math.ceil(r);
  for (let dy = -R; dy <= R; dy++) {
    const w = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    for (let dx = -w; dx <= w; dx++) if (ditherAt(cx + dx, cy + dy) < dens) b.put(cx + dx, cy + dy, color, Math.min(1, a));
  }
}

/** A little cross of light (a shard's twinkle, a drone's muzzle pop, the storm's split): `arm` texels each way. */
export function crossLook(b: Paint['over']['add'], x: number, y: number, arm: number, color: number, a: number): void {
  px(b, x, y, WHITE, 1, a);
  for (let k = 1; k <= arm; k++) {
    const f = k === arm ? 0.55 : 0.85;
    px(b, x + k, y, color, 1, a * f);
    px(b, x - k, y, color, 1, a * f);
    px(b, x, y + k, color, 1, a * f);
    px(b, x, y - k, color, 1, a * f);
  }
}

// ---- Pulso láser / Tormenta de pulsos ----

/** A pulse: a streak with a white heart behind it, in its element's light. */
export function boltLook(p: Paint, x: number, y: number, ang: number, T: Tones, evo: boolean): void {
  streak(p.over.add, x, y, ang, evo ? 15 : 12, [T.core, T.hot, T.c, T.c, T.lo], p.A);
  glow(p.over.add, x, y, 3, T.c, 0.55 * p.A);
}

/** A pulse storm's split fragment: a short gold streak. */
export function fragmentLook(p: Paint, x: number, y: number, ang: number): void {
  streak(p.over.add, x, y, ang, 7, SPLIT_GOLD, p.A);
  glow(p.over.add, x, y, 2, SPLIT_GOLD[2], 0.45 * p.A);
}

/** A dart (a drone's bolt, a turret's bullet, a battery's split): a short streak and a small glow. */
export function dartLook(p: Paint, x: number, y: number, ang: number, T: Tones, len = 7): void {
  streak(p.over.add, x, y, ang, len, [WHITE, T.hot, T.c, T.lo], 0.85 * p.A);
  glow(p.over.add, x, y, 2, T.hot, 0.45 * p.A);
}

// ---- Onda de choque / Colapso estelar ----

/** How long a wave is drawn, and a collapse's that comes back in (seconds). */
export const WAVE_LIFE = 0.42;
export const COLLAPSE_LIFE = 0.85;

/**
 * A shock wave `age` seconds old from (x, y), out to `area`: a white front with its colour's rim, a dithered wave behind
 * it thinning inwards and twelve points twinkling on it; it fades in steps. The collapse's comes back in afterwards.
 */
export function waveLook(p: Paint, x: number, y: number, area: number, age: number, T: Tones, evo: boolean): void {
  const b = p.over.add;
  const A = p.A;
  if (age < WAVE_LIFE) {
    const k = age / WAVE_LIFE;
    const R = area * (0.22 + 0.78 * easeOut(clamp01(age / 0.32)));
    const fade = k < 0.5 ? 1 : k < 0.75 ? 0.6 : 0.3;
    if (age < 0.1) glow(b, x, y, 12, WHITE, 0.6 * (1 - age / 0.1) * A);
    const band = Math.min(p.mine ? 10 : 4, R * 0.35);
    for (let d = 2; d <= band; d++) {
      if (R - d < 2) break;
      ditherRing(b, x, y, R - d, T.c, 0.75 * fade * A, 0.55 * (1 - d / (band + 1)));
    }
    ring(b, x, y, R + 1, T.c, 0.7 * fade * A, 1);
    ring(b, x, y, R, WHITE, fade * A, 1);
    ring(b, x, y, R - 1, T.hot, 0.8 * fade * A, 1);
    for (let q = 0; q < 12; q++) {
      if (!p.reduced && Math.sin(p.clock * 30 + q * 1.7) < 0.2) continue;
      const a = (q / 12) * TAU + 0.3;
      crossLook(b, x + Math.cos(a) * R, y + Math.sin(a) * R, 1, ICE, fade * A);
    }
  }
  if (!evo || age < 0.3 || age >= COLLAPSE_LIFE) return;
  // The collapse: the wave comes back in, faster as it closes, and its heart flares as it lands.
  const k = clamp01((age - 0.3) / 0.45);
  const R = area * (1 - k * k);
  if (R > 2) {
    ring(b, x, y, R, T.hot, 0.85 * A, 1);
    dotRing(b, x, y, R + 2, WHITE, 0.6 * A, 3, p.reduced ? 0 : p.clock * 2);
  }
  if (age > 0.7) glow(b, x, y, 10, T.hot, 0.65 * (1 - (age - 0.7) / (COLLAPSE_LIFE - 0.7)) * A);
}

// ---- Lanza de plasma / Lanza de neutrones ----

/** A lance: three afterimages of itself behind it, a long streak and a glow ahead. */
export function lanceLook(p: Paint, x: number, y: number, ang: number, T: Tones): void {
  const b = p.over.add;
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  const fades = [0.45, 0.25, 0.12];
  for (let k = 0; k < 3; k++) sheetAt(b, 'lance', 0, x - ux * 8 * (k + 1), y - uy * 8 * (k + 1), 1, T.c, fades[k]! * p.A, ang);
  streak(b, x, y, ang, 34, [WHITE, T.hot, T.c, T.c, T.lo, DEEP], 0.55 * p.A);
  glow(b, x + ux * 4, y + uy * 4, 5, T.c, 0.45 * p.A);
}

/** The neutron lance's rail of light along its whole reach, `k` (0–1) through its 0.22 s: white, then its colour. */
export function railLook(p: Paint, x: number, y: number, ang: number, len: number, k: number, T: Tones): void {
  if (k >= 1) return;
  const b = p.over.add;
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  const c = k < 0.35 ? WHITE : T.c;
  for (let i = 6; i <= len; i++) {
    const f = i / len;
    dithered(b, x + ux * i, y + uy * i, c, 0.8 * p.A, (1 - f * 0.6) * (1 - k));
  }
}

/** A slash across (x, y) at `ang`, `len` texels each side, `k` (0–1) through its life: white, then its colour. */
export function slashLook(p: Paint, x: number, y: number, ang: number, len: number, k: number, color: number): void {
  if (k >= 1) return;
  const n = Math.cos(ang);
  const m = Math.sin(ang);
  line(p.over.add, x - n * len, y - m * len, x + n * len, y + m * len, k < 0.5 ? WHITE : color, (1 - k) * p.A);
}

// ---- Satélites / Cinturón de asteroides ----

/** An orb `dir` (±1) round (cx, cy): its light's trail along the orbit behind it, white to the element's, 2 wide near it. */
export function orbLook(p: Paint, cx: number, cy: number, x: number, y: number, dir: number, T: Tones): void {
  const b = p.over.add;
  const rad = Math.hypot(x - cx, y - cy);
  if (rad < 2) return;
  const t0 = Math.atan2(y - cy, x - cx);
  const span = p.reduced ? 0.45 : 0.95;
  const n = Math.ceil(rad * span);
  for (let j = 1; j <= n; j++) {
    const f = j / n;
    const a = t0 - dir * span * f;
    const qx = Math.round(cx + Math.cos(a) * rad);
    const qy = Math.round(cy + Math.sin(a) * rad);
    if (f > 0.5 && ditherAt(qx, qy) < (f - 0.5) * 2) continue;
    const c = f < 0.15 ? WHITE : f < 0.45 ? T.hot : T.lo;
    const al = (1 - f * 0.6) * p.A;
    b.put(qx, qy, c, Math.min(1, al));
    if (f < 0.3) b.put(Math.round(cx + Math.cos(a) * (rad + 1)), Math.round(cy + Math.sin(a) * (rad + 1)), c, Math.min(1, al * 0.8));
  }
  glow(b, x, y, 6, T.hot, 0.45 * p.A);
}

/** The asteroid belt: its whole orbit dotted, turning slowly. */
export function beltLook(p: Paint, cx: number, cy: number, rad: number, T: Tones): void {
  const turn = p.reduced ? 0 : p.clock * 0.3;
  for (let i = 0; i < 48; i++) {
    const a = turn + (i / 48) * TAU;
    p.over.add.put(Math.round(cx + Math.cos(a) * rad), Math.round(cy + Math.sin(a) * rad), i % 6 === 0 ? WHITE : T.c, Math.min(1, 0.32 * p.A));
  }
}

// ---- Dron centinela / Enjambre centinela ----

/** A drone's thruster glow under it. */
export function droneLook(p: Paint, x: number, y: number, T: Tones): void {
  glow(p.over.add, x, y + 3, 5, T.c, 0.5 * p.A);
}

/** A swarm or a battery linked in a loop by a dotted line, a bead of white running round it (`pts` x, y pairs). */
export function linksLook(p: Paint, pts: readonly number[], T: Tones, alpha: number, bead: boolean): void {
  const n = pts.length / 2;
  if (n < 2) return;
  const b = p.over.add;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (n === 2 && i === 1) break;
    dotLine(b, pts[i * 2]!, pts[i * 2 + 1]!, pts[j * 2]!, pts[j * 2 + 1]!, T.c, alpha * p.A, 3);
    total += Math.hypot(pts[j * 2]! - pts[i * 2]!, pts[j * 2 + 1]! - pts[i * 2 + 1]!);
  }
  if (!bead || total < 1) return;
  let d = (p.reduced ? 0.5 : (p.clock * 0.5) % 1) * total;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const seg = Math.hypot(pts[j * 2]! - pts[i * 2]!, pts[j * 2 + 1]! - pts[i * 2 + 1]!);
    if (d <= seg || i === n - 1) {
      const f = seg > 0 ? d / seg : 0;
      const bx = pts[i * 2]! + (pts[j * 2]! - pts[i * 2]!) * f;
      const by = pts[i * 2 + 1]! + (pts[j * 2 + 1]! - pts[i * 2 + 1]!) * f;
      glow(b, bx, by, 2, T.hot, 0.6 * p.A);
      px(b, bx, by, WHITE, 2, p.A);
      return;
    }
    d -= seg;
  }
}

// ---- Esquirlas / Corona de cristal ----

/** A shard's glinting trail (`hist` its last positions, x, y pairs, newest first), its glow and now and then a twinkle. */
export function shardLook(p: Paint, hist: readonly number[], T: Tones, twinkle: boolean): void {
  const b = p.over.add;
  const n = hist.length / 2;
  for (let i = 1; i < n; i++) px(b, hist[i * 2]!, hist[i * 2 + 1]!, i < 2 ? T.hot : i < 4 ? T.c : T.lo, 1, (1 - i / 7) * p.A);
  if (n === 0) return;
  glow(b, hist[0]!, hist[1]!, 3, T.c, 0.4 * p.A);
  if (twinkle) crossLook(b, hist[0]!, hist[1]!, 2, T.hot, 0.9 * p.A);
}

/** The crown's outline between its shards (`pts` x, y pairs in turn), flashing white and its colour, `k` through it. */
export function crownLook(p: Paint, pts: readonly number[], k: number, T: Tones): void {
  const n = pts.length / 2;
  if (n < 3 || k >= 1) return;
  const flip = p.reduced ? 0 : Math.floor(p.clock * 12) % 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    line(p.over.add, pts[i * 2]!, pts[i * 2 + 1]!, pts[j * 2]!, pts[j * 2 + 1]!, (i + flip) % 2 ? WHITE : T.c, 0.4 * (1 - k) * p.A);
  }
}

// ---- Minas de proximidad / Campo minado ----

/** A mine: a steady cyan light, brighter while it blinks on, a ring as it lands, its trigger's dotted reach once armed. */
export function mineLook(p: Paint, x: number, y: number, age: number, armed: boolean, trigger: number, T: Tones): void {
  const on = p.reduced || (p.clock * 2.5) % 1 < 0.5;
  glow(p.over.add, x, y - 1, 4, T.c, (on ? 0.7 : 0.3) * p.A);
  if (age < 0.25) ring(p.over.add, x, y, 2 + (age / 0.25) * 9, ICE, (1 - age / 0.25) * p.A, 1);
  if (armed && trigger > 2) dotRing(p.under.add, x, y, trigger, T.c, 0.3 * p.A, 3);
}

/** How long a minefield's frost stays (seconds). */
export const FROST_LIFE = 1.1;

/** The minefield's frost where a mine went off, `k` (0–1) through it: a dithered rim, six spokes and a faint ice. */
export function frostLook(p: Paint, x: number, y: number, r: number, k: number, T: Tones): void {
  if (k >= 1 || r < 4) return;
  const b = p.under.add;
  const a = (k < 0.5 ? 0.9 : k < 0.8 ? 0.5 : 0.22) * p.A;
  ditherRing(b, x, y, r - 0.5, T.hot, 0.7 * a, 0.8);
  ditherRing(b, x, y, r - 1.5, T.hot, 0.5 * a, 0.5);
  for (let q = 0; q < 6; q++) {
    const s = ((q + 0.25) / 6) * TAU;
    line(b, x + Math.cos(s) * r * 0.3, y + Math.sin(s) * r * 0.3, x + Math.cos(s) * (r - 2), y + Math.sin(s) * (r - 2), T.hot, 0.6 * a);
  }
  if (p.mine) ditherDisc(b, x, y, r - 2, T.c, 0.3 * a, 0.3);
}

// ---- Disco de retorno / Disco segador ----

/** A disc: three fading afterimages behind it and a dotted wake (`hist` its last positions, newest first), its glow. */
export function discLook(p: Paint, hist: readonly number[], x: number, y: number, T: Tones): void {
  const b = p.over.add;
  const n = hist.length / 2;
  const fades = [0.4, 0.22, 0.1];
  for (let i = 0; i < 3; i++) {
    const h = 2 + i * 2;
    if (h < n) sheetAt(b, 'disc', 0, hist[h * 2]!, hist[h * 2 + 1]!, 1, T.c, fades[i]! * p.A);
  }
  for (let i = 1; i < Math.min(n, 9); i++) {
    const qx = Math.round(hist[i * 2]!);
    const qy = Math.round(hist[i * 2 + 1]!);
    if (ditherAt(qx, qy) > i / 10) b.put(qx, qy, i < 3 ? T.hot : T.lo, Math.min(1, (0.6 - i * 0.05) * p.A));
  }
  glow(b, x, y, 6, T.c, 0.35 * p.A);
}

// ---- Bombardeo orbital / Lanza orbital ----

/**
 * An orbital strike's sight `k` (0–1) through its warning: a faint dithered heart, a dotted ring at its reach, a white
 * cross at its centre and four corner brackets turning in as it locks; it glows as it is about to fall.
 */
export function sightLook(p: Paint, x: number, y: number, r: number, k: number, age: number, seed: number, T: Tones): void {
  const b = p.under.add;
  const A = p.A;
  if (p.mine) ditherDisc(b, x, y, r * 0.9, T.c, 0.3 * (0.3 + 0.4 * k) * A, 0.1);
  dotRing(b, x, y, r, T.c, 0.55 * A, 2);
  const R = Math.round(r * (1.35 - 0.35 * easeOut(k)));
  const spin = p.reduced ? Math.PI / 4 : seed + age * 2.2;
  const arm = Math.max(3, Math.round(r * 0.28));
  for (let q = 0; q < 4; q++) {
    const a = spin + (q * Math.PI) / 2;
    const cx = x + Math.cos(a) * R;
    const cy = y + Math.sin(a) * R;
    line(b, cx, cy, cx + Math.cos(a + Math.PI * 0.75) * arm, cy + Math.sin(a + Math.PI * 0.75) * arm, WHITE, 0.95 * A);
    line(b, cx, cy, cx + Math.cos(a - Math.PI * 0.75) * arm, cy + Math.sin(a - Math.PI * 0.75) * arm, WHITE, 0.95 * A);
    px(b, cx, cy, T.c, 2, A);
  }
  px(b, x, y, WHITE, 1, A);
  for (const d of [1, 2]) {
    px(b, x + d, y, WHITE, 1, 0.75 * A);
    px(b, x - d, y, WHITE, 1, 0.75 * A);
    px(b, x, y + d, WHITE, 1, 0.75 * A);
    px(b, x, y - d, WHITE, 1, 0.75 * A);
  }
  if (k > 0.75) glow(b, x, y, Math.round(r * 0.5), T.c, (k - 0.75) * 2 * A);
}

/** How long the ray falls (seconds). */
export const DROP_LIFE = 0.24;

/**
 * The ray that falls onto the mark, `age` seconds in: a white core, its colour's halo and dithered edges, from 200 texels
 * up; the orbital lance's is wider and its two rails close on it as it lands.
 */
export function dropLook(p: Paint, x: number, y: number, age: number, evo: boolean, T: Tones): void {
  if (age >= DROP_LIFE) return;
  const b = p.over.add;
  const k = age / DROP_LIFE;
  const h = Math.min(1, age / 0.05);
  const half = p.mine ? (evo ? 5 : 3) : evo ? 3 : 2;
  const tall = p.mine ? 200 : 120;
  const fade = k < 0.4 ? 1 : k < 0.7 ? 0.6 : 0.25;
  const cx = Math.round(x);
  const cy = Math.round(y);
  for (let dx = -half - 2; dx <= half + 2; dx++) {
    const edge = Math.abs(dx) / (half + 2);
    const c = Math.abs(dx) <= (evo ? 1 : 0) ? WHITE : Math.abs(dx) <= half - 1 ? T.hot : T.c;
    const a = Math.min(1, (edge < 0.4 ? 1 : edge < 0.75 ? 0.6 : 0.3) * fade * p.A);
    const top = Math.round(cy - tall * h * (1 - edge * 0.2));
    const dens = edge > 0.6 ? 1 - edge * 0.6 : 1;
    for (let yy = top; yy <= cy; yy++) if (dens >= 1 || ditherAt(cx + dx, yy) < dens) b.put(cx + dx, yy, c, a);
  }
  if (evo && age < 0.08) {
    const g = 14 * (1 - age / 0.08);
    line(b, x - g - 1, y - 120, x - 1, y, WHITE, 0.6 * p.A);
    line(b, x + g + 1, y - 120, x + 1, y, WHITE, 0.6 * p.A);
  }
}

// ---- Torreta / Batería defensiva ----

/** A turret: a ring as it lands and its glow. */
export function turretLook(p: Paint, x: number, y: number, age: number, T: Tones): void {
  if (age < 0.25) ring(p.over.add, x, y + 2, 3 + (age / 0.25) * 10, ICE, (1 - age / 0.25) * p.A, 1);
  glow(p.over.add, x, y, 6, T.c, 0.22 * p.A);
}

// ---- Arpón magnético / Arpón de remolque ----

/**
 * A harpoon's chain from its probe (ox, oy) to its head (hx, hy): links of two texels, ice and steel in turn, `off`
 * texels to its side; and its glints running along it (out to the head while it flies, back while it reels).
 */
export function chainLook(p: Paint, ox: number, oy: number, hx: number, hy: number, off: number, alpha: number): void {
  const a = Math.atan2(hy - oy, hx - ox);
  const nx = Math.cos(a + Math.PI / 2) * off;
  const ny = Math.sin(a + Math.PI / 2) * off;
  const x0 = ox + nx;
  const y0 = oy + ny;
  const x1 = hx + nx;
  const y1 = hy + ny;
  const n = Math.floor(Math.hypot(x1 - x0, y1 - y0) / 3);
  for (let i = 0; i < n; i++) {
    const f = i / n;
    const f2 = (i + 0.55) / n;
    line(p.over.add, x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, x0 + (x1 - x0) * f2, y0 + (y1 - y0) * f2, i % 2 ? STEEL : ICE, alpha * p.A);
  }
}

/** The glints along a harpoon's chain (`count` of them), `age` seconds into its throw. */
export function glintsLook(p: Paint, ox: number, oy: number, hx: number, hy: number, out: boolean, age: number, count: number, T: Tones): void {
  for (let g = 0; g < count; g++) {
    let f = p.reduced ? 0.5 : ((out ? age * 3 : -age * 2.2) + g / count) % 1;
    if (f < 0) f += 1;
    const x = ox + (hx - ox) * f;
    const y = oy + (hy - oy) * f;
    glow(p.over.add, x, y, 4, T.c, 0.75 * p.A);
    px(p.over.add, x, y, WHITE, 2, p.A);
  }
}

// ---- Honda gravitatoria / Catapulta de singularidad ----

/** A thrown body of radius `r`: its gravity's glow and two arcs turning around it, white ones inside. */
export function slingLook(p: Paint, x: number, y: number, r: number, T: Tones): void {
  const b = p.over.add;
  const spin = p.reduced ? 0 : p.clock * 9;
  glow(b, x, y, r + 5, T.c, 0.4 * p.A);
  for (const off of [0, Math.PI]) {
    ring(b, x, y, r + 1, T.c, 0.95 * p.A, 2, spin + off, spin + off + 2);
    ring(b, x, y, Math.max(1, r - 1), WHITE, 0.7 * p.A, 1, spin + off + 0.6, spin + off + 1.6);
  }
}

/** The catapult's brief well of radius `r`, `k` (0–1) through it: three spiral arms of dots and a dark heart. */
export function slingWellLook(p: Paint, x: number, y: number, r: number, k: number, T: Tones): void {
  const spin = p.reduced ? 0 : -p.clock * 3.2;
  const fade = k < 0.7 ? 1 : Math.max(0, (1 - k) / 0.3);
  if (fade <= 0) return;
  for (let q = 0; q < 3; q++) {
    const a0 = spin + (q * TAU) / 3;
    for (let i = 0; i < 18; i++) {
      const f = i / 18;
      const rr = r * (1 - f * 0.85);
      const a = a0 + f * 2.2;
      px(p.under.add, x + Math.cos(a) * rr, y + Math.sin(a) * rr, f > 0.7 ? WHITE : T.c, 1, (0.3 + 0.6 * f) * fade * p.A);
    }
  }
  glow(p.under.add, x, y, 9, T.c, 0.45 * fade * p.A);
  disc(p.over.over, x, y, 2.6, VOID_DARK, fade * p.A);
  ring(p.over.add, x, y, 3.4, WHITE, 0.8 * fade * p.A, 1);
}

// ---- Señuelo holográfico / Legión de espejismos ----

/**
 * A hologram's light (its drawing is the arena's sprite): the reach of its lure dotted on the ground, the projector
 * under it, a cone of light up from it, one scanline running down it and a faint glow; `half` is half its height.
 */
export function decoyLook(p: Paint, x: number, y: number, lure: number, half: number, T: Tones): void {
  const A = p.A;
  dotRing(p.under.add, x, y, lure, T.c, 0.16 * A, 4);
  const turn = p.reduced ? 0 : p.clock * 2;
  for (let i = 0; i < 20; i++) {
    const a = (i * TAU) / 20 + turn;
    px(p.under.add, x + Math.cos(a) * 7, y + 11 + Math.sin(a) * 2, i % 5 === 0 ? WHITE : T.c, 1, 0.7 * A);
  }
  for (let yy = 0; p.mine && yy < 10; yy++) {
    const w = 2 + yy * 0.6;
    for (let xx = -Math.floor(w); xx <= w; xx++) {
      const qx = Math.round(x + xx);
      const qy = Math.round(y + 10 - yy);
      if (ditherAt(qx, qy) > 0.55 + yy * 0.04) p.over.add.put(qx, qy, T.c, Math.min(1, 0.25 * A));
    }
  }
  const ly = Math.round(y - half + ((p.reduced ? 4 : p.clock * 18) % (half * 2)));
  line(p.over.add, x - half + 3, ly, x + half - 3, ly, WHITE, 0.45 * A);
  glow(p.over.add, x, y, 10, T.c, 0.18 * A);
}

/** The legion's net: its holograms linked by dotted light, a glow running along each link (`pts` x, y pairs). */
export function netLook(p: Paint, pts: readonly number[], T: Tones): void {
  const n = pts.length / 2;
  if (n < 2) return;
  for (let i = 0; i < n; i++) {
    if (n === 2 && i === 1) break;
    const j = (i + 1) % n;
    const ax = pts[i * 2]!;
    const ay = pts[i * 2 + 1]!;
    const bx = pts[j * 2]!;
    const by = pts[j * 2 + 1]!;
    dotLine(p.over.add, ax, ay, bx, by, T.c, 0.3 * p.A, 2);
    const f = p.reduced ? 0.5 : (p.clock * 0.8 + i * 0.33) % 1;
    glow(p.over.add, ax + (bx - ax) * f, ay + (by - ay) * f, 3, T.c, 0.6 * p.A);
  }
}
