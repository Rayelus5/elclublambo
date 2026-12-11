import type { BossDef, BossPattern, SectorDef } from '../content/types';
import { angleTo, ANGLE_STEPS, cosA, degToSteps, sinA } from '../math/trig';
import type { BossState, Sim } from '../types';
import { ticks } from '../version';
import { coreAccountDamage, coreAccountLife, scaleAt, teamLevel } from './director';
import { angleDiff, fireFoeBullet, nearestProbe, probesCentre, spawnEnemy } from './enemies';
import { hurtProbe, PROBE_RADIUS } from './probes';
import { coopFactor } from './coop';
import { walkFactor } from './frost';

// The Static Core (GDD §5.5): a boss with phases that change with its life, and a cycle of patterns that are always
// announced before they hit (a burst warning, the wind-up of a charge, the line of a laser, the marks on the ground).
// Lote 1.1 (SIM 1.23.0): four more — a gravity pulse, replicas that fire with it, a turning cross of beams and a rain of
// blasts where the probe is going — and combos: in its last phases every few attacks it chains the next one after a
// short gap, still warned.

const SPAWN_DISTANCE = 260;
/** A gravity pulse never pulls faster than this share of the slowest probe's walk: one can always walk out. */
export const GRAVITY_CAP = 0.8;
/** How far past the probe's spot the replicas' bullets fly before they die (u): the gaps stay clear beyond it. */
const SHADOW_PAST = 24;

/**
 * The Core of `layer` in `sector` (GDD §5.5; Nov plan B4): every `every` layers its deep Core, which takes the forms of
 * its cycle by how many times it has come; any other layer, the sector's forms in turn, the deep layers not counting
 * (with a deep Core every 4: 1, 2, 3, deep, 1, 2, 3, deep…). Without cycles, always `boss` (content published before).
 */
export function bossIdAt(sector: SectorDef, layer: number): string {
  const deep = sector.deepBoss;
  if (deep && layer % deep.every === 0) {
    const cycle = deepCycle(deep);
    return cycle[(layer / deep.every - 1) % cycle.length]!;
  }
  const cycle = coreCycle(sector);
  const skipped = deep ? Math.floor((layer - 1) / deep.every) : 0;
  return cycle[(layer - 1 - skipped) % cycle.length]!;
}

/** The sector's Núcleo forms in turn (Nov plan B4): its cycle, or only `boss` without one (content published before). */
function coreCycle(sector: SectorDef): string[] {
  return sector.bossCycle?.length ? sector.bossCycle : [sector.boss];
}

/** The deep Núcleo's forms in turn: its cycle, or only its `boss`. */
function deepCycle(deep: NonNullable<SectorDef['deepBoss']>): string[] {
  return deep.cycle?.length ? deep.cycle : [deep.boss];
}

/**
 * Every Núcleo form a sector brings (the panel's calculator, beta 1.2 E2), in the order `bossIdAt` takes them: its
 * forms, then its deep Núcleo's (`deep`). A form listed twice in a cycle is given once.
 */
export function coreForms(sector: SectorDef): { id: string; deep: boolean }[] {
  const out: { id: string; deep: boolean }[] = [];
  const add = (ids: string[], deep: boolean) => {
    for (const id of ids) if (!out.some((f) => f.id === id && f.deep === deep)) out.push({ id, deep });
  };
  add(coreCycle(sector), false);
  if (sector.deepBoss) add(deepCycle(sector.deepBoss), true);
  return out;
}

/** A Núcleo's bullet `src` (beta 1.2, systems/enemies.ts `foeSource`): who fired it, for the death cause. */
function coreShot(sim: Sim, def: BossDef): number {
  return -(sim.content.bosses.indexOf(def) + 1);
}

/** The Core of the current layer (`bossIdAt`). */
export function bossDef(sim: Sim): BossDef | undefined {
  const id = bossIdAt(sim.sector, sim.layer);
  return sim.content.bosses.find((b) => b.id === id);
}

/** True while the Core is away in a blink: it neither takes nor deals damage. */
export function bossAway(sim: Sim, e: number): boolean {
  return sim.boss !== null && sim.boss.index === e && sim.boss.active?.kind === 'blink';
}

/**
 * Damage multiplier of the boss: its layer, the sector's Núcleo toughness (`coreDamage`, rising sector by sector), the
 * group and the season's anomaly (Nov plan B1: before, a Núcleo hit as hard in the hardest sector as in the first), and
 * `harm`, the players' account level in this sector (beta 1.2 S2, SIM 1.25.0; 1 without `coreAccount`, which leaves
 * every product bit for bit as before). Every hurt a Núcleo deals goes through it: contact, bullets, blasts, beams and
 * dashes. What it summons is fauna, scaled like fauna.
 */
function layerDamage(sim: Sim, def: BossDef, harm: number): number {
  return (1 + def.scaling.damagePerLayer * (sim.layer - 1)) * sim.sector.coreDamage * coopFactor(sim, 'enemyDamage') * (sim.anomaly?.enemyDamage ?? 1) * harm;
}

/** The damage multiplier of the Núcleo in play: its layer's, with the account factor it spawned with (`BossState.harm`). */
function fightDamage(sim: Sim, def: BossDef): number {
  return layerDamage(sim, def, sim.boss!.harm);
}

/**
 * The damage multiplier a Núcleo `def` comes with now (× its own damage and each attack's): its layer's, with the
 * players' account level in this sector read now. The one path for `spawnBoss` and the panel's calculator (beta 1.2 S2).
 */
export function coreSpawnDamage(sim: Sim, def: BossDef): number {
  return layerDamage(sim, def, coreAccountDamage(sim));
}

/**
 * The team's level on a Núcleo's life: 1 + coreHpPerLevel × the levels past `levelFrom`. Linear, not compounding like the
 * fauna's: a build stops growing once complete (≈ level 55), and a compounding life made the deep Núcleos of a long run
 * take minutes to fall (enemy life plan, 2026-11-15).
 */
export function coreLevelFactor(sim: Sim): number {
  const { coreHpPerLevel, levelFrom } = sim.sector.scaling;
  return 1 + coreHpPerLevel * Math.max(0, teamLevel(sim) - levelFrom);
}

/**
 * The Núcleo's life for one player, before the group and the anomaly: its own, its layer's, the sector's toughness and
 * the team's level at the Núcleos' own rate (enemy life plan, 2026-11-15). With `coreRise`, every Núcleo of the run has at least (1 + coreRise)
 * × the one before, so the form after a deep Núcleo never comes weaker. It is kept per player (`clocks.coreHp`): if
 * players leave a group, the next Núcleo shrinks with them.
 */
function coreLife(sim: Sim, def: BossDef): number {
  let hp = def.hp * (1 + def.scaling.hpPerLayer * (sim.layer - 1)) * sim.sector.enemyHp;
  const rise = sim.sector.scaling.coreRise;
  if (rise > 0) {
    hp = Math.max(hp, (sim.clocks['coreHp'] ?? 0) * (1 + rise));
    sim.clocks['coreHp'] = hp;
  }
  // The team's level multiplies after the rise, so a level that drops (a player who left) is not kept in the floor.
  return hp * coreLevelFactor(sim);
}

/**
 * The life a Núcleo `def` comes with now: its own (`coreLife`, which keeps the floor for the next one in
 * `clocks.coreHp`), then the players' account level (beta 1.2; S2: the sector's own `coreAccountLife`) outside that
 * floor, the group and the anomaly. The one path for `spawnBoss` and the panel's calculator (beta 1.2 E2), so both
 * always agree.
 */
export function coreSpawnLife(sim: Sim, def: BossDef): number {
  return coreLife(sim, def) * coreAccountLife(sim) * coopFactor(sim, 'bossHp') * (sim.anomaly?.enemyHp ?? 1);
}

/**
 * A full enemy pool must not keep the Núcleo away: the run would stay in its phase forever, neither won nor lost. Fauna
 * leaves (no loot) and the Núcleo takes its slot (enemy life plan, 2026-11-15). Which one (2026-11-16): plain fauna
 * first — an elite or an enemy held by a harpoon only when there is no other, never a volatile with its fuse lit — and
 * the one farthest from its NEAREST living probe (in a group, the centre between two players can be right beside one).
 */
function makeRoom(sim: Sim): number {
  const en = sim.enemies;
  const anchors = sim.probes.filter((p) => p.alive);
  const centre = probesCentre(sim);
  let far = -1;
  let best = -1;
  let rank = 2;
  for (let e = 0; e < en.top; e++) {
    if (!en.alive[e] || en.boss[e] || en.fuseT[e]! > 0) continue;
    const r = en.elite[e] === 0 && en.held[e] === 0 && en.bounty[e] === 0 ? 0 : 1;
    if (r > rank) continue;
    let d = Infinity;
    if (anchors.length === 0) {
      const dx = en.x[e]! - centre.x;
      const dy = en.y[e]! - centre.y;
      d = dx * dx + dy * dy;
    }
    for (const p of anchors) {
      const dx = en.x[e]! - p.x;
      const dy = en.y[e]! - p.y;
      const q = dx * dx + dy * dy;
      if (q < d) d = q;
    }
    if (r < rank || d > best) {
      rank = r;
      best = d;
      far = e;
    }
  }
  if (far < 0) return -1;
  en.kill(far);
  return en.spawn();
}

export function spawnBoss(sim: Sim): void {
  const def = bossDef(sim);
  if (!def) return;
  const en = sim.enemies;
  let i = en.spawn();
  if (i < 0) i = makeRoom(sim);
  if (i < 0) return;
  const c = probesCentre(sim);
  const a = sim.rng.spawn.int(ANGLE_STEPS);
  const hp = coreSpawnLife(sim, def);
  // Beta 1.2 S2: its damage by the account level, read now like its life and kept for the fight.
  const harm = coreAccountDamage(sim);
  en.type[i] = sim.content.bosses.indexOf(def);
  en.boss[i] = 1;
  en.x[i] = c.x + cosA(a) * SPAWN_DISTANCE;
  en.y[i] = c.y + sinA(a) * SPAWN_DISTANCE;
  en.px[i] = en.x[i]!;
  en.py[i] = en.y[i]!;
  en.hp[i] = hp;
  en.maxHp[i] = hp;
  en.radius[i] = def.radius;
  en.speed[i] = def.speed;
  en.damage[i] = def.damage * layerDamage(sim, def, harm);
  en.facing[i] = angleTo(c.x - en.x[i]!, c.y - en.y[i]!);
  sim.boss = { index: i, def: def.id, phase: 0, t: ticks(def.phases[0]!.interval), cursor: 0, active: null, chain: false, harm };
  sim.events.push({ t: 'bossSpawn', boss: def.id, layer: sim.layer });
}

function patternFor(def: BossDef, phase: number, cursor: number): BossPattern {
  const list = def.phases[phase]!.patterns;
  return list[cursor % list.length]!;
}

function fire(sim: Sim, def: BossDef, p: BossPattern): void {
  const b = sim.boss!;
  const en = sim.enemies;
  const x = en.x[b.index]!;
  const y = en.y[b.index]!;
  const dmg = fightDamage(sim, def);
  const target = nearestProbe(sim, x, y);
  const aim = target ? angleTo(target.x - x, target.y - y) : en.facing[b.index]!;
  switch (p.kind) {
    case 'radial':
      for (let k = 0; k < p.count; k++) fireFoeBullet(sim, x, y, aim + Math.round((k * ANGLE_STEPS) / p.count), p.speed, p.damage * dmg, coreShot(sim, def));
      return;
    case 'aimed': {
      const spread = degToSteps(p.spread);
      for (let k = 0; k < p.count; k++) {
        const off = p.count > 1 ? Math.round((k - (p.count - 1) / 2) * (spread / (p.count - 1))) : 0;
        fireFoeBullet(sim, x, y, aim + off, p.speed, p.damage * dmg, coreShot(sim, def));
      }
      return;
    }
    case 'summon': {
      const minion = sim.content.enemies.find((e) => e.id === p.enemy);
      if (!minion) return;
      const scale = scaleAt(sim);
      for (let k = 0; k < p.count; k++) {
        const a = Math.round((k * ANGLE_STEPS) / p.count);
        spawnEnemy(sim, minion, x + cosA(a) * (en.radius[b.index]! + 14), y + sinA(a) * (en.radius[b.index]! + 14), { scale });
      }
      return;
    }
    case 'spiral':
      b.active = { kind: 'spiral', t: ticks(p.duration), a: aim };
      return;
    case 'charge':
      b.active = { kind: 'windup', t: ticks(p.windup), a: aim };
      sim.events.push({ t: 'telegraph', kind: 'charge', x, y, angle: aim, ticks: ticks(p.windup), radius: p.dashSpeed * p.dashTime });
      return;
    case 'wall': {
      // A ring with a hole somewhere: the way out is there, not behind.
      const hole = sim.rng.ai.int(ANGLE_STEPS);
      const half = degToSteps(p.gap) / 2;
      for (let k = 0; k < p.count; k++) {
        const a = aim + Math.round((k * ANGLE_STEPS) / p.count);
        if (Math.abs(angleDiff(a, hole)) <= half) continue;
        fireFoeBullet(sim, x, y, a, p.speed, p.damage * dmg, coreShot(sim, def));
      }
      return;
    }
    case 'mines': {
      if (!target) return;
      const at = sim.tick + ticks(p.delay);
      for (let k = 0; k < p.count; k++) {
        const a = sim.rng.ai.int(ANGLE_STEPS);
        // Uniform over the disc: the square root keeps them from crowding the centre.
        const r = p.spread * Math.sqrt(sim.rng.ai.float());
        const mx = target.x + cosA(a) * r;
        const my = target.y + sinA(a) * r;
        sim.blasts.push({ x: mx, y: my, radius: p.radius, damage: p.damage * dmg, at, source: def.id });
        sim.events.push({ t: 'telegraph', kind: 'explode', x: mx, y: my, angle: 0, ticks: ticks(p.delay), radius: p.radius });
      }
      return;
    }
    case 'blink': {
      const centre = target ?? { x, y };
      const a = sim.rng.ai.int(ANGLE_STEPS);
      en.tx[b.index] = centre.x + cosA(a) * p.offset;
      en.ty[b.index] = centre.y + sinA(a) * p.offset;
      b.active = { kind: 'blink', t: ticks(p.windup), a };
      sim.events.push({ t: 'telegraph', kind: 'blink', x: en.tx[b.index]!, y: en.ty[b.index]!, angle: a, ticks: ticks(p.windup), radius: en.radius[b.index]! });
      return;
    }
    case 'laser': {
      // The line points at the probe; the beam then turns to a side drawn at random, and the warning shows which.
      const arc = (sim.rng.ai.int(2) === 0 ? -1 : 1) * degToSteps(p.sweep);
      b.active = { kind: 'aim', t: ticks(p.windup), a: aim, arc };
      sim.events.push({ t: 'telegraph', kind: 'laser', x, y, angle: aim, ticks: ticks(p.windup), radius: p.length, arc });
      return;
    }
    case 'closing': {
      // Marked around where the probe stands now, with its way out at random; the bullets come when the mark is full.
      if (!target) return;
      const hole = sim.rng.ai.int(ANGLE_STEPS);
      b.active = { kind: 'closing', t: ticks(p.delay), a: hole, x: target.x, y: target.y };
      sim.events.push({ t: 'telegraph', kind: 'closing', x: target.x, y: target.y, angle: hole, ticks: ticks(p.delay), radius: p.radius, arc: degToSteps(p.gap) });
      return;
    }
    case 'barrage': {
      // A line of blasts walking from the Core towards the probe, each one warned until it goes off.
      for (let k = 0; k < p.count; k++) {
        const d = p.spacing * (k + 1);
        const mx = x + cosA(aim) * d;
        const my = y + sinA(aim) * d;
        const wait = ticks(p.delay) + k * ticks(p.step);
        sim.blasts.push({ x: mx, y: my, radius: p.radius, damage: p.damage * dmg, at: sim.tick + wait, source: def.id });
        sim.events.push({ t: 'telegraph', kind: 'explode', x: mx, y: my, angle: 0, ticks: wait, radius: p.radius });
      }
      return;
    }
    case 'gravity':
      // Its well is marked round the Core; it pulls once the warning's first part (`arc` ticks) is over.
      b.active = { kind: 'well', t: ticks(p.windup), a: 0 };
      sim.events.push({ t: 'telegraph', kind: 'gravity', x, y, angle: 0, ticks: ticks(p.windup) + ticks(p.duration), radius: p.radius, arc: ticks(p.windup), count: p.count });
      return;
    case 'shadows': {
      // The Núcleo and its replicas stand evenly round where the probe is now, the Núcleo where it stands.
      if (!target) return;
      const from = angleTo(x - target.x, y - target.y);
      const first = (from + Math.round(ANGLE_STEPS / (p.count + 1))) % ANGLE_STEPS;
      b.active = { kind: 'shadows', t: ticks(p.windup), a: first, x: target.x, y: target.y };
      sim.events.push({ t: 'telegraph', kind: 'shadows', x: target.x, y: target.y, angle: first, ticks: ticks(p.windup), radius: p.offset, arc: degToSteps(p.spread), count: p.count });
      return;
    }
    case 'cross': {
      // The probe stands halfway between two arms; the cross then turns to a side drawn at random, which the warning shows.
      const first = (aim + Math.round(ANGLE_STEPS / p.count / 2)) % ANGLE_STEPS;
      const arc = (sim.rng.ai.int(2) === 0 ? -1 : 1) * degToSteps(p.turn);
      b.active = { kind: 'crossAim', t: ticks(p.windup), a: first, arc };
      sim.events.push({ t: 'telegraph', kind: 'cross', x, y, angle: first, ticks: ticks(p.windup), radius: p.length, arc, count: p.count });
      return;
    }
    case 'rain':
      // The first blast now; the rest one every `step` while it lasts (runActive), each judged afresh.
      dropRain(sim, def, p);
      b.active = p.count > 1 ? { kind: 'rain', t: Math.max(1, ticks(p.step)) * (p.count - 1), a: 0 } : null;
      return;
  }
}

/** One blast of a rain: where the nearest probe will be `delay` s from now if it keeps this tick's velocity. */
function dropRain(sim: Sim, def: BossDef, p: Extract<BossPattern, { kind: 'rain' }>): void {
  const en = sim.enemies;
  const b = sim.boss!;
  const target = nearestProbe(sim, en.x[b.index]!, en.y[b.index]!);
  if (!target) return;
  const lead = ticks(p.delay);
  // This tick's walk (systems/probes.ts `moveProbes` ran before the boss; `settle` set px, py at its start).
  const x = target.x + (target.x - target.px) * lead;
  const y = target.y + (target.y - target.py) * lead;
  sim.blasts.push({ x, y, radius: p.radius, damage: p.damage * fightDamage(sim, def), at: sim.tick + lead, source: def.id });
  sim.events.push({ t: 'telegraph', kind: 'rain', x, y, angle: 0, ticks: lead, radius: p.radius });
}

/** The probes a pulse can move: alive, and in a group standing up. */
function standing(sim: Sim) {
  return sim.probes.filter((q) => q.alive && (!sim.coop || q.life === 'up'));
}

/**
 * A gravity pulse pulls the probes within its radius towards (x, y): `pull` u/s at the heart, nothing at the edge, and
 * never more than its `cap` (GRAVITY_CAP without one) × the slowest probe's walk right now (its speed, slowed on the
 * Escarcha's ice). Beta 1.2 (SIM 1.26.0): a `cap` above 1 lets it outrun a walk near its heart; the dash gets out.
 */
function pullProbes(sim: Sim, x: number, y: number, p: Extract<BossPattern, { kind: 'gravity' }>): void {
  const who = standing(sim);
  if (who.length === 0) return;
  // A2 (SIM 1.24.0): the walk the probe really has this tick, the slower of where it started and where it stands.
  let slowest = Infinity;
  for (const q of who) slowest = Math.min(slowest, q.stats.speed * walkFactor(sim, q));
  const cap = (p.cap ?? GRAVITY_CAP) * Math.max(0, slowest);
  for (const q of who) {
    const dx = x - q.x;
    const dy = y - q.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d >= p.radius || d < 1) continue;
    const v = Math.min(p.pull * (1 - d / p.radius), cap) / 60;
    q.x += (dx / d) * v;
    q.y += (dy / d) * v;
  }
}

/** The replicas and the Núcleo fire their fans at where the probe was; every bullet dies just past that point. */
function fireShadows(sim: Sim, def: BossDef, p: Extract<BossPattern, { kind: 'shadows' }>, act: NonNullable<BossState['active']>): void {
  const en = sim.enemies;
  const b = sim.boss!;
  const cx = act.x!;
  const cy = act.y!;
  const dmg = p.damage * fightDamage(sim, def);
  const spread = degToSteps(p.spread);
  const fan = (sx: number, sy: number, width: number) => {
    const dx = cx - sx;
    const dy = cy - sy;
    const aim = angleTo(dx, dy);
    const life = Math.max(1, ticks((Math.sqrt(dx * dx + dy * dy) + SHADOW_PAST) / p.speed));
    for (let k = 0; k < p.shots; k++) {
      const off = p.shots > 1 ? Math.round((k - (p.shots - 1) / 2) * (width / (p.shots - 1))) : 0;
      const i = fireFoeBullet(sim, sx, sy, aim + off, p.speed, dmg, coreShot(sim, def));
      if (i >= 0) sim.foeShots.ttl[i] = life;
    }
  };
  for (let k = 0; k < p.count; k++) {
    const a = act.a + Math.round((k * ANGLE_STEPS) / (p.count + 1));
    fan(cx + cosA(a) * p.offset, cy + sinA(a) * p.offset, spread);
  }
  // The Núcleo's own fan is as wide where the probe was as the replicas' are.
  const bx = en.x[b.index]!;
  const by = en.y[b.index]!;
  const far = Math.sqrt((cx - bx) * (cx - bx) + (cy - by) * (cy - by));
  fan(bx, by, far > p.offset ? Math.round((spread * p.offset) / far) : spread);
}

/** Where a laser's beam points `act.t` ticks before it ends: from its first line, turned by the share of `arc` done. */
function laserAngle(act: NonNullable<BossState['active']>, p: { duration: number }): number {
  const total = Math.max(1, ticks(p.duration));
  return act.a + Math.round(((act.arc ?? 0) * (total - act.t)) / total);
}

/** The angles of a cross's arms `act.t` ticks before it ends: evenly spaced, all turned like a laser's beam. */
function crossAngles(act: NonNullable<BossState['active']>, p: Extract<BossPattern, { kind: 'cross' }>): number[] {
  const first = laserAngle(act, p);
  return Array.from({ length: p.count }, (_, k) => (((first + Math.round((k * ANGLE_STEPS) / p.count)) % ANGLE_STEPS) + ANGLE_STEPS) % ANGLE_STEPS);
}

/** A beam burns every probe within half its width of its segment (the usual breather stops a hit every tick). */
function burnBeam(sim: Sim, def: BossDef, p: { length: number; width: number; damage: number }, angle: number): void {
  const en = sim.enemies;
  const x = en.x[sim.boss!.index]!;
  const y = en.y[sim.boss!.index]!;
  const cx = cosA(angle);
  const cy = sinA(angle);
  const r = p.width / 2 + PROBE_RADIUS;
  for (const probe of sim.probes) {
    if (!probe.alive) continue;
    const dx = probe.x - x;
    const dy = probe.y - y;
    const along = Math.min(p.length, Math.max(0, dx * cx + dy * cy));
    const ox = dx - cx * along;
    const oy = dy - cy * along;
    if (ox * ox + oy * oy <= r * r) hurtProbe(sim, probe, p.damage * fightDamage(sim, def), { by: 'core', source: def.id });
  }
}

/** A Core's beam while it burns, for the renderer. */
export interface CoreBeam {
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
}

/** The Core's beams while they burn (Nov plan B4: a laser's one; lote 1.1: every arm of a cross); none otherwise. */
export function activeBeams(sim: Sim): CoreBeam[] {
  const b = sim.boss;
  const act = b?.active;
  if (!b || !act || (act.kind !== 'laser' && act.kind !== 'cross')) return [];
  const def = sim.content.bosses.find((x) => x.id === b.def);
  if (!def) return [];
  const p = patternFor(def, b.phase, b.cursor - 1);
  const x = sim.enemies.x[b.index]!;
  const y = sim.enemies.y[b.index]!;
  if (act.kind === 'laser' && p.kind === 'laser') return [{ x, y, angle: laserAngle(act, p), length: p.length, width: p.width }];
  if (act.kind === 'cross' && p.kind === 'cross') return crossAngles(act, p).map((angle) => ({ x, y, angle, length: p.length, width: p.width }));
  return [];
}

/** Runs the pattern in progress (spiral, charge…); true while the boss must not walk. */
function runActive(sim: Sim, def: BossDef): boolean {
  const b = sim.boss!;
  const act = b.active;
  if (!act) return false;
  const en = sim.enemies;
  const e = b.index;
  const p = patternFor(def, b.phase, b.cursor - 1);
  act.t--;
  if (act.kind === 'spiral' && p.kind === 'spiral') {
    const every = Math.max(1, ticks(p.every));
    const elapsed = ticks(p.duration) - act.t - 1;
    if (elapsed % every === 0) {
      fireFoeBullet(sim, en.x[e]!, en.y[e]!, act.a, p.speed, p.damage * fightDamage(sim, def), coreShot(sim, def));
      act.a = (act.a + degToSteps(p.step)) % ANGLE_STEPS;
    }
    if (act.t <= 0) b.active = null;
    return false;
  }
  if (act.kind === 'blink' && p.kind === 'blink') {
    if (act.t > 0) return true;
    const fx = en.x[e]!;
    const fy = en.y[e]!;
    en.x[e] = en.tx[e]!;
    en.y[e] = en.ty[e]!;
    en.px[e] = en.x[e]!;
    en.py[e] = en.y[e]!;
    b.active = null;
    sim.events.push({ t: 'blink', fx, fy, tx: en.x[e]!, ty: en.y[e]! });
    const dmg = fightDamage(sim, def);
    for (let k = 0; k < p.count; k++) fireFoeBullet(sim, en.x[e]!, en.y[e]!, act.a + Math.round((k * ANGLE_STEPS) / p.count), p.speed, p.damage * dmg, coreShot(sim, def));
    return true;
  }
  if (act.kind === 'windup' && p.kind === 'charge') {
    if (act.t <= 0) b.active = { kind: 'dash', t: ticks(p.dashTime), a: act.a };
    return true;
  }
  if (act.kind === 'dash' && p.kind === 'charge') {
    en.x[e] = en.x[e]! + (cosA(act.a) * p.dashSpeed) / 60;
    en.y[e] = en.y[e]! + (sinA(act.a) * p.dashSpeed) / 60;
    for (const probe of sim.probes) {
      if (!probe.alive) continue;
      const r = PROBE_RADIUS + en.radius[e]!;
      const dx = probe.x - en.x[e]!;
      const dy = probe.y - en.y[e]!;
      if (dx * dx + dy * dy <= r * r) hurtProbe(sim, probe, p.damage * fightDamage(sim, def), { by: 'core', source: def.id });
    }
    if (act.t <= 0) b.active = null;
    return true;
  }
  if (act.kind === 'aim' && p.kind === 'laser') {
    // The warning is over: the beam burns from its first line on this very tick.
    if (act.t > 0) return true;
    b.active = { kind: 'laser', t: Math.max(1, ticks(p.duration)), a: act.a, arc: act.arc ?? 0 };
    burnBeam(sim, def, p, act.a);
    return true;
  }
  if (act.kind === 'laser' && p.kind === 'laser') {
    burnBeam(sim, def, p, laserAngle(act, p));
    if (act.t <= 0) b.active = null;
    return true;
  }
  // Lote 1.1. A cross burns like a laser with every arm, from its first lines on the very tick its warning ends.
  if (act.kind === 'crossAim' && p.kind === 'cross') {
    if (act.t > 0) return true;
    b.active = { kind: 'cross', t: Math.max(1, ticks(p.duration)), a: act.a, arc: act.arc ?? 0 };
    for (const a of crossAngles(b.active, p)) burnBeam(sim, def, p, a);
    return true;
  }
  if (act.kind === 'cross' && p.kind === 'cross') {
    for (const a of crossAngles(act, p)) burnBeam(sim, def, p, a);
    if (act.t <= 0) b.active = null;
    return true;
  }
  // A pulse: the Núcleo stands still through its warning and its pull, then fires its ring.
  if (act.kind === 'well' && p.kind === 'gravity') {
    if (act.t > 0) return true;
    b.active = { kind: 'gravity', t: Math.max(1, ticks(p.duration)), a: 0 };
    pullProbes(sim, en.x[e]!, en.y[e]!, p);
    return true;
  }
  if (act.kind === 'gravity' && p.kind === 'gravity') {
    pullProbes(sim, en.x[e]!, en.y[e]!, p);
    if (act.t > 0) return true;
    b.active = null;
    const target = nearestProbe(sim, en.x[e]!, en.y[e]!);
    const aim = target ? angleTo(target.x - en.x[e]!, target.y - en.y[e]!) : en.facing[e]!;
    const dmg = p.damage * fightDamage(sim, def);
    for (let k = 0; k < p.count; k++) fireFoeBullet(sim, en.x[e]!, en.y[e]!, aim + Math.round((k * ANGLE_STEPS) / p.count), p.speed, dmg, coreShot(sim, def));
    return true;
  }
  // Replicas: the Núcleo stands still while they take aim.
  if (act.kind === 'shadows' && p.kind === 'shadows') {
    if (act.t > 0) return true;
    b.active = null;
    fireShadows(sim, def, p, act);
    return true;
  }
  // A rain goes on while the Núcleo walks: one blast every `step`.
  if (act.kind === 'rain' && p.kind === 'rain') {
    const every = Math.max(1, ticks(p.step));
    if ((every * (p.count - 1) - act.t) % every === 0) dropRain(sim, def, p);
    if (act.t <= 0) b.active = null;
    return false;
  }
  if (act.kind === 'closing' && p.kind === 'closing') {
    // The Core keeps walking while its ring is only marked.
    if (act.t > 0) return false;
    b.active = null;
    const half = degToSteps(p.gap) / 2;
    // They die at the centre, so the ring never opens out again on the far side.
    const life = Math.max(1, ticks(p.radius / p.speed));
    const dmg = p.damage * fightDamage(sim, def);
    for (let k = 0; k < p.count; k++) {
      const a = act.a + Math.round(((k + 0.5) * ANGLE_STEPS) / p.count);
      if (Math.abs(angleDiff(act.a, a)) <= half) continue;
      const i = fireFoeBullet(sim, act.x! + cosA(a) * p.radius, act.y! + sinA(a) * p.radius, a + ANGLE_STEPS / 2, p.speed, dmg, coreShot(sim, def));
      if (i >= 0) sim.foeShots.ttl[i] = life;
    }
    return false;
  }
  b.active = null;
  return false;
}

/**
 * Running patterns a stun drops: their warnings run on without them (a blink, already away, is never stunned). Lote
 * 1.1: a pulse (its warning and its pull, with no ring), replicas still taking aim, a cross and the rest of a rain.
 */
const STUN_DROPS = new Set(['windup', 'aim', 'laser', 'closing', 'well', 'gravity', 'shadows', 'crossAim', 'cross', 'rain']);

/** One tick of the boss: phase changes, its pattern clock and its walk. */
export function updateBoss(sim: Sim): void {
  const b = sim.boss;
  if (!b) return;
  const def = sim.content.bosses.find((x) => x.id === b.def);
  const en = sim.enemies;
  if (!def || !en.alive[b.index] || !en.boss[b.index]) return;
  const e = b.index;
  // Stunned (a reaction): no movement, no patterns, the clocks stand still.
  if (en.freezeT[e]! > 0) {
    en.freezeT[e] = en.freezeT[e]! - 1;
    // A charge being wound up is dropped, and so are a laser and a closing ring (Nov plan B4).
    if (b.active && STUN_DROPS.has(b.active.kind)) b.active = null;
    return;
  }

  const frac = en.hp[e]! / en.maxHp[e]!;
  let changed = false;
  while (b.phase + 1 < def.phases.length && frac <= def.phases[b.phase + 1]!.below) {
    b.phase++;
    changed = true;
  }
  if (changed) {
    b.cursor = 0;
    b.active = null;
    b.chain = false;
    b.t = ticks(def.phases[b.phase]!.interval);
    sim.events.push({ t: 'bossPhase', phase: b.phase });
  }
  const phase = def.phases[b.phase]!;

  const busy = runActive(sim, def);
  if (!busy) {
    const target = nearestProbe(sim, en.x[e]!, en.y[e]!);
    if (target) {
      const dx = target.x - en.x[e]!;
      const dy = target.y - en.y[e]!;
      const d = Math.sqrt(dx * dx + dy * dy);
      const reach = en.radius[e]! + PROBE_RADIUS;
      if (d > reach) {
        const stepLen = Math.min((en.speed[e]! * phase.speed) / 60, d - reach);
        en.x[e] = en.x[e]! + (dx / d) * stepLen;
        en.y[e] = en.y[e]! + (dy / d) * stepLen;
      }
      en.facing[e] = angleTo(dx, dy);
    }
  }
  if (b.active) return;
  b.t--;
  const next = patternFor(def, b.phase, b.cursor);
  const warn = ticks(phase.telegraph);
  if (b.t === warn && next.kind !== 'charge') {
    sim.events.push({ t: 'telegraph', kind: 'burst', x: en.x[e]!, y: en.y[e]!, angle: en.facing[e]!, ticks: warn, radius: en.radius[e]! * 2 });
  }
  if (b.t <= 0) {
    b.cursor++;
    fire(sim, def, next);
    // Lote 1.1: every `every`-th attack chains into the next after `gap`, never so soon that its warning is skipped.
    const combo = phase.combo;
    if (combo && b.cursor % combo.every === 0) {
      b.t = Math.max(ticks(combo.gap), warn + 1);
      b.chain = true;
      sim.events.push({ t: 'bossCombo', phase: b.phase });
    } else {
      b.t = ticks(phase.interval);
      b.chain = false;
    }
  }
}
