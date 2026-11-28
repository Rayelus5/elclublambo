import type { ElementId } from '@galaxy/sim';
import type { Graphics } from 'pixi.js';
import { jitter, stepAt } from './anomaly';

// Jumps between enemies, drawn (2026-11-28, «Rayos que se ven»; DESIGN_SYSTEM §8 quater). The owner: «el arco voltaico
// y en general los poderes que hacen saltar entre enemigos debería ser más notorio … que se note que realmente
// funciona». Every hit that jumped (the sim's hit event with fx, fy: the chain special, the shock and chain elements,
// the chain reactions and the arc's bounces) is a jagged bolt in its element's colour from where it jumped to the enemy
// it struck: a glow, its colour and a white core, one small branch, its bends jumping in steps like the anomaly's
// (stepAt, jitter). On the enemy: a spark (the fx-spark drawing, four frames), a brief broken ring and a tint of its
// colour for a few ticks. Small and local, no fills (the storm's photosensitivity caps); with reduced motion the bolt is
// straight and fades without flickering. Pure state like fx.ts: the stage draws it.

/** How long a bolt lasts (s). */
export const ZAP_LIFE = 0.14;
/** The spark's four frames play once over this long (s); the struck enemy keeps the jump's tint this long. */
export const SPARK_FRAMES = 4;
export const SPARK_LIFE = 0.2;
export const TINT_LIFE = 0.12;
/** The most bolts and sparks at once (a crowd chained by an ion ray every 0.15 s stays readable and cheap). */
export const MAX_ZAPS = 40;
export const MAX_SPARKS = 40;
/** Two jumps whose ends are this close (world units) are the same jump: the newer refreshes the one there. */
const MERGE = 6;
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
}

export interface Spark {
  x: number;
  y: number;
  color: number;
  at: number;
}

export interface Zaps {
  readonly bolts: Zap[];
  readonly sparks: Spark[];
  /** A jump from (fx, fy) to the enemy at (tx, ty), at the stage's clock `now`. */
  add(fx: number, fy: number, tx: number, ty: number, color: number, now: number): void;
  /** Drops what is over at `now`. */
  update(now: number): void;
  /** The colour an enemy at (x, y) of radius `r` shows from a jump that just struck it, or null. */
  tintAt(x: number, y: number, r: number, now: number): number | null;
}

const near = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) <= MERGE && Math.abs(ay - by) <= MERGE;

export function createZaps(): Zaps {
  const bolts: Zap[] = [];
  const sparks: Spark[] = [];
  let count = 0;
  return {
    bolts,
    sparks,
    add(fx, fy, tx, ty, color, now) {
      const same = bolts.find((b) => (near(b.x0, b.y0, fx, fy) && near(b.x1, b.y1, tx, ty)) || (near(b.x0, b.y0, tx, ty) && near(b.x1, b.y1, fx, fy)));
      if (same) {
        Object.assign(same, { x0: fx, y0: fy, x1: tx, y1: ty, color, at: now });
      } else {
        if (bolts.length >= MAX_ZAPS) bolts.shift();
        count = (count + 1) | 0;
        bolts.push({ x0: fx, y0: fy, x1: tx, y1: ty, color, at: now, seed: Math.imul(count, 2654435761) });
      }
      // One spark per struck enemy: a jump on it while its spark is still young does not start it again.
      const there = sparks.find((s) => near(s.x, s.y, tx, ty));
      if (there) {
        if (now - there.at >= SPARK_LIFE / 2) Object.assign(there, { x: tx, y: ty, color, at: now });
        return;
      }
      if (sparks.length >= MAX_SPARKS) sparks.shift();
      sparks.push({ x: tx, y: ty, color, at: now });
    },
    update(now) {
      for (let i = bolts.length - 1; i >= 0; i--) if (now - bolts[i]!.at > ZAP_LIFE) bolts.splice(i, 1);
      for (let i = sparks.length - 1; i >= 0; i--) if (now - sparks[i]!.at > SPARK_LIFE) sparks.splice(i, 1);
    },
    tintAt(x, y, r, now) {
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]!;
        const age = now - s.at;
        if (age < 0 || age > TINT_LIFE) continue;
        const dx = s.x - x;
        const dy = s.y - y;
        if (dx * dx + dy * dy <= r * r) return s.color;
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

/** The spark's frame `age` s after the jump (0–3), or −1 once it is over. */
export function sparkFrame(age: number): number {
  if (age < 0 || age > SPARK_LIFE) return -1;
  return Math.min(SPARK_FRAMES - 1, Math.floor((age / SPARK_LIFE) * SPARK_FRAMES));
}

type Pen = Pick<Graphics, 'moveTo' | 'lineTo' | 'arc' | 'stroke'>;

/** Full for its first third, then fading out; while it lives it flickers in steps (steady with reduced motion). */
function zapAlpha(age: number, step: number, reduced: boolean): number {
  const k = age / ZAP_LIFE;
  const fade = k < 0.35 ? 1 : Math.max(0, 1 - (k - 0.35) / 0.65);
  return reduced ? fade : fade * ([1, 0.72, 1, 0.86] as const)[step % 4]!;
}

/** The bolt's points (x, y pairs) from its start to its end, bending in steps (straight with reduced motion). */
function boltPoints(z: Zap, step: number, reduced: boolean): number[] {
  const dx = z.x1 - z.x0;
  const dy = z.y1 - z.y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const bends = Math.max(2, Math.min(8, Math.round(len / 10)));
  const amp = Math.min(5, len / 6);
  const out = [z.x0, z.y0];
  for (let b = 1; b < bends; b++) {
    const f = b / bends;
    // Wilder in the middle, pinned at both ends.
    const off = reduced ? 0 : jitter(z.seed, step, b) * amp * (0.45 + 0.55 * Math.sin(Math.PI * f));
    out.push(z.x0 + dx * f + nx * off, z.y0 + dy * f + ny * off);
  }
  out.push(z.x1, z.y1);
  return out;
}

function trace(g: Pen, pts: readonly number[]): Pen {
  g.moveTo(pts[0]!, pts[1]!);
  for (let k = 2; k + 1 < pts.length; k += 2) g.lineTo(pts[k]!, pts[k + 1]!);
  return g;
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
 * (crowdDim); false once it is over.
 */
export function drawZap(g: Pen, z: Zap, age: number, reduced: boolean, dim = 1): boolean {
  if (age > ZAP_LIFE) return false;
  if (age < 0) return true;
  const step = reduced ? 0 : stepAt(age);
  const a = zapAlpha(age, step, reduced) * dim;
  const pts = boltPoints(z, step, reduced);
  trace(g, pts).stroke({ width: 3, color: z.color, alpha: 0.3 * a });
  trace(g, pts).stroke({ width: 2, color: z.color, alpha: 0.9 * a });
  // In a crowd the white core dims faster than the colour: a swarm of jumps reads in its colour, a lone one white-hot.
  trace(g, pts).stroke({ width: 1, color: WHITE, alpha: 0.95 * a * dim });
  const len = Math.hypot(z.x1 - z.x0, z.y1 - z.y0);
  if (!reduced && len > 16) {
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
 * The arc's crackle as it flies: a short broken trail behind it (`angle`: where it flies, radians), `len` long, its
 * bends jumping at every `step`; straight with reduced motion.
 */
export function crackle(g: Pen, x: number, y: number, angle: number, len: number, color: number, seed: number, step: number, reduced: boolean): void {
  const bx = -Math.cos(angle);
  const by = -Math.sin(angle);
  const nx = -by;
  const ny = bx;
  const bends = 4;
  const pts = [x, y];
  for (let b = 1; b <= bends; b++) {
    const f = b / bends;
    const off = reduced || b === bends ? 0 : jitter(seed, step, b) * 2.5 * f;
    pts.push(x + bx * len * f + nx * off, y + by * len * f + ny * off);
  }
  trace(g, pts).stroke({ width: 3, color, alpha: 0.25 });
  trace(g, pts).stroke({ width: 1, color: reduced ? color : WHITE, alpha: 0.8 });
}
