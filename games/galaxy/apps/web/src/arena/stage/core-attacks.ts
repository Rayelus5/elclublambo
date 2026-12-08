import { activeBeams, type Sim } from '@galaxy/sim';
import type { Graphics } from 'pixi.js';
import type { Warning } from './warnings';

// The Cores' attacks of the November plan (B4), drawn apart from the stage so it only calls in: the warnings of a
// laser (its line, like a lance's, and the fan it will sweep) and of a closing ring (the ring and its way out), and the
// laser itself while it burns. Every attack shows before it hurts (GDD §17.3). Lote 1.1 (SIM 1.23.0): a gravity pulse's
// well, a cross's arms and the way they turn, the replicas' fans (their ghosts are sprites, stage.ts) and a rain's
// targets, and every beam of a cross.

const STEP_RAD = (Math.PI * 2) / 4096;
const STATIC = 0xff4d6d;
const NOVA = 0xff6b7a;
const INK = 0xf3f5ff;
/** The replicas' violet, the colour of a blink (DESIGN_SYSTEM §8 quater). */
const ECHO = 0xb39dff;
/** A gravity pulse's deep blue. */
const WELL = 0x6f7bff;

const CORE_KINDS = new Set<Warning['kind']>(['laser', 'closing', 'gravity', 'cross', 'shadows', 'rain']);

/** True when `w` is one of the warnings drawn here. */
export const isCoreWarning = (w: Warning) => CORE_KINDS.has(w.kind);

/** Where replica `j` of a «shadows» warning stands: evenly round its centre with the Núcleo (sim systems/boss.ts). */
export function replicaAt(w: Warning, j: number): { x: number; y: number } {
  const a = (w.angle + Math.round((j * 4096) / (w.count + 1))) * STEP_RAD;
  return { x: w.x + Math.cos(a) * w.radius, y: w.y + Math.sin(a) * w.radius };
}

/** A lance's first line: a wide pulse and a thin line that fills up to the strike. */
function lance(g: Graphics, x: number, y: number, a: number, length: number, k: number, pulse: number): void {
  const ex = x + Math.cos(a) * length;
  const ey = y + Math.sin(a) * length;
  g.moveTo(x, y).lineTo(ex, ey).stroke({ width: 10, color: STATIC, alpha: pulse });
  g.moveTo(x, y)
    .lineTo(x + (ex - x) * k, y + (ey - y) * k)
    .stroke({ width: 2, color: NOVA, alpha: 0.9 });
}

/**
 * One warning of a Core's attack at progress `k` (0–1); `pulse` is the stage's warning pulse and `spin` the clock in
 * seconds that turns what turns (0 with reduced motion: it stands still).
 */
export function drawCoreWarning(g: Graphics, w: Warning, k: number, pulse: number, spin = 0): void {
  const a = w.angle * STEP_RAD;
  if (w.kind === 'gravity') return drawWell(g, w, k, spin);
  if (w.kind === 'cross') return drawCross(g, w, k, pulse);
  if (w.kind === 'shadows') return drawShadows(g, w, k, pulse);
  if (w.kind === 'rain') return drawRain(g, w, k, spin);
  if (w.kind === 'laser') {
    const to = a + w.arc * STEP_RAD;
    // The fan it will sweep, darker towards where it stops, and the line where it stops.
    if (w.arc !== 0) {
      g.moveTo(w.x, w.y)
        .arc(w.x, w.y, w.radius, Math.min(a, to), Math.max(a, to))
        .closePath()
        .fill({ color: STATIC, alpha: 0.06 + 0.08 * k });
      g.moveTo(w.x, w.y)
        .lineTo(w.x + Math.cos(to) * w.radius, w.y + Math.sin(to) * w.radius)
        .stroke({ width: 1, color: STATIC, alpha: 0.55 });
      // An arrow head on the far edge says which way it turns.
      const r = w.radius * 0.92;
      const side = Math.sign(w.arc);
      const tip = { x: w.x + Math.cos(to) * r, y: w.y + Math.sin(to) * r };
      const back = to - side * 0.06;
      for (const off of [-10, 10]) {
        g.moveTo(tip.x, tip.y)
          .lineTo(w.x + Math.cos(back) * (r + off), w.y + Math.sin(back) * (r + off))
          .stroke({ width: 2, color: STATIC, alpha: 0.75 });
      }
    }
    // Its first line, like a lance's.
    lance(g, w.x, w.y, a, w.radius, k, pulse);
    return;
  }
  // A closing ring: thicker as it comes, open where the way out is, its edges marked in white.
  const half = (w.arc * STEP_RAD) / 2;
  g.moveTo(w.x + Math.cos(a + half) * w.radius, w.y + Math.sin(a + half) * w.radius)
    .arc(w.x, w.y, w.radius, a + half, a + Math.PI * 2 - half)
    .stroke({ width: 1 + 3 * k, color: STATIC, alpha: Math.min(1, pulse + 0.35) });
  for (const edge of [a - half, a + half]) {
    g.moveTo(w.x + Math.cos(edge) * (w.radius - 8), w.y + Math.sin(edge) * (w.radius - 8))
      .lineTo(w.x + Math.cos(edge) * (w.radius + 8), w.y + Math.sin(edge) * (w.radius + 8))
      .stroke({ width: 2, color: INK, alpha: 0.85 });
  }
}

/**
 * A gravity pulse: its reach, rings that slide in towards the Núcleo (slowly while it gathers, fast once it pulls; `arc`
 * is the ticks it gathers), and at the end the `count` spokes of the ring of bullets it will let go.
 */
function drawWell(g: Graphics, w: Warning, k: number, spin: number): void {
  const gather = w.total > 0 ? Math.min(1, w.arc / w.total) : 0;
  const pulling = k >= gather;
  g.circle(w.x, w.y, w.radius).fill({ color: WELL, alpha: pulling ? 0.1 : 0.05 });
  g.circle(w.x, w.y, w.radius).stroke({ width: pulling ? 2.5 : 1.5, color: WELL, alpha: 0.85 });
  const speed = pulling ? 0.9 : 0.25;
  for (let j = 0; j < 3; j++) {
    const f = 1 - ((spin * speed + j / 3) % 1);
    g.circle(w.x, w.y, w.radius * f).stroke({ width: 1.5, color: WELL, alpha: 0.2 + 0.5 * (1 - f) });
  }
  // Three arms that wind in, turning.
  for (let j = 0; j < 3; j++) {
    const a0 = spin * (pulling ? 2.4 : 0.8) + (j * Math.PI * 2) / 3;
    g.moveTo(w.x + Math.cos(a0) * w.radius, w.y + Math.sin(a0) * w.radius);
    for (let q = 1; q <= 24; q++) {
      const r = w.radius * (1 - q / 26);
      const aq = a0 + q * 0.11;
      g.lineTo(w.x + Math.cos(aq) * r, w.y + Math.sin(aq) * r);
    }
    g.stroke({ width: 2, color: WELL, alpha: pulling ? 0.6 : 0.3 });
  }
  // The ring it lets go: its spokes grow over the last third.
  const ring = Math.max(0, (k - 0.66) / 0.34);
  if (ring > 0 && w.count > 0) {
    for (let j = 0; j < w.count; j++) {
      const aj = (j * Math.PI * 2) / w.count;
      g.moveTo(w.x + Math.cos(aj) * 14, w.y + Math.sin(aj) * 14)
        .lineTo(w.x + Math.cos(aj) * (14 + 26 * ring), w.y + Math.sin(aj) * (14 + 26 * ring))
        .stroke({ width: 2, color: NOVA, alpha: 0.4 + 0.5 * ring });
    }
  }
}

/** A cross: every arm's first line, and the fan each will turn through, the way it turns marked on the first. */
function drawCross(g: Graphics, w: Warning, k: number, pulse: number): void {
  const turn = w.arc * STEP_RAD;
  for (let j = 0; j < Math.max(1, w.count); j++) {
    const a = w.angle * STEP_RAD + (j * Math.PI * 2) / Math.max(1, w.count);
    if (turn !== 0) {
      g.moveTo(w.x, w.y)
        .arc(w.x, w.y, w.radius, Math.min(a, a + turn), Math.max(a, a + turn))
        .closePath()
        .fill({ color: STATIC, alpha: 0.04 + 0.06 * k });
    }
    lance(g, w.x, w.y, a, w.radius, k, pulse);
    if (turn !== 0) {
      // An arrow head where every arm stops, like a laser's, says which way they turn.
      const to = a + turn;
      const r = w.radius * 0.92;
      const tip = { x: w.x + Math.cos(to) * r, y: w.y + Math.sin(to) * r };
      const back = to - Math.sign(turn) * 0.06;
      for (const off of [-9, 9]) {
        g.moveTo(tip.x, tip.y)
          .lineTo(w.x + Math.cos(back) * (r + off), w.y + Math.sin(back) * (r + off))
          .stroke({ width: 2, color: STATIC, alpha: 0.75 });
      }
    }
  }
  g.circle(w.x, w.y, 10 + 6 * k).stroke({ width: 2, color: NOVA, alpha: 0.8 });
}

/** Replicas: where they stand, the fan each fires at the centre (filling as it comes) and the centre marked. */
function drawShadows(g: Graphics, w: Warning, k: number, pulse: number): void {
  const half = (w.arc * STEP_RAD) / 2;
  for (let j = 0; j < w.count; j++) {
    const at = replicaAt(w, j);
    const aim = Math.atan2(w.y - at.y, w.x - at.x);
    const reach = w.radius + 24;
    g.moveTo(at.x, at.y)
      .arc(at.x, at.y, reach, aim - half, aim + half)
      .closePath()
      .fill({ color: ECHO, alpha: 0.03 + 0.08 * k });
    g.moveTo(at.x, at.y)
      .lineTo(at.x + Math.cos(aim) * reach * k, at.y + Math.sin(aim) * reach * k)
      .stroke({ width: 2, color: ECHO, alpha: 0.9 });
    g.circle(at.x, at.y, 18).stroke({ width: 2, color: ECHO, alpha: 0.4 + pulse });
  }
  g.circle(w.x, w.y, 12).stroke({ width: 1.5, color: INK, alpha: 0.6 });
  g.circle(w.x, w.y, 4).fill({ color: ECHO, alpha: 0.5 + 0.5 * k });
}

/** A rain's target: its reach blinking faster as it comes, filling, with a sight's cross on it. */
function drawRain(g: Graphics, w: Warning, k: number, spin: number): void {
  const blink = spin === 0 ? 0.85 : 0.5 + 0.45 * Math.abs(Math.sin(spin * (5 + 26 * k)));
  g.circle(w.x, w.y, w.radius).stroke({ width: 2.5, color: STATIC, alpha: blink });
  g.circle(w.x, w.y, w.radius * k).fill({ color: STATIC, alpha: 0.16 + 0.22 * k });
  const gap = w.radius * 0.35;
  const out = w.radius + 8;
  for (const [cx, cy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    g.moveTo(w.x + cx * gap, w.y + cy * gap)
      .lineTo(w.x + cx * out, w.y + cy * out)
      .stroke({ width: 2, color: INK, alpha: 0.85 });
  }
}

/** The Core's beams while they burn (a laser's one, a cross's arms), on the additive layer: a glow, the beam, a core. */
export function drawCoreBeam(g: Graphics, sim: Sim, reduced: boolean, clock: number): void {
  const beams = activeBeams(sim);
  if (beams.length === 0) return;
  const flick = reduced ? 0.8 : 0.7 + 0.2 * Math.sin(clock * 50);
  for (const l of beams) {
    const a = l.angle * STEP_RAD;
    const ex = l.x + Math.cos(a) * l.length;
    const ey = l.y + Math.sin(a) * l.length;
    g.moveTo(l.x, l.y).lineTo(ex, ey).stroke({ width: l.width + 8, color: STATIC, alpha: 0.25 * flick });
    g.moveTo(l.x, l.y).lineTo(ex, ey).stroke({ width: l.width, color: NOVA, alpha: 0.75 * flick });
    g.moveTo(l.x, l.y)
      .lineTo(ex, ey)
      .stroke({ width: Math.max(2, l.width * 0.35), color: INK, alpha: 0.95 });
    g.circle(ex, ey, l.width * 0.7).fill({ color: INK, alpha: 0.6 * flick });
  }
  const l = beams[0]!;
  g.circle(l.x, l.y, l.width * 0.9).fill({ color: NOVA, alpha: 0.5 * flick });
}
