import type { ElementId } from '@galaxy/sim';
import type { Graphics } from 'pixi.js';
import { jitter, stepAt } from './anomaly';

// Jumps between enemies, drawn (2026-11-28, «Rayos que se ven»; DESIGN_SYSTEM §8 quater). The owner: «el arco voltaico
// y en general los poderes que hacen saltar entre enemigos debería ser más notorio … que se note que realmente
// funciona». Every hit that jumped (the sim's hit event with fx, fy: the chain special, the shock and chain elements,
// the chain reactions and the arc's bounces) is a jagged bolt in its element's colour from where it jumped to the enemy
// it struck: a glow, its colour and a white core, one small branch, its bends jumping in steps like the anomaly's
// (stepAt, jitter). On the enemy: a spark (the fx-spark drawing, four frames), a brief broken ring and a tint of its
// colour. Small and local, no fills (the storm's photosensitivity caps); with reduced motion the bolt is straight and
// fades without flickering. Pure state like fx.ts: the stage draws it.
//
// Then (the owner, same day: «el rebote de arco voltaico ocurre demasiado deprisa y casi no se aprecia … no sea tan
// instantánea»), render only, the sim untouched:
// - a jump that happens in one tick (an element's, a reaction's, the chain special's) grows from where it jumped to the
//   enemy over ZAP_GROW, and the spark goes off when it arrives;
// - the arc flies tethered by a bolt to the enemy it jumped from (drawTether), so its flight from one to the next is seen;
// - every bolt stays ZAP_LIFE (~0.4 s), and the enemy it struck stays electrified for ELECTRIFY_LIFE: tiny bolts across
//   its body and its tint flickering, following it as it moves.

/** How long a bolt lasts (s). */
export const ZAP_LIFE = 0.4;
/** A jump that happened in one tick grows from where it jumped to the enemy over this long (s). */
export const ZAP_GROW = 0.08;
/** The spark's four frames play once over this long (s). */
export const SPARK_FRAMES = 4;
export const SPARK_LIFE = 0.28;
/** The struck enemy shows the jump's colour in full this long (s), then flickers electrified until ELECTRIFY_LIFE. */
export const TINT_LIFE = 0.12;
export const ELECTRIFY_LIFE = 0.5;
/** The most bolts and sparks at once (a crowd chained by an ion ray every 0.15 s stays readable and cheap). */
export const MAX_ZAPS = 40;
export const MAX_SPARKS = 40;
/** Two jumps whose ends are this close (world units) are the same jump: the newer refreshes the one there. */
const MERGE = 6;
/** The arc's tether keeps only the last stretch of a long flight (world units). */
const TETHER_MAX = 130;
const WHITE = 0xf3f5ff;

export interface Zap {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: number;
  /** The stage's clock when it jumped (s). */
  at: number;
  /** Its own jitter: the same bolt bends the same way on every frame of a step. */
  seed: number;
  /** It grows from its start over ZAP_GROW (a jump in one tick); false when the arc already flew it. */
  grow?: boolean;
}

export interface Spark {
  /** Where the struck enemy is: the stage moves it with the enemy while it is electrified. */
  x: number;
  y: number;
  color: number;
  /** When it goes off (s): when its bolt arrives. */
  at: number;
  /** The struck enemy's radius (the stage sets it), for the tiny bolts across its body. */
  r: number;
  seed: number;
}

export interface Zaps {
  readonly bolts: Zap[];
  readonly sparks: Spark[];
  /**
   * A jump from (fx, fy) to the enemy at (tx, ty), at the stage's clock `now`; `grow` false when the arc already flew
   * it (its tether), so it is drawn whole and its spark goes off at once.
   */
  add(fx: number, fy: number, tx: number, ty: number, color: number, now: number, grow?: boolean): void;
  /** Drops what is over at `now`. */
  update(now: number): void;
  /** The electrified state of an enemy at (x, y) of radius `r` (the spark on it), or null. */
  zappedAt(x: number, y: number, r: number, now: number): Spark | null;
  /** The newest bolt ending within `d` of (x, y): where an arc that bounced there jumped to. */
  endNear(x: number, y: number, d: number): Zap | null;
}

const near = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) <= MERGE && Math.abs(ay - by) <= MERGE;

export function createZaps(): Zaps {
  const bolts: Zap[] = [];
  const sparks: Spark[] = [];
  let count = 0;
  return {
    bolts,
    sparks,
    add(fx, fy, tx, ty, color, now, grow = true) {
      const same = bolts.find((b) => (near(b.x0, b.y0, fx, fy) && near(b.x1, b.y1, tx, ty)) || (near(b.x0, b.y0, tx, ty) && near(b.x1, b.y1, fx, fy)));
      count = (count + 1) | 0;
      const seed = Math.imul(count, 2654435761);
      if (same) {
        // Refreshed, it does not grow again: it is already there.
        Object.assign(same, { x0: fx, y0: fy, x1: tx, y1: ty, color, at: now, grow: false });
      } else {
        if (bolts.length >= MAX_ZAPS) bolts.shift();
        bolts.push({ x0: fx, y0: fy, x1: tx, y1: ty, color, at: now, seed, grow });
      }
      const goes = now + (grow && !same ? ZAP_GROW : 0);
      // One spark per struck enemy: a jump on it while its spark is still young does not start it again.
      const there = sparks.find((s) => near(s.x, s.y, tx, ty));
      if (there) {
        if (now - there.at >= SPARK_LIFE / 2) Object.assign(there, { x: tx, y: ty, color, at: goes });
        return;
      }
      if (sparks.length >= MAX_SPARKS) sparks.shift();
      sparks.push({ x: tx, y: ty, color, at: goes, r: 6, seed });
    },
    update(now) {
      for (let i = bolts.length - 1; i >= 0; i--) if (now - bolts[i]!.at > ZAP_LIFE) bolts.splice(i, 1);
      for (let i = sparks.length - 1; i >= 0; i--) if (now - sparks[i]!.at > ELECTRIFY_LIFE) sparks.splice(i, 1);
    },
    zappedAt(x, y, r, now) {
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]!;
        const age = now - s.at;
        if (age < 0 || age > ELECTRIFY_LIFE) continue;
        const dx = s.x - x;
        const dy = s.y - y;
        if (dx * dx + dy * dy <= r * r) return s;
      }
      return null;
    },
    endNear(x, y, d) {
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i]!;
        if (Math.abs(b.x1 - x) <= d && Math.abs(b.y1 - y) <= d) return b;
      }
      return null;
    },
  };
}

/**
 * A jump's colour: its element's (fe: the shock's lilac, the chain's cyan for the element and the chain reactions), else
 * the hit's own, else the arc's lilac (the shock's), all from the colour-vision palette.
 */
export function zapColor(element: Record<string, number>, hit: { element: ElementId | null; fe?: ElementId }): number {
  const shock = element['shock'] ?? 0xb39dff;
  const id = hit.fe ?? hit.element;
  return (id ? element[id] : undefined) ?? shock;
}

/** The spark's frame `age` s after it went off (0–3), or −1 before it or once it is over. */
export function sparkFrame(age: number): number {
  if (age < 0 || age > SPARK_LIFE) return -1;
  return Math.min(SPARK_FRAMES - 1, Math.floor((age / SPARK_LIFE) * SPARK_FRAMES));
}

/**
 * How much of the jump's colour a struck enemy shows `age` s after its spark went off, 0–1: all of it for TINT_LIFE,
 * then flickering in steps as it fades (steadily with reduced motion), nothing after ELECTRIFY_LIFE.
 */
export function zapTint(age: number, reduced: boolean): number {
  if (age < 0 || age > ELECTRIFY_LIFE) return 0;
  if (age < TINT_LIFE) return 1;
  const fade = 1 - (age - TINT_LIFE) / (ELECTRIFY_LIFE - TINT_LIFE);
  return reduced ? 0.7 * fade : fade * ([0.85, 0.35, 0.7, 0.2] as const)[stepAt(age) % 4]!;
}

/** `a` toward `b` by `k` (0–1), channel by channel (0xrrggbb). */
export function mixColor(a: number, b: number, k: number): number {
  const ch = (shift: number) => {
    const va = (a >> shift) & 255;
    const vb = (b >> shift) & 255;
    return Math.round(va + (vb - va) * k) << shift;
  };
  return ch(16) | ch(8) | ch(0);
}

type Pen = Pick<Graphics, 'moveTo' | 'lineTo' | 'arc' | 'stroke'>;

/** Full for its first third, then fading out; while it lives it flickers in steps (steady with reduced motion). */
function zapAlpha(age: number, step: number, reduced: boolean): number {
  const k = age / ZAP_LIFE;
  const fade = k < 0.3 ? 1 : Math.max(0, 1 - (k - 0.3) / 0.7);
  return reduced ? fade : fade * ([1, 0.72, 1, 0.86] as const)[step % 4]!;
}

/** A bolt's points (x, y pairs) from (x0, y0) to (x1, y1), bending in steps (straight with reduced motion). */
function boltPoints(x0: number, y0: number, x1: number, y1: number, seed: number, step: number, reduced: boolean): number[] {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const bends = Math.max(2, Math.min(10, Math.round(len / 10)));
  const amp = Math.min(5, len / 6);
  const out = [x0, y0];
  for (let b = 1; b < bends; b++) {
    const f = b / bends;
    // Wilder in the middle, pinned at both ends.
    const off = reduced ? 0 : jitter(seed, step, b) * amp * (0.45 + 0.55 * Math.sin(Math.PI * f));
    out.push(x0 + dx * f + nx * off, y0 + dy * f + ny * off);
  }
  out.push(x1, y1);
  return out;
}

/** The polyline `pts` cut at fraction `f` (0–1) of its length. */
function cut(pts: readonly number[], f: number): number[] {
  if (f >= 1) return [...pts];
  let total = 0;
  for (let k = 2; k + 1 < pts.length; k += 2) total += Math.hypot(pts[k]! - pts[k - 2]!, pts[k + 1]! - pts[k - 1]!);
  let left = total * Math.max(0, f);
  const out = [pts[0]!, pts[1]!];
  for (let k = 2; k + 1 < pts.length; k += 2) {
    const seg = Math.hypot(pts[k]! - pts[k - 2]!, pts[k + 1]! - pts[k - 1]!);
    if (seg >= left) {
      const t = seg > 0 ? left / seg : 0;
      out.push(pts[k - 2]! + (pts[k]! - pts[k - 2]!) * t, pts[k - 1]! + (pts[k + 1]! - pts[k - 1]!) * t);
      return out;
    }
    left -= seg;
    out.push(pts[k]!, pts[k + 1]!);
  }
  return out;
}

function trace(g: Pen, pts: readonly number[]): Pen {
  g.moveTo(pts[0]!, pts[1]!);
  for (let k = 2; k + 1 < pts.length; k += 2) g.lineTo(pts[k]!, pts[k + 1]!);
  return g;
}

/** A bolt's three strokes: its glow, its colour and its white core (`dim` dims the core faster in a crowd). */
function strokeBolt(g: Pen, pts: readonly number[], color: number, a: number, dim: number): void {
  trace(g, pts).stroke({ width: 3, color, alpha: 0.3 * a });
  trace(g, pts).stroke({ width: 2, color, alpha: 0.9 * a });
  trace(g, pts).stroke({ width: 1, color: WHITE, alpha: 0.95 * a * dim });
}

/**
 * How bright each bolt is drawn with `n` alive: a lone jump at full light, a crowd dimmer (a chained swarm stays
 * readable instead of covering the field in light).
 */
export function crowdDim(n: number): number {
  return Math.min(1, Math.sqrt(14 / Math.max(1, n)));
}

/**
 * Draws one bolt at `age` (s) on `g`: its glow, its colour, a white core and a small branch, at `dim` of its light
 * (crowdDim); a growing one reaches the enemy at ZAP_GROW. False once it is over.
 */
export function drawZap(g: Pen, z: Zap, age: number, reduced: boolean, dim = 1): boolean {
  if (age > ZAP_LIFE) return false;
  if (age < 0) return true;
  const step = reduced ? 0 : stepAt(age);
  const a = zapAlpha(age, step, reduced) * dim;
  const whole = boltPoints(z.x0, z.y0, z.x1, z.y1, z.seed, step, reduced);
  const growing = z.grow === true && age < ZAP_GROW;
  const pts = growing ? cut(whole, age / ZAP_GROW) : whole;
  if (pts.length < 4) return true;
  strokeBolt(g, pts, z.color, a, dim);
  const len = Math.hypot(z.x1 - z.x0, z.y1 - z.y0);
  if (!reduced && !growing && len > 16) {
    // A small fork off a middle bend, to one side or the other, two segments long.
    const n = pts.length / 2;
    const b = Math.max(1, Math.min(n - 2, Math.floor(n / 2) + (jitter(z.seed, step, 30) > 0 ? 0 : -1)));
    const bx = pts[b * 2]!;
    const by = pts[b * 2 + 1]!;
    const dir = Math.atan2(z.y1 - z.y0, z.x1 - z.x0) + (jitter(z.seed, step, 31) > 0 ? 0.7 : -0.7);
    const reach = Math.min(10, len * 0.22);
    const kink = dir + jitter(z.seed, step, 32) * 0.5;
    const mx = bx + Math.cos(dir) * reach * 0.55;
    const my = by + Math.sin(dir) * reach * 0.55;
    g.moveTo(bx, by).lineTo(mx, my).lineTo(mx + Math.cos(kink) * reach * 0.45, my + Math.sin(kink) * reach * 0.45).stroke({ width: 1, color: z.color, alpha: 0.85 * a });
  }
  return true;
}

/** The brief electric ring round a struck enemy: four broken arcs that grow and fade, turning in steps. */
export function drawZapRing(g: Pen, s: Spark, age: number, reduced: boolean): void {
  const life = SPARK_LIFE * 0.6;
  if (age < 0 || age > life) return;
  const k = age / life;
  const r = 4 + 8 * (1 - (1 - k) * (1 - k));
  const turn = reduced ? 0 : stepAt(age) * 0.7;
  for (let q = 0; q < 4; q++) {
    const a0 = turn + (q * Math.PI) / 2;
    g.moveTo(s.x + Math.cos(a0) * r, s.y + Math.sin(a0) * r)
      .arc(s.x, s.y, r, a0, a0 + Math.PI / 2 - 0.55)
      .stroke({ width: 1, color: q % 2 ? WHITE : s.color, alpha: 0.8 * (1 - k) });
  }
}

/**
 * A struck enemy, electrified (`age` s after its spark went off, until ELECTRIFY_LIFE): two tiny bolts across its body
 * that jump to new places at every step and fade. None with reduced motion (its tint fades steadily instead).
 */
export function drawElectrified(g: Pen, s: Spark, age: number, reduced: boolean): void {
  if (reduced || age < 0 || age > ELECTRIFY_LIFE) return;
  const step = stepAt(age);
  const fade = 1 - age / ELECTRIFY_LIFE;
  const r = Math.max(3, s.r);
  for (let q = 0; q < 2; q++) {
    const a = (jitter(s.seed, step, 40 + q) + 1) * Math.PI;
    const ex = Math.cos(a) * r;
    const ey = Math.sin(a) * r;
    // From one side of its body to the other, bent once off its middle.
    const bend = jitter(s.seed, step, 50 + q) * r * 0.45;
    const mx = s.x + (-ey / r) * bend;
    const my = s.y + (ex / r) * bend;
    g.moveTo(s.x + ex, s.y + ey)
      .lineTo(mx, my)
      .lineTo(s.x - ex * 0.8, s.y - ey * 0.8)
      .stroke({ width: 1, color: q === 0 ? WHITE : s.color, alpha: 0.85 * fade });
  }
}

/**
 * The arc in flight, tethered by a bolt to where it jumped from (x0, y0: the enemy it last struck, or the probe that
 * fired it) up to where it is (x1, y1), its bends jumping at every `step`; only the last TETHER_MAX of a long flight;
 * straight with reduced motion.
 */
export function drawTether(g: Pen, x0: number, y0: number, x1: number, y1: number, color: number, seed: number, step: number, reduced: boolean): void {
  let sx = x0;
  let sy = y0;
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 1) return;
  if (len > TETHER_MAX) {
    sx = x1 + ((x0 - x1) / len) * TETHER_MAX;
    sy = y1 + ((y0 - y1) / len) * TETHER_MAX;
  }
  const pts = boltPoints(sx, sy, x1, y1, seed, step, reduced);
  strokeBolt(g, pts, color, reduced ? 0.9 : ([1, 0.78, 1, 0.88] as const)[step % 4]!, 1);
}
