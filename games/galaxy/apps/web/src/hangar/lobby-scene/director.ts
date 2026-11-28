// The lobby's director (2026-11-28): what happens in the backdrop and when, as a seeded sequence of plans the scene
// plays. Pure, so its variety rules are tested: never the same kind of moment twice in a row; fleets of DIFFERENT
// probes (the player's, in their skins, mixed with the rest of the fleet), never the same group twice in a row,
// spaced so no ship overlaps another (at least its width plus 6 px, at whole scales), flying both ways at three
// depths; far convoys of engine lights, ships dropping out of warp, comets, and the biome's own flashes.

/** A small, fast, seeded generator (mulberry32): the same seed gives the same lobby. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seed from a text (a sector's id and the visit): FNV-1a. */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export type Depth = 'far' | 'mid' | 'near';

export interface FleetShip {
  sprite: string;
  /** Place in the formation (art px from the leader, whole numbers); `ox` grows toward the front. */
  ox: number;
  oy: number;
  /** Whole scale: 1, or 2 for a ship passing close. */
  scale: 1 | 2;
  /** Its own beat: a touch of speed and bob so the formation breathes. */
  drift: number;
  phase: number;
}
export interface FleetPlan {
  kind: 'fleet';
  depth: Depth;
  formation: 'v' | 'line' | 'escort';
  dir: 1 | -1;
  /** Height in its depth's band, 0..1. */
  y: number;
  /** Art px per second. */
  speed: number;
  ships: FleetShip[];
}
export interface ConvoyPlan {
  kind: 'convoy';
  dir: 1 | -1;
  y: number;
  speed: number;
  count: number;
}
export interface WarpPlan {
  kind: 'warp';
  sprite: string;
  x: number;
  y: number;
}
export interface CometPlan {
  kind: 'comet';
  x: number;
  y: number;
  /** Going down-left or down-right. */
  dir: 1 | -1;
}
export interface FlashPlan {
  kind: 'flash';
  x: number;
  y: number;
}
export type Plan = FleetPlan | ConvoyPlan | WarpPlan | CometPlan | FlashPlan;

export interface DirectorOptions {
  seed: number;
  /** The player's probes, as drawn (their skins). */
  probes: readonly string[];
  /** Every probe of the fleet (base drawings). */
  pool: readonly string[];
  /** A drawing's width in art px. */
  width: (sprite: string) => number;
  /** Whether the biome has its lightning (or its own flash). */
  flash: boolean;
}

const KINDS: { kind: Plan['kind']; weight: number }[] = [
  { kind: 'fleet', weight: 0.4 },
  { kind: 'convoy', weight: 0.16 },
  { kind: 'warp', weight: 0.14 },
  { kind: 'comet', weight: 0.16 },
  { kind: 'flash', weight: 0.14 },
];

export function createDirector(o: DirectorOptions): { next(): { wait: number; plan: Plan } } {
  const r = rng(o.seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length) % xs.length]!;
  const between = (a: number, b: number) => a + r() * (b - a);
  const everyone = [...new Set([...o.probes, ...o.pool])];
  let last: Plan['kind'] | null = null;
  let lastGroup = '';

  function kind(): Plan['kind'] {
    const open = KINDS.filter((k) => k.kind !== last && (k.kind !== 'flash' || o.flash));
    const total = open.reduce((s, k) => s + k.weight, 0);
    let x = r() * total;
    for (const k of open) {
      x -= k.weight;
      if (x <= 0) return k.kind;
    }
    return open[open.length - 1]!.kind;
  }

  function crew(n: number): string[] {
    for (let tries = 0; tries < 6; tries++) {
      const out: string[] = [];
      // Most fleets carry one of the player's probes (in its skin), leading.
      if (o.probes.length && r() < 0.8) out.push(pick(o.probes));
      const rest = everyone.filter((s) => !out.includes(s));
      while (out.length < n && rest.length) out.push(rest.splice(Math.floor(r() * rest.length), 1)[0]!);
      const group = out.join();
      if (group !== lastGroup || tries === 5) {
        lastGroup = group;
        return out;
      }
    }
    return [];
  }

  function fleet(): FleetPlan {
    const depth: Depth = r() < 0.34 ? 'far' : r() < 0.72 ? 'mid' : 'near';
    const formation: FleetPlan['formation'] = depth === 'near' ? (r() < 0.6 ? 'escort' : 'line') : r() < 0.6 ? 'v' : 'line';
    const size = depth === 'near' ? (formation === 'escort' ? 3 : 2) : Math.floor(between(3, depth === 'far' ? 7 : 6));
    const sprites = crew(Math.min(size, everyone.length));
    const scaleOf = (i: number): 1 | 2 => (depth === 'near' && (formation === 'line' || i === 0) ? 2 : 1);
    const maxScale = Math.max(...sprites.map((_, i) => scaleOf(i)));
    const gap = (Math.max(...sprites.map(o.width)) + 6) * maxScale;
    const ships: FleetShip[] = sprites.map((sprite, i) => {
      let ox = 0;
      let oy = 0;
      if (formation === 'line') {
        ox = -i * gap;
        oy = 0;
      } else if (formation === 'v') {
        const rank = Math.ceil(i / 2);
        const side = i % 2 === 1 ? -1 : 1;
        ox = -rank * gap;
        oy = Math.round(side * rank * gap * 0.6);
      } else {
        // An escort: the big ship leads, two small ones ride behind on each flank.
        ox = i === 0 ? 0 : -gap;
        oy = i === 0 ? 0 : (i === 1 ? -1 : 1) * Math.round(gap * 0.8);
      }
      return { sprite, ox: Math.round(ox), oy, scale: scaleOf(i), drift: between(0.97, 1.03), phase: between(0, Math.PI * 2) };
    });
    const speed = depth === 'far' ? between(9, 15) : depth === 'mid' ? between(20, 32) : between(46, 64);
    return { kind: 'fleet', depth, formation, dir: r() < 0.5 ? 1 : -1, y: between(0.1, 0.9), speed, ships };
  }

  function plan(k: Plan['kind']): Plan {
    switch (k) {
      case 'fleet':
        return fleet();
      case 'convoy':
        return { kind: 'convoy', dir: r() < 0.5 ? 1 : -1, y: between(0.05, 0.95), speed: between(5, 9), count: Math.floor(between(5, 10)) };
      case 'warp':
        return { kind: 'warp', sprite: pick(everyone), x: between(0.15, 0.85), y: between(0.15, 0.85) };
      case 'comet':
        return { kind: 'comet', x: between(0.2, 0.9), y: between(0, 0.3), dir: r() < 0.5 ? 1 : -1 };
      case 'flash':
        return { kind: 'flash', x: between(0.05, 0.95), y: between(0.05, 0.95) };
    }
  }

  return {
    next() {
      const k = kind();
      last = k;
      const p = plan(k);
      const wait = k === 'fleet' ? between(3.2, 6) : k === 'flash' ? between(1.5, 3.5) : between(2, 4.5);
      return { wait, plan: p };
    },
  };
}
