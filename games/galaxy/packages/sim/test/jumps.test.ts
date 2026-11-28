import { describe, expect, test } from 'vitest';
import { dealDamage, type ElementId, IDLE, type Sim, type SimEvent, spawnEnemy, step } from '../src/index';
import { quietSim } from './fixtures';

// Jumps between enemies, drawn (2026-11-28, «Rayos que se ven»): every hit that jumps from one enemy to another says
// where it jumped from (fx, fy) and, for an element's or a reaction's jump, whose jump it is (fe), so the arena draws
// its bolt. Render only: no state, no random draw and no order changes (SIM_VERSION stays; golden.test.ts keeps every
// reference run's hashes).

type Hit = Extract<SimEvent, { t: 'hit' }>;

function world(over?: Parameters<typeof quietSim>[0]): Sim {
  const sim = quietSim((c) => {
    for (const e of c.enemies) {
      e.hp = 1000;
      e.xp = 0;
    }
    c.enemies.find((e) => e.id === 'dummy')!.speed = 0;
    over?.(c);
  });
  sim.rng.combat.chance = () => false;
  return sim;
}
const at = (sim: Sim, x: number, y: number) => spawnEnemy(sim, sim.content.enemies.find((e) => e.id === 'dummy')!, x, y);
const hit = (sim: Sim, e: number, amount: number, element: ElementId | null) => dealDamage(sim, e, amount, { probe: 0, weapon: null, relic: element ? 0 : null, element });
const hitsAt = (events: readonly SimEvent[], x: number, y: number): Hit[] => events.filter((e): e is Hit => e.t === 'hit' && Math.abs(e.x - x) < 1e-6 && Math.abs(e.y - y) < 1e-6);

describe('los saltos dicen de dónde vienen', () => {
  test('un golpe directo no salta de ningún sitio', () => {
    const sim = world();
    const a = at(sim, 300, 0);
    hit(sim, a, 10, null);
    const [only] = hitsAt(sim.events, 300, 0);
    expect(only).toBeDefined();
    expect(only!.fx).toBeUndefined();
    expect(only!.fy).toBeUndefined();
    expect(only!.fe).toBeUndefined();
  });

  test('la descarga salta desde el enemigo golpeado, y es de la descarga', () => {
    const sim = world();
    sim.rng.combat.chance = (p) => p === sim.content.elements.shock.chance;
    const a = at(sim, 300, 0);
    at(sim, 340, 0);
    at(sim, 300, 50);
    step(sim, [IDLE]);
    hit(sim, a, 20, 'shock');
    expect(hitsAt(sim.events, 300, 0)[0]!.fx).toBeUndefined();
    for (const [x, y] of [
      [340, 0],
      [300, 50],
    ] as const) {
      const [jump] = hitsAt(sim.events, x, y);
      expect(jump).toMatchObject({ fx: 300, fy: 0, fe: 'shock' });
    }
  });

  test('el rebote de un elemento salta desde el enemigo golpeado, y es del rebote', () => {
    const sim = world();
    const a = at(sim, 300, 0);
    at(sim, 360, 0);
    step(sim, [IDLE]);
    hit(sim, a, 10, 'chain');
    expect(hitsAt(sim.events, 360, 0)[0]).toMatchObject({ fx: 300, fy: 0, fe: 'chain' });
  });

  test('Cortocircuito salta desde el enemigo que reacciona a cada vecino', () => {
    const sim = world();
    const a = at(sim, 300, 0);
    at(sim, 350, 0);
    at(sim, 300, 60);
    step(sim, [IDLE]);
    hit(sim, a, 10, 'corrosion');
    sim.events.length = 0;
    // Shock on a corroded enemy: the short circuit (corrosion + shock) jumps to its neighbours.
    hit(sim, a, 10, 'shock');
    expect(sim.events.some((e) => e.t === 'reaction' && e.id === 'short-circuit')).toBe(true);
    expect(hitsAt(sim.events, 350, 0)[0]).toMatchObject({ fx: 300, fy: 0, fe: 'chain' });
    expect(hitsAt(sim.events, 300, 60)[0]).toMatchObject({ fx: 300, fy: 0, fe: 'chain' });
  });

  test('un arma que salta (chain) salta desde cada golpe del rayo', () => {
    const sim = world((c) => {
      const ray = c.weapons.find((w) => w.id === 'ion-ray')!;
      ray.levels[0]!.count = 1;
      ray.element = null;
    });
    sim.probes[0]!.weapons = [{ id: 'ion-ray', level: 1, t: 0 }];
    at(sim, 60, 0);
    at(sim, 60, 60);
    step(sim, [IDLE]);
    const [jump] = hitsAt(sim.events, 60, 60);
    expect(jump).toMatchObject({ fx: 60, fy: 0 });
    expect(jump!.fe).toBeUndefined();
  });

  test('el Arco voltaico rebota desde el último enemigo que golpeó', () => {
    const sim = world();
    sim.probes[0]!.weapons = [{ id: 'arc', level: 1, t: 0 }];
    at(sim, 40, 0);
    at(sim, 100, 0);
    at(sim, 160, 0);
    const seen: Hit[] = [];
    for (let t = 0; t < 90; t++) {
      step(sim, [IDLE]);
      for (const e of sim.events) if (e.t === 'hit') seen.push(e);
    }
    const first = seen.find((e) => e.x === 40)!;
    expect(first.fx).toBeUndefined();
    expect(seen.find((e) => e.x === 100)).toMatchObject({ fx: 40, fy: 0 });
    expect(seen.find((e) => e.x === 160)).toMatchObject({ fx: 100, fy: 0 });
  });
});
