import { ANGLE_STEPS, AREA, type Content, ELEMENT_IDS, SHOT, type Sim, type WeaponDef } from '@galaxy/sim';
import type { ColorVisionMode } from '../../a11y/color-vision';
import { createPlayerFx, ditherAt, disc, glow, line, MATE, MINE, type PathPoint, PLAYER_FX_BUDGET, px, type Raster, reticle, ribbon, ring, heat, type Stroke, track, type Track, type Who } from './player-fx';
import { BOLIDE_RAMP, type BlastSize, FLAME, MICRO_RAMP, LENS, SMOKE, STREAK_RAMP, type Tones, tonesOf, VOID_DARK, VOID_DEEP, weaponStyleOf, type WeaponStyle } from './weapon-style';

// The player's weapons on screen (beta 1.2, V1; DESIGN_SYSTEM §8 quater, «Lenguaje visual de los ataques»; the demo
// the owner approved on 2026-12-09, its armas.js): the arena resolves each shot's and area's weapon
// (`sim.probes[owner].weapons[srcIdx]`), takes its style (weapon-style.ts) and draws its look with the kit
// (player-fx.ts) into two layers of texels: one on the floor, under the fauna, and one over the fauna and the beams,
// under the shots and the probes. Only drawing: the simulation never learns of it.
// - **Pozo / Horizonte** (`well`): a dark heart in a bright photon ring, an accretion disc of the element's light with
//   motes spiralling in, thin streaks on the enemies it pulls; it collapses with a small pop.
// - **Estela iónica / de plasma** (`ribbon`): a ribbon of light along its puddles, crackling, motes (embers in plasma)
//   rising off it, fading at its tail.
// - **Mortero** (`mortar`): a bolide with a trail of sparks, the player's reticle turning over where it lands, bomblets
//   that hop out glowing with short fuses.
// - **Misiles** (`missile`): a cyan nose, an exhaust from gold flame to grey smoke, a soft glow; split micro-missiles
//   with thin trails.
// - **Every player blast** (AREA.blast: missiles, mines, mortars, bomblets, strikes, decoys…) is the kit's shared one;
//   every orbital strike's warning, the player's reticle.
// A teammate's effects at half the particles and 70 % of the light; with reduced motion, half the particles, shorter
// trails, nothing that wobbles, flickers or shakes.
// Off screen (the frame's `view`) the wells, ribbons, reticles, bomblets and blasts are not drawn at all: four probes
// with every evolution stay within a frame (arena-armas.browser.test.ts measures it).

const TAU = Math.PI * 2;
const STEP_RAD = TAU / ANGLE_STEPS;
/** The channels of a thing's emitters (the kit keeps one count per thing and channel). */
const CH = { well: 0, crackle: 1, rise: 2, fuse: 3, sparks: 4, puffs: 5 } as const;
const emitKey = (base: number, ch: number) => base * 8 + ch;
const WHITE = 0xffffff;
const ICE = 0xbfe3ff;
const CYAN = 0x6fe3ff;
const DEEP = 0x3a58e0;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const easeBack = (k: number) => {
  const c = 1.70158;
  return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2;
};

/** What one frame of the arena hands the weapons' looks. */
export interface WeaponFxFrame {
  sim: Sim;
  /** Between the last two ticks (0–1). */
  alpha: number;
  /** The arena's clock (seconds) and this frame's share of it. */
  clock: number;
  dt: number;
  /** The run advances (not paused on a card or a menu): only then do effects spawn. */
  live: boolean;
  /** My own probe: its effects first and at full light; the others' are a teammate's. */
  me: number;
  /** The floor's texels (under the fauna) and the light's (over the fauna, under the shots). */
  under: Raster;
  over: Raster;
  /** The world on screen (its centre and size): what lies beyond it is not drawn. Everything, without it. */
  view?: { x: number; y: number; w: number; h: number };
}

export interface WeaponFx {
  /** Draws every player weapon's look this frame (call once per frame, before the areas and the shots). */
  frame(f: WeaponFxFrame): void;
  /** Whether area slot `i` was drawn here this frame (the arena skips its older drawing). */
  ownsArea(i: number): boolean;
  /** Whether shot slot `i` was drawn whole here this frame (the arena hides its sprite). */
  ownsShot(i: number): boolean;
  /** A missile's weave across its course this frame (world units, to its left), 0 if none. */
  weave(i: number): number;
  setReduced(on: boolean): void;
  setColorVision(mode: ColorVisionMode): void;
  /** Particles alive now, and their budget (tests). */
  readonly particles: number;
  readonly budget: number;
  clear(): void;
}

interface AreaState {
  seen: number;
  born: number;
  ttl0: number;
  x: number;
  y: number;
  r: number;
  kind: number;
  owner: number;
  srcIdx: number;
  style: WeaponStyle | null;
  who: Who;
  /** A bomblet's hop: where it flies out from. */
  ox: number;
  oy: number;
  /** A well's motes alive. */
  motes: { n: number };
}

interface ShotState {
  seen: number;
  born: number;
  kind: number;
  owner: number;
  srcIdx: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  ttl: number;
  style: WeaponStyle | null;
  who: Who;
  track: Track | null;
  id: number;
}

interface TrailPool {
  x: number;
  y: number;
  u: number;
  age: number;
  r: number;
}

interface TrailGroup {
  owner: number;
  srcIdx: number;
  style: WeaponStyle;
  who: Who;
  pools: TrailPool[];
  /** Some puddle of it is on screen. */
  shown: boolean;
}

/** Where a mortar's shell landed lately (its bomblets hop out from there). */
interface Landing {
  owner: number;
  srcIdx: number;
  x: number;
  y: number;
  at: number;
}

const CYAN_TONES = tonesOf(null, 'none');

/** A Catmull–Rom pass through `pts` (u carried along): a smooth ribbon out of puddles dropped far apart. */
export function smoothPath(pts: readonly PathPoint[], every = 4): PathPoint[] {
  if (pts.length < 3) return [...pts];
  const out: PathPoint[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    const n = Math.max(1, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / every));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const c = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (-a + d) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (-a + 3 * b - 3 * d + e) * t3);
      out.push({ x: c(p0.x, p1.x, p2.x, p3.x), y: c(p0.y, p1.y, p2.y, p3.y), u: p1.u + (p2.u - p1.u) * t });
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** The weapons' looks for one arena (`content` for the weapons' definitions). */
export function createWeaponFx(opts: { reduced: boolean; colorVision?: ColorVisionMode; budget?: number; seed?: number; shake?: (amount: number) => void }): WeaponFx {
  let reduced = opts.reduced;
  let mode: ColorVisionMode = opts.colorVision ?? 'none';
  const sys = createPlayerFx({ budget: opts.budget ?? PLAYER_FX_BUDGET, seed: opts.seed ?? 0x5eed, shake: opts.shake });
  sys.setReduced(reduced);
  const areaStates = new Map<number, AreaState>();
  const shotStates = new Map<number, ShotState>();
  let areaOwn = new Uint8Array(256);
  let shotOwn = new Uint8Array(256);
  let weaves = new Float32Array(256);
  const landings: Landing[] = [];
  let frameNo = 0;
  let defsOf: Content | null = null;
  const defs = new Map<string, WeaponDef>();
  const styles = new Map<string, WeaponStyle>();

  const def = (sim: Sim, id: string) => {
    if (defsOf !== sim.content) {
      defsOf = sim.content;
      defs.clear();
      for (const w of sim.content.weapons) defs.set(w.id, w);
    }
    return defs.get(id);
  };
  /** The style of the weapon behind a shot or an area (srcKind 0: a weapon), with the element it carries. */
  const styleOf = (sim: Sim, owner: number, srcKind: number, srcIdx: number, code: number): WeaponStyle | null => {
    if (srcKind !== 0) return null;
    const w = sim.probes[owner]?.weapons[srcIdx];
    const d = w ? def(sim, w.id) : undefined;
    if (!d) return null;
    const el = code > 0 ? (ELEMENT_IDS[code - 1] ?? null) : (d.element ?? null);
    const key = `${d.id}|${el ?? ''}`;
    let s = styles.get(key);
    if (!s) {
      s = weaponStyleOf(d, !!d.evolution, el, mode);
      styles.set(key, s);
    }
    return s;
  };
  /** The area of a weapon's current level for its probe (a mortar's shell blast against its bomblets'). */
  const fullArea = (sim: Sim, owner: number, srcIdx: number) => {
    const p = sim.probes[owner];
    const w = p?.weapons[srcIdx];
    const d = w ? def(sim, w.id) : undefined;
    if (!p || !w || !d || d.levels.length === 0) return 0;
    return d.levels[Math.min(d.levels.length, Math.max(1, w.level)) - 1]!.area * p.stats.area;
  };
  const countOf = (sim: Sim, owner: number, srcIdx: number) => {
    const w = sim.probes[owner]?.weapons[srcIdx];
    const d = w ? def(sim, w.id) : undefined;
    if (!w || !d || d.levels.length === 0) return 1;
    return Math.max(1, d.levels[Math.min(d.levels.length, Math.max(1, w.level)) - 1]!.count);
  };
  const tonesFor = (s: WeaponStyle | null): Tones => s?.tones ?? CYAN_TONES;

  // ---- Pozo gravitatorio / Horizonte de sucesos ----

  function drawWell(f: WeaponFxFrame, key: number, st: AreaState, ttl: number): void {
    const { under, over, clock } = f;
    const s = st.style!;
    const T = s.tones;
    const evo = s.evolved;
    const A = st.who.alpha;
    const x = st.x;
    const y = st.y;
    const r = st.r;
    const life = st.ttl0 / 60;
    const age = (st.ttl0 - ttl) / 60;
    const open = reduced ? 1 : easeBack(clamp01(age / 0.4));
    const close = clamp01((life - age) / 0.3);
    const R = r * Math.max(0, open * (0.4 + 0.6 * close));
    const core = Math.max(4, r * 0.13) * (0.6 + 0.4 * close);
    const spin = reduced ? 0 : -clock * (evo ? 1.5 : 2.1);
    // Its reach: the floor sinks (a dark dither) inside a faint rim with six arcs turning.
    disc(under.over, x, y, R, VOID_DARK, 0.34 * A);
    ring(under.add, x, y, R, T.lo, 0.7 * A, 1);
    for (let q = 0; q < 6; q++) {
      const a0 = spin * 0.35 + (q * TAU) / 6;
      ring(under.add, x, y, R, T.c, 0.85 * A, 1, a0, a0 + 0.32);
    }
    // The accretion disc: spiral arms of light, hot inside, dim at the edge.
    const rin = core * 1.35;
    const rout = R * 0.8;
    const arms = evo ? 4 : 3;
    const steps = Math.max(26, Math.round((rout - rin) * 1.6));
    const strokes: Stroke[] = [];
    for (let q = 0; q < arms; q++) {
      const nodes: number[] = [];
      for (let j = 0; j < steps; j++) {
        const k = j / (steps - 1);
        const rr = rin + (rout - rin) * k;
        const ang = spin + (q * TAU) / arms + k * 2.9;
        nodes.push(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr, 2.2 + 3.6 * k, (1 - k * 0.78) * 0.95 * close, 0);
      }
      strokes.push({ nodes });
    }
    const stamps: number[] = [];
    for (let q = 0; q < 28; q++) {
      const ang = (q * TAU) / 28 + spin * 1.6;
      stamps.push(x + Math.cos(ang) * (rin + 1.5), y + Math.sin(ang) * (rin + 1.5), 3.2, 0.8 * close);
    }
    heat(under.add, stamps, s.ramp, { step: 0.12, alpha: A }, strokes);
    glow(under.add, x, y, core * 2.6, T.c, 0.42 * close * A);
    // Its heart: darker than the floor, under the fauna it swallows.
    disc(under.over, x, y, core * 1.35, VOID_DARK, 0.6 * A);
    disc(under.over, x, y, core, VOID_DEEP, A);
    // Motes falling in (none with reduced motion), at most 60 (a teammate's, 30).
    if (f.live && !reduced && age < life - 0.3) {
      const cap = Math.round(60 * st.who.density);
      sys.emit(emitKey(key, CH.well), f.dt, evo ? 70 : 46, () => {
        if (st.motes.n >= cap) return;
        const pick = sys.rnd();
        sys.orbit(
          x,
          y,
          {
            ang: sys.rnd() * TAU,
            rad: r * (0.8 + sys.rnd() * 0.25),
            spin: 1.1 + sys.rnd() * 0.8,
            sink: r * (0.55 + sys.rnd() * 0.35),
            core: Math.max(4, r * 0.13),
            color: s.life ?? (pick < 0.25 ? T.core : pick < 0.5 ? T.hot : T.c),
            tail: T.c,
            group: st.motes,
          },
          st.who,
        );
      }, st.who);
    }
    // Over the fauna: the pulled enemies' streaks towards the heart.
    const en = f.sim.enemies;
    for (let e = 0; e < en.top; e++) {
      if (!en.alive[e]) continue;
      const ex = lerp(en.px[e]!, en.x[e]!, f.alpha);
      const ey = lerp(en.py[e]!, en.y[e]!, f.alpha);
      const dx = x - ex;
      const dy = y - ey;
      const d = Math.hypot(dx, dy);
      if (d > R || d < core + 4) continue;
      const er = en.radius[e]!;
      const ux = dx / d;
      const uy = dy / d;
      const len = Math.min(14, d - core - 2);
      line(over.add, ex + ux * (er + 1), ey + uy * (er + 1), ex + ux * (er + 1 + len), ey + uy * (er + 1 + len), T.hot, 0.45 * A);
      for (const side of [-1, 1]) {
        const ox = -uy * side * (er * 0.6);
        const oy = ux * side * (er * 0.6);
        line(over.add, ex + ox - ux * (er + 1), ey + oy - uy * (er + 1), ex + ox - ux * (er + 5), ey + oy - uy * (er + 5), T.c, 0.35 * A);
      }
    }
    // The photon ring hugging the dark heart, two arcs of white racing round it.
    const race = reduced ? 0 : clock * 4.2;
    ring(over.add, x, y, core + 1, s.ring, close * A, 1);
    ring(over.add, x, y, core + 2, T.hot, 0.55 * close * A, 1);
    for (let q = 0; q < 2; q++) ring(over.add, x, y, core + 1, WHITE, close * A, 2, race + q * Math.PI, race + q * Math.PI + 0.9);
    // The evolution bends the light behind it: a shimmering lens ring with two smeared arcs of starlight.
    if (evo) {
      const L = core * 2.7;
      const n = Math.ceil(L * TAU);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const rr = L + (reduced ? 0 : 1.3 * Math.sin(a * 3 + clock * 2.2));
        const qx = Math.round(x + Math.cos(a) * rr);
        const qy = Math.round(y + Math.sin(a) * rr);
        if (ditherAt(qx, qy) < 0.32 * close * A) over.add.put(qx, qy, LENS, 1);
      }
      const lens = reduced ? 0.6 : clock * 0.7;
      for (let q = 0; q < 2; q++) ring(over.add, x, y, L + 1, WHITE, 0.75 * close * A, 1, lens + q * Math.PI, lens + q * Math.PI + 0.55);
    }
  }

  /** A well gone: its light drawn in, a small pop. */
  function collapse(st: AreaState): void {
    const T = st.style!.tones;
    const core = Math.max(4, st.r * 0.13);
    sys.ring(st.x, st.y, { r0: st.r * 0.55, r1: 1, life: 0.28, color: T.c, width: 2, ease: true }, st.who);
    sys.flash(st.x, st.y, { r: core * 2.4, life: 0.3, color: T.hot, delay: 0.22 }, st.who);
    sys.sparks(st.x, st.y, { n: 10, color: T.c, hot: T.core, speed: 110, len: 3 }, st.who);
  }

  // ---- Estela iónica / Estela de plasma ----

  function drawTrail(f: WeaponFxFrame, g: TrailGroup, gkey: number): void {
    const { under, over, clock } = f;
    const s = g.style;
    const T = s.tones;
    const evo = s.evolved;
    const A = g.who.alpha;
    const pools = g.pools.sort((a, b) => a.u - b.u);
    const newest = pools[0]!;
    const r = newest.r;
    // The head joins the probe's tail while it still drops puddles.
    const p = f.sim.probes[g.owner];
    let head: { x: number; y: number } | null = null;
    if (p && newest.age < 0.35) {
      const px0 = lerp(p.px, p.x, f.alpha);
      const py0 = lerp(p.py, p.y, f.alpha);
      const d = Math.hypot(newest.x - px0, newest.y - py0);
      head = d > 0.5 ? { x: px0 + ((newest.x - px0) / d) * Math.min(7, d), y: py0 + ((newest.y - py0) / d) * Math.min(7, d) } : { x: newest.x, y: newest.y };
    }
    // Chains of puddles (a dash breaks the ribbon), smoothed into ribbons.
    const gap = Math.max(48, r * 3);
    let chain: PathPoint[] = head ? [{ x: head.x, y: head.y, u: 0 }] : [];
    const flush = () => {
      if (chain.length >= 2) {
        ribbon(under.add, smoothPath(chain), { w: r * 2 * 1.45, ramp: s.ramp, taper: 0.35, fade: 0.9, wob: 0.6, t: clock, alpha: 0.82 * A, pow: 2.2, reduced });
      }
      chain = [];
    };
    for (const q of pools) {
      const prev = chain[chain.length - 1];
      if (prev && Math.hypot(q.x - prev.x, q.y - prev.y) > gap) flush();
      chain.push({ x: q.x, y: q.y, u: q.u });
    }
    flush();
    if (head) glow(over.add, head.x, head.y, evo ? 7 : 5, evo ? T.hot : T.c, 0.55 * A);
    if (!f.live) return;
    // Crackles along its fresher part, and motes (embers in plasma) rising off it.
    const fresh = pools.filter((q) => q.u < 0.7);
    if (fresh.length === 0) return;
    const plain = !s.element || s.element === 'leech';
    const bolt = evo ? T.hot : plain ? ICE : T.hot;
    sys.emit(emitKey(-1 - gkey, CH.crackle), f.dt, evo ? 16 : 13, () => {
      const q = fresh[Math.floor(sys.rnd() * fresh.length)]!;
      const a = sys.rnd() * TAU;
      const d = sys.rnd() * r * 0.55;
      const qx = q.x + Math.cos(a) * d;
      const qy = q.y + Math.sin(a) * d;
      sys.bolt(qx, qy, bolt, g.who);
      sys.sparks(qx, qy, { n: 2, speed: 40, color: T.c, hot: T.core, len: 2, life: [0.12, 0.25] }, g.who);
    }, g.who);
    sys.emit(emitKey(-1 - gkey, CH.rise), f.dt, evo ? 26 : 22, () => {
      const q = fresh[Math.floor(sys.rnd() * fresh.length)]!;
      if (s.embers) sys.embers(q.x, q.y, { n: 1, tones: T, radius: r * 0.6, rise: 16, speed: 6, life: [0.6, 1.1] }, g.who);
      else sys.motes(q.x, q.y, { n: 1, radius: r * 0.6, rise: 12, speed: 4, color: s.life ?? (plain ? ICE : T.hot), c2: s.life ?? (plain ? CYAN : T.c), life: [0.6, 1.1] }, g.who);
    }, g.who);
  }

  // ---- Mortero de racimo / Mortero de asedio ----

  function drawShell(f: WeaponFxFrame, key: number, i: number, st: ShotState): void {
    const { sim, under, over, clock } = f;
    const sh = sim.shots;
    const s = st.style;
    const T = tonesFor(s);
    const evo = !!s?.evolved;
    const A = st.who.alpha;
    const life = Math.max(1, sh.life[i]!);
    const t = clamp01((life - sh.ttl[i]! - 1 + f.alpha) / life);
    const span = life * Math.hypot(sh.vx[i]!, sh.vy[i]!);
    const lift = Math.min(70, span * 0.35) * 4 * t * (1 - t);
    const x = st.x;
    const y = st.y;
    const bx = x;
    const by = y - lift;
    st.track!.push(bx, by, clock);
    if (f.live) sys.emit(emitKey(key, CH.sparks), f.dt, 36, () => sys.sparks(bx, by, { n: 1, speed: 22, color: T.c, hot: WHITE, len: 1, life: [0.15, 0.32], gy: 30 }, st.who), st.who);
    // Its shadow on the ground (matter, not light) and the player's own mark where it lands.
    disc(under.over, x, y + 1, 2, VOID_DARK, 0.55 * A);
    reticle(under.add, st.tx, st.ty, sh.reach[i]! * 0.92, clock + (st.id % 7), { open: (clock - st.born) / 0.2, k: t, double: evo, spin: evo ? 1.1 : 1.6, color: T.c, alpha: A, reduced });
    ribbon(over.add, st.track!.points(clock), { w: evo ? 6 : 4, ramp: s?.ramp ?? BOLIDE_RAMP, taper: 0.7, fade: 1, alpha: A });
    glow(over.add, bx, by, evo ? 10 : 7, T.c, 0.75 * A);
    disc(over.add, bx, by, evo ? 2 : 1, s?.element ? T.hot : ICE, A);
    px(over.add, bx, by, WHITE, evo ? 2 : 1, A);
  }

  function drawBomblet(f: WeaponFxFrame, key: number, st: AreaState): void {
    const { under, over, clock } = f;
    const T = tonesFor(st.style);
    const A = st.who.alpha;
    const age = clock - st.born;
    const k = clamp01(age / 0.22);
    const g = clamp01((age - 0.22) / 0.14);
    const hop = reduced ? 0 : 9 * 4 * k * (1 - k) + 2.5 * 4 * g * (1 - g);
    const gx = st.ox + (st.x - st.ox) * easeOut(k);
    const gy = st.oy + (st.y - st.oy) * easeOut(k);
    const ripe = clamp01((age - 0.22) / Math.max(0.05, st.ttl0 / 60 - 0.22));
    disc(under.over, gx, gy + 1, 1, VOID_DARK, 0.5 * k * A);
    glow(over.add, gx, gy - hop, 4 + ripe * 2, T.c, (0.55 + 0.35 * ripe) * A);
    ring(over.add, gx, gy - hop, 1.5, T.c, A, 1);
    px(over.add, gx, gy - hop, WHITE, 2, A);
    if (f.live && age >= 0.24) {
      sys.emit(emitKey(key, CH.fuse), f.dt, 16, () => sys.sparks(st.x, st.y - 2, { n: 1, angle: -Math.PI / 2, spread: 1.6, speed: 30, color: FLAME, hot: WHITE, len: 1, life: [0.1, 0.22], gy: 60 }, st.who), st.who);
    }
  }

  // ---- Misiles buscadores / Enjambre de misiles ----

  function drawMissile(f: WeaponFxFrame, key: number, i: number, st: ShotState): void {
    const { sim, over, clock } = f;
    const sh = sim.shots;
    const T = tonesFor(st.style);
    const A = st.who.alpha;
    const a = sh.angle[i]! * STEP_RAD;
    const age = clock - st.born;
    const wob = reduced ? 0 : Math.sin(age * 17 + st.id) * 1.3;
    weaves[i] = wob;
    const wx = st.x - Math.sin(a) * wob;
    const wy = st.y + Math.cos(a) * wob;
    const tx = wx - Math.cos(a) * 5;
    const ty = wy - Math.sin(a) * 5;
    st.track!.push(tx, ty, clock);
    if (f.live) {
      const rate = 40 / Math.sqrt(countOf(sim, st.owner, st.srcIdx) / 2);
      sys.emit(emitKey(key, CH.puffs), f.dt, rate, () => sys.puffs(tx, ty, { n: 1, angle: a + Math.PI, spread: 0.7, speed: 12, flame: FLAME, smoke: SMOKE[1], r0: 1, r1: 2.5, life: [0.35, 0.6], flameShare: 0.25, rise: 2, alpha: 0.75 }, st.who), st.who);
    }
    ribbon(over.add, st.track!.points(clock), { w: 3.5, ramp: STREAK_RAMP, taper: 0.8, fade: 1, alpha: A });
    glow(over.add, tx, ty, 5, FLAME, 0.5 * A);
    glow(over.add, wx, wy, 6, T.c, 0.22 * A);
  }

  function drawSplit(f: WeaponFxFrame, i: number, st: ShotState): void {
    const { sim, over, clock } = f;
    const T = tonesFor(st.style);
    const A = st.who.alpha;
    const a = sim.shots.angle[i]! * STEP_RAD;
    st.track!.push(st.x, st.y, clock);
    ribbon(over.add, st.track!.points(clock), { w: 2, ramp: MICRO_RAMP, taper: 0.8, fade: 1, alpha: A });
    glow(over.add, st.x, st.y, 3, T.c, 0.6 * A);
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    px(over.over, st.x, st.y, WHITE, 1, A);
    px(over.over, st.x - ux, st.y - uy, CYAN, 1, A);
    px(over.over, st.x - ux * 2, st.y - uy * 2, DEEP, 1, A);
  }

  // ---- The frame ----

  const grow = (arr: Uint8Array<ArrayBuffer>, n: number): Uint8Array<ArrayBuffer> => (arr.length >= n ? arr : new Uint8Array(Math.max(n, arr.length * 2)));

  return {
    frame(f) {
      const { sim, clock, dt } = f;
      frameNo++;
      sys.update(dt);
      const a = sim.areas;
      const sh = sim.shots;
      areaOwn = grow(areaOwn, a.top);
      shotOwn = grow(shotOwn, sh.top);
      if (weaves.length < sh.top) weaves = new Float32Array(Math.max(sh.top, weaves.length * 2));
      areaOwn.fill(0);
      shotOwn.fill(0);
      weaves.fill(0);
      while (landings.length && clock - landings[0]!.at > 0.5) landings.shift();
      const trails = new Map<number, TrailGroup>();
      // Off screen (with room for the zoom's glide and the shake) the heavy looks are not drawn at all.
      const v = f.view;
      const onScreen = (x: number, y: number, r: number) => !v || (Math.abs(x - v.x) <= v.w / 2 + r + 24 && Math.abs(y - v.y) <= v.h / 2 + r + 24);

      for (let i = 0; i < a.top; i++) {
        if (!a.alive[i]) continue;
        const kind = a.kind[i]!;
        if (kind !== AREA.field && kind !== AREA.trail && kind !== AREA.strike && kind !== AREA.bomblet && kind !== AREA.blast) continue;
        const owner = a.owner[i]!;
        const style = styleOf(sim, owner, a.srcKind[i]!, a.srcIdx[i]!, a.element[i]!);
        if ((kind === AREA.field && style?.look !== 'well') || (kind === AREA.trail && style?.look !== 'ribbon')) continue;
        const key = i * 65536 + a.gen[i]!;
        const ttl = a.ttl[i]!;
        let st = areaStates.get(key);
        const fresh = !st;
        if (!st) {
          st = { seen: frameNo, born: clock, ttl0: Math.max(1, ttl), x: a.x[i]!, y: a.y[i]!, r: a.radius[i]!, kind, owner, srcIdx: a.srcIdx[i]!, style, who: owner === f.me ? MINE : MATE, ox: a.x[i]!, oy: a.y[i]!, motes: { n: 0 } };
          areaStates.set(key, st);
          if (kind === AREA.bomblet) {
            for (let k = landings.length - 1; k >= 0; k--) {
              const l = landings[k]!;
              if (l.owner === owner && l.srcIdx === st.srcIdx && Math.hypot(l.x - st.x, l.y - st.y) < st.r * 4 + 30) {
                st.ox = l.x;
                st.oy = l.y;
                break;
              }
            }
          }
        }
        st.seen = frameNo;
        st.style = style;
        st.x = a.x[i]!;
        st.y = a.y[i]!;
        st.r = a.radius[i]!;
        areaOwn[i] = 1;
        const shown = onScreen(st.x, st.y, st.r);
        if (kind === AREA.field) {
          if (shown) drawWell(f, key, st, ttl);
        }
        else if (kind === AREA.trail) {
          const gkey = owner * 256 + st.srcIdx;
          let g = trails.get(gkey);
          if (!g) {
            g = { owner, srcIdx: st.srcIdx, style: style!, who: st.who, pools: [], shown: false };
            trails.set(gkey, g);
          }
          g.pools.push({ x: st.x, y: st.y, u: clamp01(1 - ttl / st.ttl0), age: (st.ttl0 - ttl) / 60, r: st.r });
          if (shown) g.shown = true;
        } else if (!shown) continue;
        else if (kind === AREA.strike) {
          const T = tonesFor(style);
          reticle(f.under.add, st.x, st.y, st.r, clock + (i % 7), { open: (clock - st.born) / 0.2, k: clamp01(1 - ttl / st.ttl0), double: !!style?.evolved, color: T.c, alpha: st.who.alpha, reduced });
        } else if (kind === AREA.bomblet) drawBomblet(f, key, st);
        else if (kind === AREA.blast && fresh) {
          let size: BlastSize = style?.blast ?? 'm';
          let share = 0.85;
          if (style?.look === 'mortar') {
            const full = fullArea(sim, owner, st.srcIdx);
            if (full > 0 && st.r < full * 0.8) size = 's';
            else share = 0.88;
          } else if (size !== 'l' && st.r < 20) size = 's';
          sys.blast(st.x, st.y, size, tonesFor(style), st.who, { radius: st.r * share });
        }
      }
      for (const [gkey, g] of trails) if (g.shown) drawTrail(f, g, gkey);

      for (let i = 0; i < sh.top; i++) {
        if (!sh.alive[i]) continue;
        const kind = sh.kind[i]!;
        if (kind !== SHOT.shell && kind !== SHOT.missile && kind !== SHOT.split) continue;
        const owner = sh.owner[i]!;
        const style = styleOf(sim, owner, sh.srcKind[i]!, sh.srcIdx[i]!, sh.element[i]!);
        if (kind !== SHOT.shell && style?.look !== 'missile') continue;
        const key = i * 65536 + sh.gen[i]!;
        let st = shotStates.get(key);
        const x = lerp(sh.px[i]!, sh.x[i]!, f.alpha);
        const y = lerp(sh.py[i]!, sh.y[i]!, f.alpha);
        const who = owner === f.me ? MINE : MATE;
        if (!st) {
          const life = kind === SHOT.shell ? 0.22 : kind === SHOT.missile ? 0.1 : 0.12;
          st = { seen: frameNo, born: clock, kind, owner, srcIdx: sh.srcIdx[i]!, x, y, tx: sh.tx[i]!, ty: sh.ty[i]!, ttl: sh.ttl[i]!, style, who, track: track(reduced ? life * 0.5 : life, 1), id: (i * 31 + sh.gen[i]!) % 97 };
          shotStates.set(key, st);
          if (kind === SHOT.shell) {
            // The launch: a flash of ice at the probe and a few sparks upwards.
            sys.flash(x, y - 3, { r: 6, life: 0.14, color: ICE }, who);
            sys.sparks(x, y - 3, { n: 5, angle: -Math.PI / 2, spread: 1.4, speed: 70, color: tonesFor(style).c, len: 2, life: [0.12, 0.25] }, who);
          }
        }
        st.seen = frameNo;
        st.style = style;
        st.x = x;
        st.y = y;
        st.tx = sh.tx[i]!;
        st.ty = sh.ty[i]!;
        st.ttl = sh.ttl[i]!;
        if (kind === SHOT.shell) {
          shotOwn[i] = 1;
          drawShell(f, key, i, st);
        } else if (kind === SHOT.missile) drawMissile(f, key, i, st);
        else {
          shotOwn[i] = 1;
          drawSplit(f, i, st);
        }
      }

      // What is gone since the last frame: a well collapses, a shell leaves its landing, a micro-missile pops.
      for (const [key, st] of areaStates) {
        if (st.seen === frameNo) continue;
        areaStates.delete(key);
        if (st.kind === AREA.field && st.style?.look === 'well') collapse(st);
      }
      for (const [key, st] of shotStates) {
        if (st.seen === frameNo) continue;
        shotStates.delete(key);
        if (st.kind === SHOT.shell) landings.push({ owner: st.owner, srcIdx: st.srcIdx, x: st.tx, y: st.ty, at: clock });
        else if (st.kind === SHOT.split) {
          const T = tonesFor(st.style);
          if (st.ttl > 2) sys.blast(st.x, st.y, 's', T, st.who, { radius: 9 });
          else sys.sparks(st.x, st.y, { n: 4, speed: 40, color: T.c, len: 2 }, st.who);
        }
      }
      sys.drawUnder(f.under, clock);
      sys.draw(f.over);
    },
    ownsArea: (i) => areaOwn[i] === 1,
    ownsShot: (i) => shotOwn[i] === 1,
    weave: (i) => weaves[i] ?? 0,
    setReduced(on) {
      reduced = on;
      sys.setReduced(on);
    },
    setColorVision(m) {
      mode = m;
      styles.clear();
    },
    get particles() {
      return sys.count;
    },
    get budget() {
      return sys.budget;
    },
    clear() {
      sys.clear();
      areaStates.clear();
      shotStates.clear();
      landings.length = 0;
    },
  };
}
