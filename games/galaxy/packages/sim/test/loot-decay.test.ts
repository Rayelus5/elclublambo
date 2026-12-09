import { describe, expect, test } from 'vitest';
import {
  burstCore,
  contentSchema,
  debugEvent,
  DEFAULT_CONTENT,
  hudSnapshot,
  IDLE,
  killEnemy,
  lootKeep,
  PICKUP,
  type Sim,
  type SimEvent,
  spawnEnemy,
  startFall,
  stateHash,
  step,
} from '../src/index';
import { quietSim } from './fixtures';

// Loot that shrinks with the run's time (beta 1.2, SIM 1.24.0; the owner, 2026-12-09): from minute 30 the enemies drop
// half the coins, from minute 45 a tenth. Only the enemies' (ordinary ones and elites): the Núcleo's chest, the in-run
// events and the props pay in full. Each step is announced once (`lootFade`), outside the state hash.

const src = { probe: 0, weapon: null, relic: null, element: null };
const MIN = 3600;

/** The quiet world with the default decay and every ordinary enemy dropping a coin. */
function decaying(over?: Parameters<typeof quietSim>[0]): Sim {
  return quietSim((c) => {
    c.lootDecay = structuredClone(DEFAULT_CONTENT.lootDecay);
    c.sectors[0]!.drops = { ...c.sectors[0]!.drops, coin: 1 };
    over?.(c);
  });
}
const dummyOf = (sim: Sim) => sim.content.enemies.find((e) => e.id === 'dummy')!;
const coinsOnGround = (sim: Sim) => {
  let total = 0;
  for (let i = 0; i < sim.pickups.top; i++) if (sim.pickups.alive[i] && sim.pickups.kind[i] === PICKUP.coin) total += sim.pickups.value[i]!;
  return total;
};
const clearGround = (sim: Sim) => {
  for (let i = 0; i < sim.pickups.top; i++) if (sim.pickups.alive[i]) sim.pickups.kill(i);
};
/** Kills `n` ordinary dummies far from the probe; the coins they leave on the ground. */
function coinsFromKills(sim: Sim, n: number, elite = false): number {
  clearGround(sim);
  for (let k = 0; k < n; k++) {
    const e = spawnEnemy(sim, dummyOf(sim), 400, 0, elite ? { elite: sim.content.elites[0] } : {});
    killEnemy(sim, e, src);
  }
  return coinsOnGround(sim);
}

describe('botín que se reduce con el tiempo', () => {
  test('viene en el contenido: las monedas a la mitad desde el minuto 30 y a una décima desde el 45; el polvo, nada', () => {
    expect(DEFAULT_CONTENT.lootDecay).toEqual({
      coins: [
        { minute: 30, keep: 0.5 },
        { minute: 45, keep: 0.1 },
      ],
      dust: [],
    });
  });

  test('un contenido publicado antes, sin lootDecay, lo toma del código', () => {
    const old = structuredClone(DEFAULT_CONTENT) as unknown as Record<string, unknown>;
    delete old['lootDecay'];
    expect(contentSchema.parse(old).lootDecay).toEqual(DEFAULT_CONTENT.lootDecay);
  });

  test('los pasos van en minutos crecientes, como mucho 6, y cada uno guarda entre 0 y 1', () => {
    const bad = (coins: unknown) => !contentSchema.safeParse({ ...structuredClone(DEFAULT_CONTENT), lootDecay: { coins, dust: [] } }).success;
    expect(
      bad([
        { minute: 45, keep: 0.1 },
        { minute: 30, keep: 0.5 },
      ]),
    ).toBe(true);
    expect(
      bad([
        { minute: 30, keep: 0.5 },
        { minute: 30, keep: 0.1 },
      ]),
    ).toBe(true);
    expect(bad([{ minute: 30, keep: 1.5 }])).toBe(true);
    expect(bad(Array.from({ length: 7 }, (_, k) => ({ minute: 10 + k, keep: 0.5 })))).toBe(true);
    expect(bad([{ minute: 30, keep: 0 }])).toBe(false);
  });

  test('es un escalón por minutos de la partida: 29:59 todo, 30:00 la mitad, 45:00 una décima', () => {
    const sim = decaying();
    sim.tick = 30 * MIN - 60;
    expect(lootKeep(sim, 'coins')).toBe(1);
    sim.tick = 30 * MIN;
    expect(lootKeep(sim, 'coins')).toBe(0.5);
    sim.tick = 44 * MIN;
    expect(lootKeep(sim, 'coins')).toBe(0.5);
    sim.tick = 45 * MIN;
    expect(lootKeep(sim, 'coins')).toBe(0.1);
    sim.tick = 300 * MIN;
    expect(lootKeep(sim, 'coins')).toBe(0.1);
    // Without steps nothing changes.
    expect(lootKeep(sim, 'dust')).toBe(1);
  });

  test('los enemigos normales sueltan monedas con su probabilidad × lo que se guarda', () => {
    const sim = decaying();
    sim.tick = 30 * MIN - 60;
    expect(coinsFromKills(sim, 400)).toBe(400);
    sim.tick = 30 * MIN;
    const half = coinsFromKills(sim, 400);
    expect(half).toBeGreaterThan(160);
    expect(half).toBeLessThan(240);
    sim.tick = 45 * MIN;
    expect(coinsFromKills(sim, 400)).toBeLessThan(80);
  });

  test('la tirada del botín no se desplaza: con menos probabilidad se sigue sacando un solo número', () => {
    const at = (tick: number) => {
      const sim = decaying();
      sim.tick = tick;
      coinsFromKills(sim, 50);
      return sim.rng.loot.state();
    };
    expect(at(46 * MIN)).toEqual(at(10 * MIN));
  });

  test('los élites sueltan sus monedas × lo que se guarda, aunque salgan fracciones', () => {
    const sim = decaying((c) => {
      c.sectors[0]!.elite = { ...c.sectors[0]!.elite, coins: 3 };
    });
    sim.tick = 10 * MIN;
    expect(coinsFromKills(sim, 1, true)).toBe(3);
    sim.tick = 30 * MIN;
    expect(coinsFromKills(sim, 1, true)).toBe(1.5);
    sim.tick = 45 * MIN;
    expect(coinsFromKills(sim, 1, true)).toBeCloseTo(0.3, 12);
  });

  test('el cofre del Núcleo paga entero en el minuto 50', () => {
    const sim = decaying((c) => {
      c.sectors[0]!.drops = { ...c.sectors[0]!.drops, bossCoins: 10 };
    });
    sim.tick = 50 * MIN;
    const e = spawnEnemy(sim, dummyOf(sim), 400, 0);
    sim.enemies.boss[e] = 1;
    sim.enemies.type[e] = 0;
    startFall(sim, e, src);
    clearGround(sim);
    burstCore(sim);
    expect(coinsOnGround(sim)).toBe(10);
  });

  test('una cápsula de suministros paga entera en el minuto 50', () => {
    const sim = decaying((c) => {
      c.events = structuredClone(DEFAULT_CONTENT.events);
      c.events.slots = [];
    });
    sim.tick = 50 * MIN;
    debugEvent(sim, 'capsule');
    const c = sim.world.active[0]!;
    sim.probes[0]!.x = c.x;
    sim.probes[0]!.y = c.y;
    sim.probes[0]!.hp = 1e9;
    const done: SimEvent[] = [];
    for (let k = 0; k < 4 * 60; k++) {
      step(sim, [IDLE]);
      done.push(...sim.events.filter((x) => x.t === 'worldEvent' && x.what === 'done'));
    }
    expect(done[0]).toMatchObject({ kind: 'capsule', coins: DEFAULT_CONTENT.events.capsule.coins });
  });

  test('cada escalón se anuncia una vez (lootFade), con el recurso y lo que se guarda', () => {
    const sim = decaying();
    sim.probes[0]!.hp = 1e9;
    sim.tick = 30 * MIN - 2;
    const fades: SimEvent[] = [];
    const watch = (n: number) => {
      for (let k = 0; k < n; k++) {
        step(sim, [IDLE]);
        fades.push(...sim.events.filter((x) => x.t === 'lootFade'));
      }
    };
    watch(120);
    expect(fades).toEqual([{ t: 'lootFade', res: 'coins', keep: 0.5 }]);
    sim.tick = 45 * MIN - 2;
    watch(120);
    expect(fades).toEqual([
      { t: 'lootFade', res: 'coins', keep: 0.5 },
      { t: 'lootFade', res: 'coins', keep: 0.1 },
    ]);
  });

  test('el aviso no entra en el estado de la partida', () => {
    const across = (decay: boolean) => {
      const sim = quietSim((c) => {
        if (decay) c.lootDecay = structuredClone(DEFAULT_CONTENT.lootDecay);
      });
      sim.tick = 30 * MIN - 5;
      for (let k = 0; k < 20; k++) step(sim, [IDLE]);
      return stateHash(sim);
    };
    expect(across(true)).toBe(across(false));
  });

  test('la HUD dice lo que se guarda ahora de cada recurso', () => {
    const sim = decaying();
    sim.tick = 10 * MIN;
    expect(hudSnapshot(sim, 0).keep).toEqual({ coins: 1, dust: 1 });
    sim.tick = 31 * MIN;
    expect(hudSnapshot(sim, 0).keep).toEqual({ coins: 0.5, dust: 1 });
  });
});
