import type { ElementId, EventKind } from './content/types';

/**
 * What happened during one `step`, for the renderer (effects), the sound and the HUD. The list is emptied at the
 * start of every step; a frame that runs several steps reads them after each one.
 */
export type SimEvent =
  /**
   * A hit on the enemy at (x, y). A jump from another enemy (2026-11-28) also says where it jumped from (fx, fy) and,
   * for an element's or a reaction's jump, whose jump it is (fe): the arena draws its bolt. Render only.
   */
  | { t: 'hit'; x: number; y: number; amount: number; crit: boolean; element: ElementId | null; fx?: number; fy?: number; fe?: ElementId }
  | { t: 'kill'; x: number; y: number; enemy: string; elite: boolean }
  | { t: 'hurt'; probe: number; amount: number }
  // `cap`: a resource card picked at the level cap (SIM 1.28.0), not something on the ground.
  | { t: 'pickup'; probe: number; kind: 'xp' | 'coin' | 'dust' | 'repair' | 'magnet' | 'component' | 'signal'; value: number; cap?: true }
  /** An abandoned satellite (SIM 1.10.0) came drifting by, broke (it drops a signal) or drifted away. */
  | { t: 'satellite'; what: 'appear' | 'break' | 'gone'; x: number; y: number }
  /** A breakable prop of the ground broke (systems/props.ts). */
  | { t: 'propBreak'; x: number; y: number; look: number }
  /**
   * A mythic relic's singularity (plan «rareza Mítica» M2) opened at (x, y), pulling within `radius`, or collapsed there,
   * hitting within `radius`.
   */
  | { t: 'singularity'; probe: number; what: 'open' | 'collapse'; x: number; y: number; radius: number }
  /**
   * A relic's anomaly went off (a negative glitch, render only): `blink` threw the probe from (fx, fy) to (tx, ty),
   * `freeze` froze what was within `radius`, `strike` hit the enemies at `targets` (x, y pairs).
   */
  | { t: 'anomaly'; probe: number; what: 'blink' | 'freeze' | 'strike'; fx: number; fy: number; tx: number; ty: number; radius: number; targets: number[] }
  /**
   * The player's dash (SIM 1.12.0): from (fx, fy) to (tx, ty) over `ticks`, for the effects; `comet` when a comet relic
   * makes it hit what it crosses.
   */
  | { t: 'dash'; probe: number; kind: 'player' | 'comet'; fx: number; fy: number; tx: number; ty: number; ticks: number }
  | { t: 'levelUp'; probe: number; level: number }
  | { t: 'evolve'; probe: number; from: string; to: string }
  | { t: 'fire'; weapon: string; x: number; y: number }
  /**
   * A warning before a strike. Nov plan B4: `laser` is a beam `radius` long from (x, y) along `angle` that will turn `arc`
   * steps (signed); `closing` is a ring of `radius` around (x, y) closing in, its way out `arc` steps wide around `angle`.
   * Lote 1.1 (SIM 1.23.0): `gravity` is the Core's well of `radius` round (x, y), pulling once its first `arc` ticks are
   * over and firing its ring of `count` when the warning ends; `shadows` are `count` replicas `radius` from (x, y), the
   * first at `angle` and the rest evenly round, each aiming a fan `arc` steps wide at (x, y); `cross` is `count` beams
   * `radius` long from (x, y), the first along `angle` and the rest evenly round, that will turn `arc` steps (signed);
   * `rain` is a blast of `radius` at (x, y), where the probe was heading.
   */
  | {
      t: 'telegraph';
      kind: 'charge' | 'burst' | 'explode' | 'lance' | 'blink' | 'laser' | 'closing' | 'meteor' | 'gravity' | 'shadows' | 'cross' | 'rain';
      x: number;
      y: number;
      angle: number;
      ticks: number;
      radius: number;
      arc?: number;
      count?: number;
    }
  /** A healer's or corruptor's pulse (GDD §5.5). */
  | { t: 'support'; x: number; y: number; range: number; effect: 'heal' | 'shield' }
  /** A warned teleport has landed (fauna or a Core). */
  | { t: 'blink'; fx: number; fy: number; tx: number; ty: number }
  /** A warned blast (a Core's mines) has gone off. */
  | { t: 'blast'; x: number; y: number; radius: number }
  | { t: 'bossSpawn'; boss: string; layer: number }
  | { t: 'bossPhase'; phase: number }
  /** Lote 1.1 (SIM 1.23.0): the Núcleo chains its next attack after this one (its phase's `combo`). */
  | { t: 'bossCombo'; phase: number }
  /** The killing blow (lote 1.1, SIM 1.22.0): the Núcleo `boss` falls at (x, y) and bursts `ticks` later. */
  | { t: 'bossDown'; x: number; y: number; boss: string; ticks: number }
  /** The fall's wave dissolved these enemies this tick: x, y and type (index in content.enemies) of each, in a row. */
  | { t: 'dissolve'; x: number; y: number; enemies: number[] }
  /** The fallen Núcleo bursts at (x, y): its loot is on the ground and the beacon opens (in the same tick). */
  | { t: 'coreBurst'; x: number; y: number; boss: string }
  /** The Escarcha anomaly (SIM 1.22.0): a probe stepped on ice or off it. */
  | { t: 'frost'; probe: number; on: boolean }
  | { t: 'beaconOpen'; x: number; y: number }
  | { t: 'beaconClosed' }
  | { t: 'layer'; layer: number }
  | { t: 'extracted' }
  | { t: 'probeDown'; probe: number }
  /** Co-op: a fallen probe is back on its feet (`by`: who revived it), out until the next layer, back in, away. */
  | { t: 'probeRevived'; probe: number; by: number }
  | { t: 'probeOut'; probe: number }
  | { t: 'probeBack'; probe: number }
  | { t: 'presence'; probe: number; life: 'up' | 'away' | 'left' }
  /** Co-op: the time to pick ran out and a card was taken for the player. */
  | { t: 'offerAuto'; probe: number; index: number }
  | { t: 'element'; x: number; y: number; element: ElementId }
  | { t: 'reaction'; id: string; x: number; y: number }
  | { t: 'quirk'; probe: number; kind: string }
  /** Fase cuántica (Nov plan B2): a hit went through the probe without harm. */
  | { t: 'evade'; probe: number }
  /**
   * Beta 1.2 (SIM 1.24.0): a step of the loot decay reached — the enemies' `res` drops `keep` (0–1) of what it did. Once
   * per step, for PERKINS and the HUD; never part of the state.
   */
  | { t: 'lootFade'; res: 'coins' | 'dust'; keep: number }
  /** «La Estática te alcanza» (2026-11-16): the warning, the start of the harm, leaving the area; and a tick for sound. */
  | { t: 'static'; probe: number; what: 'warn' | 'start' | 'stop' }
  | { t: 'staticTick'; probe: number }
  /** In-run events (2026-11-16): one comes, is completed (with what it dropped), fails or ends with the Núcleo. */
  | { t: 'worldEvent'; kind: EventKind; what: 'appear' | 'done' | 'fail' | 'end'; x: number; y: number; coins?: number; dust?: number; components?: number };
