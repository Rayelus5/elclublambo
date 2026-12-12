// @galaxy/sim: the deterministic run simulation (GDD §5, §18.4). Isomorphic: no DOM, no Node APIs, no clocks.
export { SIM_VERSION, TICK_HZ, ticks } from './version';
export { Rng } from './math/rng';
export { ANGLE_STEPS, angleTo, cosA, degToSteps, sinA } from './math/trig';
export { diminish } from './math/stack';
export * from './content/index';
export * from './types';
export type { SimEvent } from './events';
export { createSim, step } from './sim';
export { runSummary, stateHash } from './summary';
export { SpatialGrid } from './world/grid';
export { createPool, type Pool } from './world/pool';
export * from './world/pools';
export { deriveStats, refreshStats, relicHooks, type StatBonus } from './systems/stats';
export { applyOffer, baseOf, capFloor, capLootUpTo, evolutionsFor, offerFor } from './systems/upgrades';
export { gainXp, xpFor } from './systems/xp';
export { dealDamage, killEnemy } from './systems/combat';
export {
  angleDiff,
  ELITE_CODE,
  fireFoeBullet,
  foeSource,
  hitsFront,
  nearestProbe,
  NO_SCALE,
  probesCentre,
  spawnEnemy,
  spawnPoint,
  STATE,
  statusHooks,
  updateEnemies,
  type Scale,
} from './systems/enemies';
export { accountFactor, aliveCap, coreAccountDamage, coreAccountLife, curseOf, direct, holdLife, layerCrowd, layerSeconds, levelFactor, lifeGrowth, relocate, scaleAt, spawnRate, swarmWeight, teamAccountLevel, teamLevel, truceGrowth } from './systems/director';
export { despawns, dropPickup, pickupLeft } from './systems/pickups';
export { type DecayResource, lootKeep, updateLootDecay } from './systems/loot-decay';
export { damageProp, PROP_CHUNK, propsAt, syncProps } from './systems/props';
export { satelliteSignalsUpTo, type SatelliteState, type WorldEventPlan, type WorldState, worldSchedule } from './systems/world-events';
export { coopFactor, playersIn } from './systems/coop';
export { DASH, MOVE, PICK, PICK_SEQ, PRESENCE } from './log';
export { type DashRules, dashRules } from './systems/dash';
export { CoopFeed } from './coop-feed';
export { bodyHarm, hazardHurt, hurtProbe, PROBE_RADIUS, shieldCapacity, staticHurt } from './systems/probes';
export { healBlocked, healBudget, healProbe } from './systems/healing';
export { updateStillness } from './systems/stillness';
export { type ActiveEvent, endRunEvents, type EventPlan, eventLootUpTo, eventReward, eventsForLayer, isLoot, startEvent, updateRunEvents } from './systems/run-events';
export { type ActiveSet, activeSets, type PossibleSet, possibleSets } from './systems/sets';
export {
  AREA,
  fireWeapons,
  hitArea,
  nearestEnemies,
  persistentFor,
  SHOT,
  shotHooks,
  spawnArea,
  spawnShot,
  updateAreas,
  updateShots,
  weaponDef,
} from './systems/weapons';
export {
  applyElement,
  critBonus,
  damageFactor,
  elementCode,
  elementOf,
  invertNearby,
  plainDamage,
  relicElement,
  resolveElement,
  tickStatuses,
} from './systems/elements';
export { describeRelic, relicBonuses, relicSkill, relicVision, TYPE_FAMILY, updateRelics, type RelicSkill } from './systems/relics';
export { activeBeams, bossAway, bossDef, bossIdAt, type CoreBeam, coreForms, coreLevelFactor, coreSpawnDamage, coreSpawnLife, GRAVITY_CAP, spawnBoss, updateBoss } from './systems/boss';
export { type CoreAt, coreDamageAt, coreLifeAt, type Difficulty, difficultyAt, type DifficultyPoint } from './calculator';
export { updateBlasts } from './systems/blasts';
export { nextLayer, updateLayer } from './systems/layers';
export { burstCore, fallProgress, startFall, updateFall } from './systems/fall';
export { createFrost, iceRadius, iceSlow, leaveIce, markFrost, onIce, updateFrost, walkFactor } from './systems/frost';
export { hudSnapshot, type HudSnapshot } from './snapshot';
export { createLiveReplayer, createReplayer, decodeEvents, decodeLog, encodeEvents, encodeLog, fromBase64, type LiveReplayer, logTicks, replay, type Replayer, toBase64 } from './recording';
export { botInput, botPick } from './bot';
export { type BotRun, type BotRunOptions, playBot } from './bot-run';
export {
  debugClear,
  debugEvent,
  debugGrant,
  debugHeal,
  debugInfo,
  debugLevelUp,
  debugLose,
  debugSkipLayer,
  debugSummonCore,
  type DebugGrant,
  type DebugInfo,
  type DebugResult,
  setGod,
} from './debug';
