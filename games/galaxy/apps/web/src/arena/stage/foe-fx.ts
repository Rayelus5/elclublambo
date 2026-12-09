import { type Brush, px, ring } from './player-fx';

// The enemies' blasts (beta 1.2, V2; DESIGN_SYSTEM §8 quater, «Lenguaje visual de los ataques»; the demo the owner
// approved on 2026-12-09, its lenguaje.js): what is the enemy's is flat. A Core's mine or a volatile going off is one ring
// in the palette's danger colour growing out to its reach and a few square texels of danger and bad flying off: no
// flash, no glow, no shake. The player's blasts glow (player-fx.ts); the enemy's never do, so the two never mix up.
// Under protan and deutan the palette's own danger and bad (the arena hands them in). Reduced motion: half the texels.

/** How long a blast's ring lasts (seconds). */
export const FOE_BLAST_LIFE = 0.42;
/** At most this many rings and texels at once (the oldest go first). */
const RINGS_MAX = 24;
const BITS_MAX = 160;

interface FoeRing {
  x: number;
  y: number;
  R: number;
  age: number;
  c: number;
}
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  c: number;
  s: number;
}

export interface FoeFx {
  /** An enemy blast at (x, y) of reach `R`, in the palette's `danger` with some of its `bad`. */
  blast(x: number, y: number, R: number, danger: number, bad: number): void;
  /** Moves them on by `dt` seconds and draws them flat (`b` the over brush: matter, not light). */
  frame(dt: number, b: Brush): void;
  setReduced(on: boolean): void;
  /** Rings and texels alive now (tests). */
  readonly rings: number;
  readonly bits: number;
  clear(): void;
}

/** The enemies' flat blasts for one arena (`seed` for their texels' own sequence, never Math.random). */
export function createFoeFx(opts: { reduced: boolean; seed?: number }): FoeFx {
  let reduced = opts.reduced;
  let seed = (opts.seed ?? 0xf0e) & 0x7fffffff || 1;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x80000000;
  };
  const rings: FoeRing[] = [];
  const bits: Bit[] = [];
  return {
    blast(x, y, R, danger, bad) {
      if (rings.length >= RINGS_MAX) rings.shift();
      rings.push({ x: Math.round(x), y: Math.round(y), R, age: 0, c: danger });
      const n = reduced ? 5 : 10;
      for (let i = 0; i < n; i++) {
        if (bits.length >= BITS_MAX) bits.shift();
        const a = (i / n) * Math.PI * 2 + rnd() * 0.5;
        const v = 60 + rnd() * 60;
        bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.32 + rnd() * 0.18, c: i % 3 ? danger : bad, s: i % 2 ? 2 : 1 });
      }
    },
    frame(dt, b) {
      for (let i = rings.length - 1; i >= 0; i--) {
        const g = rings[i]!;
        g.age += dt;
        if (g.age >= FOE_BLAST_LIFE) {
          rings.splice(i, 1);
          continue;
        }
        const k = g.age / FOE_BLAST_LIFE;
        const e = Math.min(1, g.age / 0.22);
        const r = g.R * (0.45 + 0.55 * (1 - (1 - e) ** 3));
        ring(b, g.x, g.y, r, g.c, k < 0.65 ? 1 : k < 0.85 ? 0.6 : 0.3, k < 0.45 ? 2 : 1);
      }
      const drag = Math.exp(-5 * dt);
      for (let i = bits.length - 1; i >= 0; i--) {
        const q = bits[i]!;
        q.age += dt;
        if (q.age >= q.life) {
          bits[i] = bits[bits.length - 1]!;
          bits.pop();
          continue;
        }
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.vx *= drag;
        q.vy *= drag;
        px(b, q.x, q.y, q.c, q.s, q.age / q.life < 0.6 ? 1 : 0.5);
      }
    },
    setReduced(on) {
      reduced = on;
    },
    get rings() {
      return rings.length;
    },
    get bits() {
      return bits.length;
    },
    clear() {
      rings.length = 0;
      bits.length = 0;
    },
  };
}
