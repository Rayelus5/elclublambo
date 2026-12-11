import type { LootStep } from '../content/types';
import type { Sim } from '../types';

// Loot that shrinks with the run's time (beta 1.2, SIM 1.24.0; the owner, 2026-12-09): long runs stopped being coin
// farms. From each step's minute of the run the enemies drop `keep` of what they would: an ordinary enemy's chance (one
// float drawn all the same, so the loot stream never shifts) and an elite's value (fractions are fine: the server floors
// at the finish). Only the enemies' loot: the Núcleo's chest, the in-run events and the props pay in full. Dust goes
// through the same hook with no steps yet. Each step is announced once (`lootFade`) for PERKINS and the HUD; the event
// and the step it reached (in `clocks`) are outside the state hash.

/** The resources the decay can shrink. */
export type DecayResource = 'coins' | 'dust';
const RESOURCES: readonly DecayResource[] = ['coins', 'dust'];

/** How many of `steps` the run has reached at `tick` (a step starts on the whole tick of its minute). */
function reached(steps: readonly LootStep[], tick: number): number {
  let k = 0;
  while (k < steps.length && tick >= Math.round(steps[k]!.minute * 3600)) k++;
  return k;
}

/** What the enemies' `res` keeps now (0–1): the last step reached, or all of it before the first. */
export function lootKeep(sim: Sim, res: DecayResource): number {
  const steps = sim.content.lootDecay[res];
  const k = reached(steps, sim.tick);
  return k === 0 ? 1 : steps[k - 1]!.keep;
}

/** Every tick (sim.ts): a step reached that changes what a resource keeps says so once. */
export function updateLootDecay(sim: Sim): void {
  for (const res of RESOURCES) {
    const steps = sim.content.lootDecay[res];
    if (steps.length === 0) continue;
    const key = 'lootStep:' + res;
    const k = reached(steps, sim.tick);
    const was = sim.clocks[key] ?? 0;
    if (k <= was) continue;
    sim.clocks[key] = k;
    const before = was === 0 ? 1 : steps[was - 1]!.keep;
    const keep = steps[k - 1]!.keep;
    if (keep !== before) sim.events.push({ t: 'lootFade', res, keep });
  }
}
