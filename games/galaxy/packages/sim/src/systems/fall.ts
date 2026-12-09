import { ANGLE_STEPS, cosA, sinA } from '../math/trig';
import { PICKUP } from '../world/pools';
import type { HitSource, Sim } from '../types';
import { ticks } from '../version';
import { probesCentre } from './enemies';
import { dropPickup } from './pickups';
import { resetStill } from './stillness';

// The Núcleo's fall (lote 1.1, SIM 1.22.0; the owner's approved demo «caída»): the killing blow does not drop the loot
// at once any more. It starts the fall: for `coreFall.seconds` (`deepSeconds` for a deep Núcleo) the fight stops where
// the Núcleo fell — nothing spawns, nothing hurts and nothing is hurt (combat.ts `dealDamage`, probes.ts `hurtProbe`),
// what flew or was warned is gone — and a wave from it dissolves its fauna, `coreFall.wave` units a second: no loot, no
// split and no kill (the player did not kill them). The probes still move, dash, pick up and revive. Then it bursts with
// exactly what the killing blow dropped before (its data, the chest, the magnet and the beacon), and the cards levelled
// up meanwhile open on the next tick (sim.ts). The bot and the calibration still time a fight to the killing blow.

const CHEST_PIECES = 10;

/** Spreads `total` over up to CHEST_PIECES pickups in a small ring. */
function chest(sim: Sim, kind: number, total: number, x: number, y: number, turn: number): void {
  if (total <= 0) return;
  const pieces = Math.min(CHEST_PIECES, total);
  const base = Math.floor(total / pieces);
  let extra = total - base * pieces;
  for (let k = 0; k < pieces; k++) {
    const a = Math.round((k * ANGLE_STEPS) / pieces) + turn;
    const value = base + (extra > 0 ? 1 : 0);
    if (extra > 0) extra--;
    dropPickup(sim, kind, value, x + cosA(a) * 16, y + sinA(a) * 16);
  }
}

/** Every live entity of a pool goes. */
function clearPool(pool: { top: number; alive: Uint8Array; kill(i: number): void }): void {
  for (let i = 0; i < pool.top; i++) if (pool.alive[i]) pool.kill(i);
}

/**
 * The shots, bullets, areas and warned blasts go: on the killing blow, and again at the end of its tick (A1, SIM 1.24.0,
 * sim.ts) for whatever that tick made after it, which would otherwise hang frozen through the fall.
 */
export function clearFallLeftovers(sim: Sim): void {
  clearPool(sim.shots);
  clearPool(sim.foeShots);
  clearPool(sim.areas);
  sim.blasts.length = 0;
}

/** True when the layer's Núcleo is its sector's deep one (systems/boss.ts `bossIdAt`). */
function deepLayer(sim: Sim): boolean {
  const deep = sim.sector.deepBoss;
  return !!deep && sim.layer % deep.every === 0;
}

/**
 * The killing blow (combat.ts `killEnemy`): the kill is credited, the Núcleo leaves the pool, the shots, bullets, areas
 * and warned blasts go, and the fall starts.
 */
export function startFall(sim: Sim, e: number, src: HitSource): void {
  const en = sim.enemies;
  const def = sim.content.bosses[en.type[e]!];
  const x = en.x[e]!;
  const y = en.y[e]!;
  sim.kills++;
  sim.bossKills++;
  const p = sim.probes[src.probe];
  if (p) p.kills++;
  en.kill(e);
  sim.boss = null;
  clearFallLeftovers(sim);
  // A4 (SIM 1.24.0): the Static's count does not run through the fall; it starts again after it, and a warning on screen
  // goes off now.
  for (const q of sim.probes) resetStill(sim, q);
  const deep = deepLayer(sim);
  const C = sim.content.coreFall;
  const total = Math.max(1, ticks(deep ? C.deepSeconds : C.seconds));
  const boss = def?.id ?? '';
  sim.fall = { x, y, boss, deep, start: sim.tick, total };
  sim.phase = 'fall';
  sim.phaseTick = 0;
  sim.events.push({ t: 'bossDown', x, y, boss, ticks: total });
}

/** How far the fall has gone, 0–1 (1 on the tick it bursts). */
export function fallProgress(sim: Sim): number {
  const f = sim.fall;
  return f ? Math.min(1, (sim.tick - f.start) / f.total) : 0;
}

/**
 * One tick of the fall, in place of the enemies' (sim.ts): the wave dissolves what it reaches — all that is left on the
 * tick it bursts — in one batched `dissolve` event (x, y and type of each, for the arena's pixels).
 */
export function updateFall(sim: Sim): void {
  const f = sim.fall;
  if (!f) return;
  const elapsed = sim.tick - f.start;
  const all = elapsed >= f.total;
  const r = (sim.content.coreFall.wave * elapsed) / 60;
  const r2 = r * r;
  const en = sim.enemies;
  let out: number[] | null = null;
  for (let e = 0; e < en.top; e++) {
    if (!en.alive[e]) continue;
    const dx = en.x[e]! - f.x;
    const dy = en.y[e]! - f.y;
    if (!all && dx * dx + dy * dy > r2) continue;
    (out ??= []).push(en.x[e]!, en.y[e]!, en.type[e]!);
    en.kill(e);
  }
  if (out) sim.events.push({ t: 'dissolve', x: f.x, y: f.y, enemies: out });
}

/** The end of the fall (layers.ts `updateLayer`): its data, the chest, the magnet and the beacon, as the blow dropped. */
export function burstCore(sim: Sim): void {
  const f = sim.fall;
  if (!f) return;
  const { x, y } = f;
  const def = sim.content.bosses.find((b) => b.id === f.boss);
  if (def) dropPickup(sim, PICKUP.xp, def.xp, x, y);
  chest(sim, PICKUP.coin, sim.sector.drops.bossCoins, x, y, 0);
  chest(sim, PICKUP.dust, sim.sector.drops.bossDust, x, y, ANGLE_STEPS / 20);
  // The chest always holds a magnet: the Core's data and everything left on the ground come home.
  dropPickup(sim, PICKUP.magnet, 1, x, y + 22);
  const bc = sim.sector.beacon;
  const c = probesCentre(sim);
  const a = sim.rng.spawn.int(ANGLE_STEPS);
  sim.beacon = {
    x: c.x + cosA(a) * bc.distance,
    y: c.y + sinA(a) * bc.distance,
    t: ticks(bc.seconds),
    hold: 0,
    holdNeeded: ticks(bc.hold),
    radius: bc.radius,
  };
  sim.fall = null;
  sim.phase = 'beacon';
  sim.phaseTick = 0;
  sim.events.push({ t: 'coreBurst', x, y, boss: f.boss });
  sim.events.push({ t: 'beaconOpen', x: sim.beacon.x, y: sim.beacon.y });
}
