import type { WorldState } from './systems/world-events';
import type { StatBonus } from './systems/stats';
import type { AnomalyDef, Content, ElementId, ProbeDef, SectorDef } from './content/types';
import type { SimEvent } from './events';
import type { Rng } from './math/rng';
import type { SpatialGrid } from './world/grid';
import type { AreaPool, EnemyPool, FoeShotPool, PickupPool, PropPool, ShotPool } from './world/pools';

/**
 * One probe's input for one tick (GDD §5.2, §5.7). `mx, my`: movement, whole numbers in [−127, 127] (keyboard: ±127;
 * a stick: quantised). `aim`: −1 automatic, else an angle step in [0, 4096). `pick`: −1, or the index of the
 * level-up option to take.
 */
export interface ProbeInput {
  mx: number;
  my: number;
  aim: number;
  pick: number;
  /** Co-op: the offer the pick answers (its sequence number, mod 256); a pick for another offer is dropped. */
  offer?: number;
  /** Co-op: the player's presence (sticky): 0 here, 1 away (disconnected), 2 left the run for good. */
  presence?: number;
  /**
   * A dash asked for on this tick (SHIFT, Space or the pad's A; SIM 1.12.0), with the pointer's angle step at the press
   * (−1: none) for a probe standing still. Absent: no dash.
   */
  dash?: number;
}

/**
 * The player's dash (systems/dash.ts): charges ready, ticks until the next one comes back (0 while full), ticks before
 * another is allowed, and the dash in course (ticks left, 0 when none, and its direction as an angle step).
 */
export interface DashState {
  charges: number;
  recharge: number;
  pause: number;
  t: number;
  dir: number;
}

/**
 * The co-op rules of a run (multiplayer plan, phase 4), snapshotted by the server at its start like the anomaly. In
 * co-op the world never pauses: each player has `pickSeconds` to take a card (then one is taken for them); a probe at
 * 0 life falls and waits `downSeconds` to be revived by a teammate staying within `reviveRadius` for
 * `reviveSeconds`; if nobody comes it is out until the next layer. The arrays scale by the players still in the run
 * (index = players − 1), and `limits` multiplies the shared pools.
 */
export interface CoopRules {
  pickSeconds: number;
  downSeconds: number;
  reviveSeconds: number;
  reviveRadius: number;
  /** Life (fraction of max) and invulnerability (seconds) on coming back. */
  reviveHp: number;
  reviveInvuln: number;
  enemyHp: number[];
  enemyDamage: number[];
  density: number[];
  bossHp: number[];
  limits: { shots: number; areas: number; pickups: number };
}

export const DEFAULT_COOP_RULES: CoopRules = Object.freeze({
  pickSeconds: 15,
  downSeconds: 30,
  reviveSeconds: 3,
  reviveRadius: 28,
  reviveHp: 0.5,
  reviveInvuln: 2,
  enemyHp: [1, 1.5, 2, 2.5],
  enemyDamage: [1, 1.1, 1.15, 1.2],
  density: [1, 1.4, 1.75, 2.1],
  bossHp: [1, 1.8, 2.6, 3.4],
  limits: { shots: 2, areas: 2, pickups: 1.5 },
}) as CoopRules;

/** Where a probe stands in a co-op run: up, fallen (waiting for a revive), out (until the next layer), away
 * (disconnected) or left (gone for good). In solo it is always 'up' while alive. */
export type ProbeLife = 'up' | 'down' | 'out' | 'away' | 'left';

export const IDLE: ProbeInput = Object.freeze({ mx: 0, my: 0, aim: -1, pick: -1 });

/** An equipped galaxy as the run sees it (the server's snapshot at run start, GDD §14.7). */
export interface RelicInput {
  id: string;
  seed: string;
  /** 0 common … 4 legendary, 5 mythic. */
  tier: number;
  level: number;
  traits: Record<string, string>;
}

export interface SimOptions {
  /** The server's run seed (64-bit, decimal). */
  seed: string;
  content: Content;
  sector: string;
  /**
   * Each probe with its relics, its level's bonuses (one more stat source, GDD §6) and the starting-weapon variant it
   * chose (null or absent: the base weapon). The server snapshots all three at the start of the run. `accountLevel`
   * (beta 1.2, SIM 1.24.0): the player's account level then, which makes the enemies tougher (content.accountScaling);
   * absent, level 1.
   */
  probes: { probe: string; relics: RelicInput[]; bonuses?: StatBonus[]; variant?: string | null; accountLevel?: number }[];
  /** Keep the input log for replays (GDD §5.7). */
  record?: boolean;
  /** The season's anomaly (M7d-3): an id of `content.anomalies`, snapshotted at the start; absent or null, none. */
  anomaly?: string | null;
  /** A co-op run (multiplayer plan): its rules. Absent: solo, exactly as before. */
  coop?: CoopRules;
}

/** Final values after every source, cap and diminishing return (GDD §8.6). */
export interface Stats {
  maxHp: number;
  /** Units per second. */
  speed: number;
  /** Multiplier on every cooldown (≤ 1). */
  cooldown: number;
  /** Multiplier on all damage dealt. */
  damage: number;
  /** Multiplier on radii and orbits. */
  area: number;
  /** Pickup radius in units. */
  pickup: number;
  /** Extra projectiles (whole). */
  projectiles: number;
  /** Life per second. */
  regen: number;
  /** Fraction of damage taken that is ignored. */
  armor: number;
  crit: number;
  critDamage: number;
  /** Multiplier on data fragments. */
  xp: number;
  /** Multiplier on drop chances. */
  luck: number;
  /** Fraction of damage dealt that heals. */
  lifesteal: number;
  /** Multiplier on projectile speed and reach. */
  velocity: number;
  /** Multiplier on how long areas, mines, turrets, beams and puddles last. */
  duration: number;
  /** Extra pierce (whole). */
  pierce: number;
  /** Multiplier on element chance, status time and reaction damage. */
  elemental: number;
  /** Recharging shield, as a fraction of max life. */
  barrier: number;
  /** More enemies and more loot (fraction). */
  curse: number;
  /** Chance to phase through a hit (Fase cuántica, Nov plan B2). */
  evasion: number;
  /** Extra damage to Núcleos and elites (Cazanúcleos). */
  bossDamage: number;
  /** Ordinary enemies at or under this fraction of their life are finished off (Protocolo de purga). */
  execute: number;
  /** How hard every hit pushes an enemy away (Repulsor). */
  knockback: number;
  /** Extra damage while moving (Inercia). */
  movingDamage: number;
}

/** What a resource card at the level cap gives (SIM 1.28.0). */
export type LootId = 'coins' | 'dust' | 'components' | 'signal';

/**
 * A level-up card. `evolve`: the evolution `id` replaces its base weapon (GDD §5.3). `loot` (SIM 1.28.0, at the level
 * cap beside the repair): `amount` of a resource into the layer's bag.
 */
export type Offer = { kind: 'weapon' | 'passive' | 'heal' | 'evolve'; id: string; level: number } | { kind: 'loot'; id: LootId; level: 0; amount: number };

export interface OwnedWeapon {
  id: string;
  level: number;
  /** Ticks until it fires again. */
  t: number;
  /** `echo` weapons: ticks until the repeat of the last volley (0 / absent: none pending). */
  echo?: number;
}

export interface ProbeState {
  index: number;
  def: ProbeDef;
  x: number;
  y: number;
  px: number;
  py: number;
  hp: number;
  alive: boolean;
  invulnT: number;
  /** Movement direction (angle step); kept while still. */
  facing: number;
  /** Where the probe aims: the input's angle, or the facing direction in automatic mode. */
  aim: number;
  moving: boolean;
  level: number;
  xp: number;
  xpNext: number;
  weapons: OwnedWeapon[];
  passives: { id: string; level: number }[];
  relics: RelicInput[];
  /** Bonuses from outside the run (probe level, later the lab): one more stat source. */
  upgrades: StatBonus[];
  offer: Offer[] | null;
  pendingLevels: number;
  /** Co-op: the open offer's sequence number and the tick it is taken for the player. */
  offerSeq: number;
  offerUntil: number;
  /** Co-op: up, down, out, away or left; and while down, ticks left and the revive's progress (ticks). */
  life: ProbeLife;
  downT: number;
  reviveT: number;
  /** Co-op: teammates revived and times fallen (results). */
  revives: number;
  downs: number;
  stats: Stats;
  /** Damage absorbed before life (elliptical relics). */
  shield: number;
  /** The player's dash (SIM 1.12.0). */
  dash: DashState;
  kills: number;
  /** Per-probe state of later systems (relic cooldowns, buffs…). */
  fx: Record<string, number>;
  /** «La Estática te alcanza» (2026-11-16): where it has been standing and for how many ticks. */
  still: { x: number; y: number; t: number };
  /** Life it may still steal now (2026-11-16): refills by the healing budget each tick. */
  healBank: number;
  /** The player's account level at the start of the run (beta 1.2, SIM 1.24.0): 1 when the options had none. */
  accountLevel: number;
  /**
   * What took its life the last time it ran out (beta 1.2): the harm's kind and source and the tick; null while it has
   * never fallen. Only for the results and the balance page: never hashed, nothing in the run reads it.
   */
  death: Death | null;
}

/**
 * What hurt a probe (beta 1.2): an ordinary enemy's or an elite's body (`fauna`, `elite`), a Núcleo's body, charge or
 * beams (`core`), an enemy bullet (`shot`), a warned blast — a Núcleo's mines, barrage or rain, a meteor, a volatile's
 * death — (`blast`), an in-run hazard (`hazard`) or the Static (`static`).
 */
export type HarmKind = 'fauna' | 'elite' | 'core' | 'shot' | 'blast' | 'hazard' | 'static';
export const HARM_KINDS = ['fauna', 'elite', 'core', 'shot', 'blast', 'hazard', 'static'] as const satisfies readonly HarmKind[];

/** A harm and its source: the content id of the enemy, Núcleo or event kind (null for the Static or when unknown). */
export interface Harm {
  by: HarmKind;
  source: string | null;
}

/** A probe's death (beta 1.2): its harm and the tick it came. */
export interface Death extends Harm {
  tick: number;
}

/** Who dealt a hit (for statuses, lifesteal and kill credit). */
export interface HitSource {
  probe: number;
  weapon: string | null;
  relic: number | null;
  element: ElementId | null;
  /** Where the hit comes from (armoured fronts); the probe's position when absent. */
  x?: number;
  y?: number;
  /**
   * A jump from another enemy (2026-11-28, «Rayos que se ven»): where it jumped from and, for an element's or a
   * reaction's jump, whose jump it is. Render only: the hit event carries them to the arena's bolt, nothing reads them.
   */
  fx?: number;
  fy?: number;
  fe?: ElementId;
}

export type SimStatus = 'running' | 'choosing' | 'extracted' | 'dead';
/** A layer's phases: its waves, its Núcleo, the Núcleo's fall (lote 1.1, SIM 1.22.0) and the extraction beacon. */
export type Phase = 'waves' | 'boss' | 'fall' | 'beacon';

export interface BossState {
  /** Slot in the enemy pool. */
  index: number;
  def: string;
  phase: number;
  /**
   * Ticks until the next pattern, the pattern cursor and the running pattern (spiral, charge…). Nov plan B4: a laser
   * keeps the signed turn of its beam in `arc`; a closing ring, its centre in `x`, `y`. Lote 1.1: a cross keeps its turn
   * in `arc` too, and replicas their centre in `x`, `y`.
   */
  t: number;
  cursor: number;
  active: { kind: string; t: number; a: number; arc?: number; x?: number; y?: number } | null;
  /** Lote 1.1 (SIM 1.23.0): true from a combo's first attack until the one it chains into is fired (the HUD's chip). */
  chain: boolean;
  /**
   * Beta 1.2 S2 (SIM 1.25.0): its damage factor by the players' account level (`coreAccountDamage`), read when it spawned
   * and kept for the whole fight, like its life. 1 in a sector without `coreAccount`.
   */
  harm: number;
}

/** A warned blast waiting to go off (systems/blasts.ts). */
export interface Blast {
  x: number;
  y: number;
  radius: number;
  damage: number;
  /** The tick it goes off. */
  at: number;
  /** Whose it is (beta 1.2, the death cause): a Núcleo's id, or the event kind (`meteors`). Never hashed. */
  source?: string | null;
}

/**
 * The Núcleo's fall (lote 1.1, SIM 1.22.0): from the killing blow at `start` (a tick) for `total` ticks the fight is
 * stopped where it fell (x, y), its wave dissolves the fauna, and then it bursts (systems/fall.ts). `deep` for a deep
 * Núcleo, which falls for longer.
 */
export interface FallState {
  x: number;
  y: number;
  boss: string;
  deep: boolean;
  start: number;
  total: number;
}

/** A patch of ice of the Escarcha anomaly (SIM 1.22.0): where, how big when laid, and the tick it was laid. */
export interface IcePatch {
  x: number;
  y: number;
  radius: number;
  born: number;
}

/** The anomaly's ice (systems/frost.ts): a ring of at most `frost.max` patches, `next` the one the next replaces. */
export interface FrostState {
  patches: IcePatch[];
  next: number;
}

export interface BeaconState {
  x: number;
  y: number;
  /** Ticks left before it closes. */
  t: number;
  hold: number;
  holdNeeded: number;
  radius: number;
}

export interface InputLog {
  probes: number;
  /** Delta-free event list: [tick, probe, kind (0 move, 1 pick), a, b, c]. */
  events: number[];
}

export interface Sim {
  readonly opts: SimOptions;
  readonly content: Content;
  readonly sector: SectorDef;
  /** The season's anomaly for this run (M7d-3), or null. */
  readonly anomaly: AnomalyDef | null;
  tick: number;
  status: SimStatus;
  layer: number;
  phase: Phase;
  phaseTick: number;
  /** `frost` (SIM 1.22.0) is only drawn from with the Escarcha anomaly: runs without it play as before. */
  rng: { spawn: Rng; combat: Rng; loot: Rng; offer: Rng; ai: Rng; relic: Rng; frost: Rng };
  probes: ProbeState[];
  enemies: EnemyPool;
  shots: ShotPool;
  foeShots: FoeShotPool;
  pickups: PickupPool;
  areas: AreaPool;
  grid: SpatialGrid;
  /** Breakable props of the ground, the grid that finds them and which chunks are live or broken (systems/props.ts). */
  props: PropPool;
  propGrid: SpatialGrid;
  terrain: TerrainState;
  boss: BossState | null;
  /** The Núcleo's fall while it lasts (phase `fall`), else null. */
  fall: FallState | null;
  /** The Escarcha anomaly's ice, or null without it. */
  frost: FrostState | null;
  beacon: BeaconState | null;
  /** Warned blasts in the order they were laid. */
  blasts: Blast[];
  /** Coins, star dust, components and satellite signals picked up in each layer (index = layer − 1). */
  loot: LayerLoot[];
  /** What the resource cards at the level cap gave the whole run, every probe's (SIM 1.28.0; also in `loot`). */
  capLoot: CapLoot;
  /** World events from the seed (SIM 1.10.0): the schedule and the abandoned satellites drifting now. */
  world: WorldState;
  kills: number;
  bossKills: number;
  events: SimEvent[];
  log: InputLog | null;
  /** Running state of later systems (director clocks, wave cursors…). */
  clocks: Record<string, number>;
  /** Co-op rules (absent in solo) and the players the current layer is scaled for. */
  coop: CoopRules | null;
  players: number;
  /** Admin debug mode (2026-11-15), solo test runs only: set by the client between steps, never recorded or hashed. */
  debug?: { god: boolean };
}

export interface RunSummary {
  ticks: number;
  outcome: 'running' | 'extracted' | 'dead';
  /** Deepest layer reached. */
  depth: number;
  kills: number;
  bossKills: number;
  /** Highest probe level. */
  level: number;
  loot: LayerLoot[];
  hash: string;
  /** What killed the run's first probe (beta 1.2): null while it has never fallen. Not part of the hash. */
  death: Death | null;
  /** What the resource cards at the level cap gave (SIM 1.28.0), only when one was picked. Not part of the hash. */
  capLoot?: CapLoot;
}

/** The resource cards picked at the level cap (SIM 1.28.0): how many, and what they gave (already in the bags). */
export interface CapLoot {
  picks: number;
  coins: number;
  dust: number;
  components: number;
  signals: number;
}

export interface LayerLoot {
  coins: number;
  dust: number;
  components: number;
  /** Signals from abandoned satellites (SIM 1.10.0; world events). */
  signals: number;
}

/** The chunks whose props are live (sorted keys) and, per chunk, a bit for each prop already broken. */
export interface TerrainState {
  live: number[];
  broken: Map<number, number>;
}
