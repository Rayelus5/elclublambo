import type { Content, WeaponDef } from '../content/types';
import type { Rng } from '../math/rng';
import type { CapLoot, LootId, Offer, ProbeState, Sim } from '../types';
import { relicElement } from './elements';
import { refreshStats } from './stats';
import { persistentFor } from './weapons';
import { healProbe } from './healing';

// Level-up offers (GDD §5.1): 1 of 3 among new weapons (weight 1), weapon levels (1.2), new passives (1) and passive
// levels (1.2), never past content.limits or a max level. With nothing left to offer, the level cap: a repair and,
// since SIM 1.28.0, resource cards beside it (content.capRewards). An evolution that is ready (GDD §5.3) always comes
// first; evolutions are never offered as new weapons, and a base weapon that evolved is not offered again.

const HEAL: Offer = { kind: 'heal', id: 'heal', level: 0 };
const RESOURCES = ['coins', 'dust', 'components'] as const;

/** Takes up to `n` of `pool` by weight (each at most once), drawing from `rng` once per card taken. */
function weightedTake<T>(rng: Rng, pool: { item: T; weight: number }[], n: number): T[] {
  const left = pool.filter((x) => x.weight > 0);
  const out: T[] = [];
  while (out.length < n && left.length > 0) {
    const total = left.reduce((a, b) => a + b.weight, 0);
    let r = rng.float() * total;
    let i = 0;
    for (; i < left.length - 1; i++) {
      r -= left[i]!.weight;
      if (r < 0) break;
    }
    out.push(left[i]!.item);
    left.splice(i, 1);
  }
  return out;
}

/**
 * The resource cards beside the repair at the level cap (SIM 1.28.0): `cards` different resources by weight, each with
 * its amount; then, by chance, the last one a signal, while the run has picked fewer than `signal.max` and no other
 * probe's open cards show one (in co-op two probes never get it at once).
 */
function capCards(sim: Sim, p: ProbeState): Offer[] {
  const C = sim.content.capRewards;
  const rng = sim.rng.offer;
  const ids = weightedTake(
    rng,
    RESOURCES.map((id) => ({ item: id, weight: C[id].weight })),
    C.cards,
  );
  const out: Offer[] = ids.map((id) => ({ kind: 'loot', id, level: 0, amount: C[id].min + rng.int(C[id].max - C[id].min + 1) }));
  if (out.length === 0 || C.signal.chance <= 0 || sim.capLoot.signals >= C.signal.max) return out;
  const shown = sim.probes.some((q) => q !== p && q.life !== 'left' && q.offer?.some((o) => o.kind === 'loot' && o.id === 'signal'));
  if (!shown && rng.chance(C.signal.chance)) out[out.length - 1] = { kind: 'loot', id: 'signal', level: 0, amount: 1 };
  return out;
}

/** The base of a starting-weapon variant, or the weapon itself (evolutions and offers treat a variant as its base). */
export function baseOf(content: Content, weaponId: string): string {
  return content.weapons.find((w) => w.id === weaponId)?.variant?.of ?? weaponId;
}

/** The evolutions this probe can take now: base at its max level, requirement met, not taken yet (content order). */
export function evolutionsFor(sim: Sim, p: ProbeState): WeaponDef[] {
  const out: WeaponDef[] = [];
  for (const evo of sim.content.weapons) {
    const e = evo.evolution;
    if (!e || p.weapons.some((w) => w.id === evo.id)) continue;
    const base = p.weapons.find((w) => baseOf(sim.content, w.id) === e.from);
    const baseDef = base && sim.content.weapons.find((w) => w.id === base.id);
    if (!base || !baseDef || base.level < baseDef.levels.length) continue;
    const req = e.requires;
    const met =
      'passive' in req ? p.passives.some((s) => s.id === req.passive) : p.relics.some((r) => relicElement(sim, r.traits) === req.element);
    if (met) out.push(evo);
  }
  return out;
}

/** Base weapons whose evolution this probe already has. */
function evolvedBases(sim: Sim, p: ProbeState): Set<string> {
  const out = new Set<string>();
  for (const w of p.weapons) {
    const from = sim.content.weapons.find((d) => d.id === w.id)?.evolution?.from;
    if (from) out.add(from);
  }
  return out;
}

export function offerFor(sim: Sim, p: ProbeState): Offer[] {
  const { weapons, passives, limits } = sim.content;
  const pool: { offer: Offer; weight: number }[] = [];
  const evolved = evolvedBases(sim, p);
  // A variant is only levelled up, never offered new; a base is not offered new beside its own variant.
  const bases = new Set(p.weapons.map((x) => baseOf(sim.content, x.id)));
  for (const w of weapons) {
    if (w.evolution || evolved.has(w.id)) continue;
    const owned = p.weapons.find((x) => x.id === w.id);
    if (!owned && (w.variant || bases.has(w.id))) continue;
    if (owned) {
      if (owned.level < w.levels.length) pool.push({ offer: { kind: 'weapon', id: w.id, level: owned.level + 1 }, weight: 1.2 });
    } else if (p.weapons.length < limits.weapons) {
      pool.push({ offer: { kind: 'weapon', id: w.id, level: 1 }, weight: 1 });
    }
  }
  for (const s of passives) {
    const owned = p.passives.find((x) => x.id === s.id);
    if (owned) {
      if (owned.level < s.levels.length) pool.push({ offer: { kind: 'passive', id: s.id, level: owned.level + 1 }, weight: 1.2 });
    } else if (p.passives.length < limits.passives) {
      pool.push({ offer: { kind: 'passive', id: s.id, level: 1 }, weight: 1 });
    }
  }
  const ready = evolutionsFor(sim, p)[0];
  const out: Offer[] = ready ? [{ kind: 'evolve', id: ready.id, level: 1 }] : [];
  if (pool.length === 0 && out.length === 0) return [HEAL, ...capCards(sim, p)];
  out.push(
    ...weightedTake(
      sim.rng.offer,
      pool.map((x) => ({ item: x.offer, weight: x.weight })),
      3 - out.length,
    ),
  );
  return out;
}

/**
 * The lowest level at which a probe can reach the level cap (SIM 1.28.0): every weapon and passive slot full and at its
 * top, counting the shortest ladders and no evolution, so never later than the real one.
 */
export function capFloor(content: Content): number {
  const shortest = (xs: readonly { levels: readonly unknown[] }[]) => (xs.length ? Math.min(...xs.map((x) => x.levels.length)) : 0);
  return content.limits.weapons * shortest(content.weapons.filter((w) => !w.evolution)) + content.limits.passives * shortest(content.passives);
}

/**
 * The most the resource cards at the level cap could have given a solo run that reached `level` in `ticks` (SIM
 * 1.28.0; the server does not replay solo runs): a card a level past `capFloor`, never more than one every 20 s, each
 * at its resource's top, and the signals at their run's top.
 */
export function capLootUpTo(content: Content, level: number, ticks: number): CapLoot {
  const C = content.capRewards;
  const picks = Math.max(0, Math.min(level - capFloor(content), Math.floor(ticks / 1200)));
  return { picks, coins: picks * C.coins.max, dust: picks * C.dust.max, components: picks * C.components.max, signals: Math.min(picks, C.signal.max) };
}

const PICKUP_KIND: Record<LootId, 'coin' | 'dust' | 'component' | 'signal'> = { coins: 'coin', dust: 'dust', components: 'component', signal: 'signal' };

export function applyOffer(sim: Sim, p: ProbeState, offer: Offer): void {
  if (offer.kind === 'heal') {
    healProbe(sim, p, p.stats.maxHp * sim.content.capRewards.heal, 'other');
    return;
  }
  if (offer.kind === 'loot') {
    // Into the layer's bag like a pickup (and never the time's decay, which only the enemies' drops have).
    const bag = sim.loot[sim.layer - 1]!;
    const key = offer.id === 'signal' ? 'signals' : offer.id;
    bag[key] += offer.amount;
    sim.capLoot[key] += offer.amount;
    sim.capLoot.picks++;
    sim.events.push({ t: 'pickup', probe: p.index, kind: PICKUP_KIND[offer.id], value: offer.amount, cap: true });
    return;
  }
  if (offer.kind === 'evolve') {
    const from = sim.content.weapons.find((w) => w.id === offer.id)?.evolution?.from;
    const wi = p.weapons.findIndex((w) => baseOf(sim.content, w.id) === from);
    if (!from || wi < 0) return;
    // The slot's persistent shots (orbs, drones, beams, turrets…) are rebuilt once for the evolved weapon.
    for (const i of persistentFor(sim, p, wi)) sim.shots.kill(i);
    p.weapons[wi] = { id: offer.id, level: 1, t: 0 };
    sim.events.push({ t: 'evolve', probe: p.index, from, to: offer.id });
    refreshStats(sim, p);
    return;
  }
  const list = offer.kind === 'weapon' ? p.weapons : p.passives;
  const owned = list.find((x) => x.id === offer.id);
  if (owned) owned.level = offer.level;
  else if (offer.kind === 'weapon') p.weapons.push({ id: offer.id, level: offer.level, t: 0 });
  else p.passives.push({ id: offer.id, level: offer.level });
  refreshStats(sim, p);
}
