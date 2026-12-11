import type { Biome } from './compositions';
import type { MusicScene } from './engine';
import type { Layer } from './styles';

// The music of a run (plan «banda sonora», part A), from what the HUD already knows: calm in the first waves, combat
// from the second layer or at the beacon, danger with under 30 % of life or in a Núcleo's later phases; the Núcleo
// brings its own piece (the deep one its own, the rest alternating by layer); a level-up choice dims it and a pause
// ducks it. While a Núcleo falls (lote 1.1) its piece holds, ducked under the fall's sound, until it bursts. Once the
// run is over (extracted or down for good) it says nothing: the stinger and the results' piece take over. The Núcleo
// also says its form and its sector, so the OST (lote 1.1, PR13) plays that sector's theme and its last-phases layer.
// Pure, so it is tested as a table.

export interface RunMood {
  hp: number;
  maxHp: number;
  phase: 'waves' | 'boss' | 'fall' | 'beacon';
  layer: number;
  status: 'running' | 'choosing' | 'extracted' | 'dead';
  boss: { phase: number } | null;
}

export function runScene(m: RunMood, biome: Biome, deep: boolean, paused: boolean): Extract<MusicScene, { kind: 'run' }> | null {
  if (m.status === 'dead' || m.status === 'extracted') return null;
  const low = m.maxHp > 0 && m.hp <= m.maxHp * 0.3;
  const fall = m.phase === 'fall';
  const onBoss = (m.phase === 'boss' && m.boss !== null) || fall;
  let intensity: Layer = 1;
  if (m.layer >= 2 || m.phase === 'beacon' || onBoss) intensity = 2;
  if (!fall && (low || (onBoss && m.boss!.phase >= 2))) intensity = 3;
  return {
    kind: 'run',
    biome,
    boss: onBoss ? { deep, form: m.layer % 2 === 1 ? 1 : 2, sector: biome } : null,
    intensity,
    choosing: m.status === 'choosing',
    paused,
    fall,
  };
}

/** Whether this layer's Núcleo is the deep one (every `deepBoss.every` layers): it has its own piece. */
export const deepLayer = (sim: { layer: number; sector: { deepBoss: { every: number } | null } }): boolean => !!sim.sector.deepBoss && sim.layer % sim.sector.deepBoss.every === 0;
