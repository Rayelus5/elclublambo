import type { AnomalyDef, FrostTuning } from '../content/types';
import type { FrostState, IcePatch, ProbeState, Sim } from '../types';
import { ticks } from '../version';

// The Escarcha anomaly (lote 1.1, SIM 1.22.0; Season 3): some of the fauna that comes is frosty (drawn from its own
// stream, `rng.frost`, so a run without the anomaly plays exactly as before). A frosty enemy that moves leaves a patch
// of ice every `frost.every` seconds; each patch shrinks as it melts and is gone after `frost.seconds`. A probe whose
// centre is on ice moves at × `frost.slow` — once, however many patches overlap — and its dash ignores the ice. A Núcleo
// leaves none, and no new ice forms while one falls. At most `frost.max` patches at once, in a ring: a new one takes the
// oldest's place.

/** The run's ice, when its anomaly has any. */
export function createFrost(anomaly: AnomalyDef | null): FrostState | null {
  return anomaly?.frost ? { patches: [], next: 0 } : null;
}

/** A new enemy (systems/enemies.ts `spawnEnemy`): frosty or not, with the anomaly. */
export function markFrost(sim: Sim, e: number): void {
  const F = sim.anomaly?.frost;
  if (F && sim.frost && sim.rng.frost.chance(F.chance)) sim.enemies.frost[e] = 1;
}

/** Share of the radius a patch has lost when it is about to go: it shrinks slowly first, then faster. */
const MELT = 0.7;

/** A patch's radius now (0 once melted): `radius × (1 − 0.7 k²)`, k the share of its life gone. */
export function iceRadius(patch: IcePatch, tick: number, F: FrostTuning): number {
  const life = Math.max(1, ticks(F.seconds));
  const age = tick - patch.born;
  if (age < 0 || age >= life) return 0;
  const k = age / life;
  return patch.radius * (1 - MELT * k * k);
}

/** True when (x, y) is on a patch of ice. */
export function onIce(sim: Sim, x: number, y: number): boolean {
  const F = sim.anomaly?.frost;
  const ice = sim.frost;
  if (!F || !ice) return false;
  for (const patch of ice.patches) {
    const r = iceRadius(patch, sim.tick, F);
    if (r <= 0) continue;
    const dx = x - patch.x;
    const dy = y - patch.y;
    if (dx * dx + dy * dy <= r * r) return true;
  }
  return false;
}

/**
 * The factor on a probe's walk this tick (probes.ts `moveProbes`): × `frost.slow` on ice, else 1. Stepping on and off
 * the ice is a `frost` event (the arena's crunch and skid).
 */
export function iceSlow(sim: Sim, p: ProbeState): number {
  const F = sim.anomaly?.frost;
  if (!F || !sim.frost) return 1;
  const on = onIce(sim, p.x, p.y);
  if (on !== (p.fx['onIce'] === 1)) {
    p.fx['onIce'] = on ? 1 : 0;
    sim.events.push({ t: 'frost', probe: p.index, on });
  }
  return on ? F.slow : 1;
}

/**
 * A probe that falls or dies leaves the ice it stood on (A4, SIM 1.24.0): its flag goes off with a `frost` event, so the
 * arena's skid stops; back on its feet on ice, `iceSlow` says so again.
 */
export function leaveIce(sim: Sim, p: ProbeState): void {
  if (p.fx['onIce'] !== 1) return;
  p.fx['onIce'] = 0;
  sim.events.push({ t: 'frost', probe: p.index, on: false });
}

/**
 * The factor on a probe's walk for what pulls it this tick (A2, SIM 1.24.0; the Núcleo's gravity pulse): the slower of
 * the walk it had this tick (`iceSlow` at its start) and the one it has where it stands now, so a pull judged after it
 * moved never outruns a walk slowed by the ice it just left or just stepped on.
 */
export function walkFactor(sim: Sim, p: ProbeState): number {
  const F = sim.anomaly?.frost;
  if (!F || !sim.frost) return 1;
  return p.fx['onIce'] === 1 || onIce(sim, p.x, p.y) ? F.slow : 1;
}

function lay(ice: FrostState, F: FrostTuning, x: number, y: number, tick: number): void {
  const patch: IcePatch = { x, y, radius: F.radius, born: tick };
  if (ice.patches.length < F.max) {
    ice.patches.push(patch);
    return;
  }
  ice.patches[ice.next] = patch;
  ice.next = (ice.next + 1) % ice.patches.length;
}

/** After the enemies moved: each frosty one that moved lays its patch on its beat (staggered by slot). */
export function updateFrost(sim: Sim): void {
  const F = sim.anomaly?.frost;
  const ice = sim.frost;
  if (!F || !ice || sim.phase === 'fall') return;
  const every = Math.max(1, ticks(F.every));
  const en = sim.enemies;
  for (let e = 0; e < en.top; e++) {
    if (!en.alive[e] || !en.frost[e] || en.boss[e] || en.fuseT[e]! > 0) continue;
    if ((sim.tick + e) % every !== 0) continue;
    const dx = en.x[e]! - en.px[e]!;
    const dy = en.y[e]! - en.py[e]!;
    // Standing still lays nothing: its last patch is still under it.
    if (dx * dx + dy * dy < 0.0001) continue;
    lay(ice, F, en.x[e]!, en.y[e]!, sim.tick);
  }
}
