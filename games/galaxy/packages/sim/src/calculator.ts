import { createSim } from './sim';
import { bossDef, bossIdAt, coreForms, coreSpawnLife } from './systems/boss';
import { holdLife, scaleAt } from './systems/director';
import { lootKeep } from './systems/loot-decay';
import type { Content } from './content/types';
import { type CoopRules, DEFAULT_COOP_RULES, type Sim } from './types';

// The panel's difficulty calculator (beta 1.2, E2; «Equilibrio»): how tough a sector's fauna and Núcleos are at a point
// of a run. Nothing is computed here: a throwaway sim is built with the real constructor, set to that point as the run
// would have it (its tick, layer, team level and truce), and read with the run's own functions (`scaleAt`, the Núcleo's
// `coreSpawnLife`, `lootKeep`). A change in the director or in the content shows here with no change to this file.
// Pure: it never touches the content it is given, and nothing it builds outlives the call.

/** A point of a run to read: its minute, layer and team level, and who plays it. */
export interface DifficultyPoint {
  /** Minutes since the run began (the minute's whole tick). */
  minute: number;
  /** The layer, from 1. */
  layer: number;
  /** The team's in-run level (the highest among the players still in). */
  teamLevel: number;
  /** Each player's account level, one per player (a missing one counts as level 1). */
  accountLevels: readonly number[];
  /** Players in the run, from 1 (solo); from 2 the run is a group's, scaled by `coop`. */
  players: number;
  /** The season's anomaly (an id of `content.anomalies`), or none. */
  anomaly?: string | null;
  /** The group's rules (the live config `coop`); the built-in ones when absent. Unused in solo. */
  coop?: CoopRules;
}

/** One Núcleo form of the sector, with the life it would come with at that point. */
export interface CoreAt {
  id: string;
  /** One of the deep Núcleo's forms. */
  deep: boolean;
  hp: number;
}

/** What the calculator reads at a point of a run in one sector. */
export interface Difficulty {
  /** The fauna's life and damage multipliers (× its own), as an enemy spawned then would take them. */
  hp: number;
  damage: number;
  /** The Núcleo that comes at that layer (`bossIdAt`). */
  core: string;
  /** Every form of the sector (`coreForms`), each with its life there. */
  cores: CoreAt[];
  /** Share of their coins the enemies drop at that minute (0–1, `lootKeep`). */
  coinKeep: number;
}

/**
 * The throwaway run at `at`: as many probes as players, each with its account level, the team at its level, on its
 * layer and minute. The truce of life keeps the growth of its first tick (`holdLife`): a point inside or past it is read
 * as a run that was already on this layer and level when it began.
 */
function simAt(content: Content, sectorId: string, at: DifficultyPoint): Sim {
  const players = Math.max(1, Math.floor(at.players));
  const probe = content.probes[0]?.id ?? '';
  const sim = createSim({
    seed: '0',
    content,
    sector: sectorId,
    anomaly: at.anomaly ?? null,
    probes: Array.from({ length: players }, (_, i) => ({ probe, relics: [], accountLevel: at.accountLevels[i] ?? 1 })),
    ...(players > 1 ? { coop: at.coop ?? DEFAULT_COOP_RULES } : {}),
  });
  const level = Math.max(1, Math.floor(at.teamLevel));
  for (const p of sim.probes) p.level = level;
  sim.layer = Math.max(1, Math.floor(at.layer));
  const tick = Math.max(0, Math.round(at.minute * 3600));
  const holdFrom = Math.ceil(sim.sector.scaling.hpHoldFrom * 3600);
  if (tick >= holdFrom) {
    sim.tick = holdFrom;
    holdLife(sim);
  }
  sim.tick = tick;
  sim.clocks['layerStart'] = tick;
  return sim;
}

/**
 * The life `bossId` would come with on the sim's layer. With `coreRise` every Núcleo keeps a floor from the one before,
 * so the Núcleos of the layers before (each its own form) come first, through the same path.
 */
function coreLifeOn(sim: Sim, bossId: string): number {
  const def = sim.content.bosses.find((b) => b.id === bossId);
  if (!def) throw new RangeError('unknown_boss:' + bossId);
  const layer = sim.layer;
  delete sim.clocks['coreHp'];
  for (let l = 1; l < layer; l++) {
    sim.layer = l;
    const before = bossDef(sim);
    if (before) coreSpawnLife(sim, before);
  }
  sim.layer = layer;
  return coreSpawnLife(sim, def);
}

/**
 * How tough sector `sectorId` is at a point of a run: the fauna's life and damage multipliers, every Núcleo form's life
 * and the coins the enemies keep dropping. Throws a RangeError for a sector or an anomaly the content does not have.
 */
export function difficultyAt(content: Content, sectorId: string, at: DifficultyPoint): Difficulty {
  const sim = simAt(content, sectorId, at);
  const scale = scaleAt(sim);
  return {
    hp: scale.hp,
    damage: scale.damage,
    core: bossIdAt(sim.sector, sim.layer),
    cores: coreForms(sim.sector).map((f) => ({ ...f, hp: coreLifeOn(sim, f.id) })),
    coinKeep: lootKeep(sim, 'coins'),
  };
}

/** The life the Núcleo `bossId` would come with at that point of a run in sector `sectorId` (as in `difficultyAt`). */
export function coreLifeAt(content: Content, sectorId: string, at: DifficultyPoint, bossId: string): number {
  return coreLifeOn(simAt(content, sectorId, at), bossId);
}
