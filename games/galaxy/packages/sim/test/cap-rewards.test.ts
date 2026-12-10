import { describe, expect, test } from 'vitest';
import {
  applyOffer,
  botPick,
  capFloor,
  capLootUpTo,
  type Content,
  contentSchema,
  createSim,
  DEFAULT_CONTENT,
  DEFAULT_COOP_RULES,
  gainXp,
  IDLE,
  type Offer,
  offerFor,
  type ProbeState,
  runSummary,
  type Sim,
  step,
} from '../src/index';
import { options, quietSim, run, tinyContent } from './fixtures';

// Rewards at the level cap (the owner, 2026-12-10; SIM 1.28.0): once every slot is full and at its top level, each
// level-up offers the Reparación and two resources (coins, dust, components; now and then a signal, at most one a run,
// one a group in co-op). What is picked goes to the layer's bag like loot, without the time's coin decay.

const HEAL: Offer = { kind: 'heal', id: 'heal', level: 0 };
const RES = ['coins', 'dust', 'components'] as const;

/** Every slot full and at its top level: the level cap (without evolutions, which would still be offered). */
function maxOut(sim: Sim, p: ProbeState): void {
  const top = (id: string) => sim.content.weapons.find((w) => w.id === id)!.levels.length;
  p.weapons = ['pulse', 'nova', 'lance', 'orbit', 'trail', 'arc'].map((id) => ({ id, level: top(id), t: 0 }));
  p.passives = ['armor', 'thrusters', 'capacitor', 'amplifier', 'lens', 'magnet'].map((id) => ({ id, level: sim.content.passives.find((x) => x.id === id)!.levels.length }));
}

const noEvolutions = (c: Content) => (c.weapons = c.weapons.filter((w) => !w.evolution));

function capped(over?: (c: Content) => void): Sim {
  const sim = quietSim((c) => {
    noEvolutions(c);
    over?.(c);
  });
  maxOut(sim, sim.probes[0]!);
  return sim;
}

const loot = (o: Offer) => (o.kind === 'loot' ? o : null);

describe('las tarjetas al máximo de nivel', () => {
  test('la Reparación primero y dos recursos distintos, cada uno con su cantidad dentro de su rango', () => {
    const sim = capped((c) => (c.capRewards.signal.chance = 0));
    const p = sim.probes[0]!;
    const seen = new Set<string>();
    for (let k = 0; k < 60; k++) {
      const o = offerFor(sim, p);
      expect(o).toHaveLength(3);
      expect(o[0]).toEqual(HEAL);
      const [a, b] = [loot(o[1]!)!, loot(o[2]!)!];
      expect(a.id).not.toBe(b.id);
      for (const card of [a, b]) {
        expect(RES).toContain(card.id);
        const R = sim.content.capRewards[card.id as (typeof RES)[number]];
        expect(Number.isInteger(card.amount)).toBe(true);
        expect(card.amount).toBeGreaterThanOrEqual(R.min);
        expect(card.amount).toBeLessThanOrEqual(R.max);
        seen.add(`${card.id}:${card.amount}`);
      }
    }
    for (const id of RES) expect([...seen].some((s) => s.startsWith(id))).toBe(true);
    // Both ends of a range come up.
    expect(seen.has('coins:5') && seen.has('coins:10')).toBe(true);
  });

  test('la misma semilla da las mismas tarjetas', () => {
    const a = capped();
    const b = capped();
    for (let k = 0; k < 10; k++) expect(offerFor(a, a.probes[0]!)).toEqual(offerFor(b, b.probes[0]!));
  });

  test('un peso 0 no sale nunca, y con `cards` 0 solo queda la Reparación', () => {
    const sim = capped((c) => {
      c.capRewards.signal.chance = 0;
      c.capRewards.dust.weight = 0;
    });
    for (let k = 0; k < 30; k++) expect(offerFor(sim, sim.probes[0]!).map((o) => o.id)).not.toContain('dust');
    sim.content.capRewards.cards = 0;
    expect(offerFor(sim, sim.probes[0]!)).toEqual([HEAL]);
  });

  test('sin llegar al máximo, nada cambia: no hay tarjetas de recursos', () => {
    const sim = capped();
    const p = sim.probes[0]!;
    p.weapons[0]!.level -= 1;
    expect(offerFor(sim, p).every((o) => o.kind === 'weapon')).toBe(true);
  });

  test('la señal: con probabilidad 1 la última tarjeta es una señal; con 0, nunca', () => {
    const sure = capped((c) => (c.capRewards.signal.chance = 1));
    const o = offerFor(sure, sure.probes[0]!);
    expect(o).toHaveLength(3);
    expect(o[2]).toEqual({ kind: 'loot', id: 'signal', level: 0, amount: 1 });
    expect(o[1]!.kind).toBe('loot');
    const never = capped((c) => (c.capRewards.signal.chance = 0));
    for (let k = 0; k < 40; k++) expect(offerFor(never, never.probes[0]!).map((x) => x.id)).not.toContain('signal');
  });

  test('una señal como mucho por partida: después de elegirla ya no vuelve a salir', () => {
    const sim = capped((c) => (c.capRewards.signal.chance = 1));
    const p = sim.probes[0]!;
    applyOffer(sim, p, offerFor(sim, p)[2]!);
    expect(sim.capLoot.signals).toBe(1);
    for (let k = 0; k < 20; k++) expect(offerFor(sim, p).map((x) => x.id)).not.toContain('signal');
    // With a top of 2, a second one can come.
    sim.content.capRewards.signal.max = 2;
    expect(offerFor(sim, p).map((x) => x.id)).toContain('signal');
  });
});

describe('elegir una tarjeta de recursos', () => {
  test('lo suma al botín de la capa en la que estás, sin el recorte de monedas del tiempo', () => {
    const sim = capped();
    const p = sim.probes[0]!;
    // Minute 46: the enemies' coins would keep a tenth.
    sim.tick = 46 * 3600;
    const bag = sim.loot[sim.layer - 1]!;
    applyOffer(sim, p, { kind: 'loot', id: 'coins', level: 0, amount: 7 });
    applyOffer(sim, p, { kind: 'loot', id: 'dust', level: 0, amount: 12 });
    applyOffer(sim, p, { kind: 'loot', id: 'components', level: 0, amount: 3 });
    applyOffer(sim, p, { kind: 'loot', id: 'signal', level: 0, amount: 1 });
    expect(bag).toEqual({ coins: 7, dust: 12, components: 3, signals: 1 });
    expect(sim.capLoot).toEqual({ picks: 4, coins: 7, dust: 12, components: 3, signals: 1 });
    // The HUD hears it like a pickup (its sound, its chip and, for a signal, PERKINS' loot card).
    expect(sim.events).toContainEqual({ t: 'pickup', probe: 0, kind: 'coin', value: 7, cap: true });
    expect(sim.events).toContainEqual({ t: 'pickup', probe: 0, kind: 'signal', value: 1, cap: true });
  });

  test('la Reparación cura la parte de la vida que diga el contenido', () => {
    const sim = capped((c) => (c.capRewards.heal = 0.5));
    const p = sim.probes[0]!;
    p.hp = p.stats.maxHp * 0.25;
    applyOffer(sim, p, HEAL);
    expect(p.hp).toBeCloseTo(p.stats.maxHp * 0.75, 9);
    expect(sim.capLoot.picks).toBe(0);
  });

  test('el resumen lleva lo ganado al máximo solo si se eligió algo', () => {
    const sim = capped();
    expect(runSummary(sim).capLoot).toBeUndefined();
    applyOffer(sim, sim.probes[0]!, { kind: 'loot', id: 'dust', level: 0, amount: 11 });
    expect(runSummary(sim).capLoot).toEqual({ picks: 1, coins: 0, dust: 11, components: 0, signals: 0 });
  });

  test('el bot sigue eligiendo la Reparación', () => {
    const sim = capped((c) => (c.capRewards.signal.chance = 1));
    expect(botPick(offerFor(sim, sim.probes[0]!))).toBe(0);
  });

  test('en una partida en solitario, subir de nivel al máximo abre las tres tarjetas y elegir una la cobra', () => {
    const sim = capped((c) => (c.capRewards.signal.chance = 0));
    const p = sim.probes[0]!;
    run(sim, 1);
    gainXp(sim, p, p.xpNext);
    run(sim, 1);
    expect(sim.status).toBe('choosing');
    const card = loot(p.offer![1]!)!;
    step(sim, [{ ...IDLE, pick: 1 }]);
    expect(sim.status).toBe('running');
    const bag = sim.loot[sim.layer - 1]!;
    const key = card.id === 'coins' ? 'coins' : card.id === 'dust' ? 'dust' : 'components';
    expect(bag[key]).toBeGreaterThanOrEqual(card.amount);
    expect(sim.capLoot.picks).toBe(1);
  });
});

describe('en grupo', () => {
  const team = (n: number, chance: number): Sim => {
    const content = tinyContent((c) => {
      noEvolutions(c);
      c.capRewards.signal.chance = chance;
    });
    const sim = createSim(options(content, { coop: DEFAULT_COOP_RULES, probes: Array.from({ length: n }, () => ({ probe: content.probes[0]!.id, relics: [] })) }));
    for (const p of sim.probes) maxOut(sim, p);
    return sim;
  };

  test('la señal no sale a nadie mientras un compañero la tiene a la vista, y una sola por grupo', () => {
    const sim = team(2, 1);
    const [a, b] = sim.probes;
    a!.offer = offerFor(sim, a!);
    expect(a!.offer.map((o) => o.id)).toContain('signal');
    expect(offerFor(sim, b!).map((o) => o.id)).not.toContain('signal');
    applyOffer(sim, a!, a!.offer[2]!);
    a!.offer = null;
    expect(offerFor(sim, b!).map((o) => o.id)).not.toContain('signal');
  });

  test('si se acaba el tiempo, el reparto automático puede tomar un recurso, y va a la bolsa del equipo', () => {
    const sim = team(2, 0);
    run(sim, 1);
    const p = sim.probes[1]!;
    gainXp(sim, p, p.xpNext);
    run(sim, 1);
    const offer = p.offer!;
    let index = -1;
    for (let k = 0; k < DEFAULT_COOP_RULES.pickSeconds * 60 + 2 && index < 0; k++) {
      step(sim, [IDLE, IDLE]);
      for (const e of sim.events) if (e.t === 'offerAuto') index = e.index;
    }
    expect(index).toBeGreaterThanOrEqual(0);
    expect(sim.capLoot.picks).toBe(index > 0 ? 1 : 0);
    if (index > 0) {
      const card = loot(offer[index]!)!;
      const total = sim.loot.reduce((n, l) => n + (card.id === 'coins' ? l.coins : card.id === 'dust' ? l.dust : l.components), 0);
      expect(total).toBeGreaterThanOrEqual(card.amount);
    }
  });
});

describe('el contenido', () => {
  const ok = (edit: (c: Record<string, unknown>) => void) => {
    const c = structuredClone(DEFAULT_CONTENT) as unknown as Record<string, unknown>;
    edit(c);
    return contentSchema.safeParse(c).success;
  };
  const cap = (c: Record<string, unknown>) => c['capRewards'] as Record<string, Record<string, number>>;

  test('el publicado antes, sin `capRewards`, se lee con los valores de partida', () => {
    const c = structuredClone(DEFAULT_CONTENT) as unknown as Record<string, unknown>;
    delete c['capRewards'];
    const parsed = contentSchema.parse(c);
    expect(parsed.capRewards).toEqual(DEFAULT_CONTENT.capRewards);
    expect(parsed.capRewards).toEqual({
      heal: 0.3,
      cards: 2,
      coins: { min: 5, max: 10, weight: 1 },
      dust: { min: 10, max: 15, weight: 1 },
      components: { min: 1, max: 5, weight: 1 },
      signal: { chance: 0.05, max: 1 },
    });
  });

  test('sus límites', () => {
    expect(ok(() => {})).toBe(true);
    expect(ok((c) => (cap(c)['coins']!['min'] = 11))).toBe(false);
    expect(ok((c) => (cap(c)['dust']!['weight'] = -1))).toBe(false);
    expect(ok((c) => (cap(c)['signal']!['chance'] = 1.5))).toBe(false);
    expect(ok((c) => (cap(c)['signal']!['max'] = 4))).toBe(false);
    expect(ok((c) => ((cap(c) as unknown as Record<string, number>)['cards'] = 4))).toBe(false);
    expect(ok((c) => ((cap(c) as unknown as Record<string, number>)['heal'] = 0))).toBe(false);
    expect(ok((c) => ((cap(c) as unknown as Record<string, number>)['cards'] = 0))).toBe(true);
  });
});

describe('lo más que pudo dar el máximo de nivel (para el servidor, que no repite las partidas en solitario)', () => {
  test('el nivel desde el que se llega al máximo, con las escaleras más cortas: nunca después del real', () => {
    const C = DEFAULT_CONTENT;
    const shortest = (xs: readonly { levels: readonly unknown[] }[]) => Math.min(...xs.map((x) => x.levels.length));
    const floor = C.limits.weapons * shortest(C.weapons.filter((w) => !w.evolution)) + C.limits.passives * shortest(C.passives);
    expect(capFloor(C)).toBe(floor);
    // The real cap of the tests above (6 + 6 slots at their top) comes at that level or later.
    const sim = capped();
    const p = sim.probes[0]!;
    const levels = p.weapons.reduce((n, w) => n + w.level, 0) + p.passives.reduce((n, s) => n + s.level, 0);
    expect(levels).toBeGreaterThanOrEqual(capFloor(C));
  });

  test('una tarjeta por nivel pasado el máximo, y no más de una cada 20 s; cada recurso a su máximo y las señales a su tope', () => {
    const C = DEFAULT_CONTENT;
    const f = capFloor(C);
    expect(capLootUpTo(C, f, 60 * 3600)).toEqual({ picks: 0, coins: 0, dust: 0, components: 0, signals: 0 });
    expect(capLootUpTo(C, f + 8, 60 * 3600)).toEqual({ picks: 8, coins: 80, dust: 120, components: 40, signals: 1 });
    // 3 minutes: at most 9 cards, whatever the level.
    expect(capLootUpTo(C, f + 500, 3 * 3600).picks).toBe(9);
    expect(capLootUpTo(C, 1, 60 * 3600).picks).toBe(0);
  });
});
