import { describe, expect, test } from 'vitest';
import { accountFactor, contentSchema, createSim, dealDamage, DEFAULT_CONTENT, holdLife, IDLE, runSummary, scaleAt, type Sim, spawnBoss, spawnEnemy, step } from '../src/index';
import { options, quietSim, run, tinyContent } from './fixtures';

// Enemy life by the players' account level (beta 1.2, SIM 1.24.0; the owner, 2026-12-09): +hpPerLevel of life for each
// account level past `from`, at most +hpMax, × the weight of the fauna or the Núcleos. In a group, the average of the
// players still in the run. It multiplies after the truce, so the truce never freezes nor clips it.

const levels = (...accountLevel: (number | undefined)[]) => ({
  probes: accountLevel.map((l) => ({ probe: 'lumen', relics: [], ...(l === undefined ? {} : { accountLevel: l }) })),
});

describe('dificultad por nivel de cuenta', () => {
  test('viene en el contenido: desde el nivel 5, +2 % por nivel, como mucho +100 %, en la fauna y en los Núcleos', () => {
    expect(DEFAULT_CONTENT.accountScaling).toEqual({ from: 5, hpPerLevel: 0.02, hpMax: 1, fauna: 1, core: 1 });
  });

  test('un contenido publicado antes, sin accountScaling, lo toma del código', () => {
    const old = structuredClone(DEFAULT_CONTENT) as unknown as Record<string, unknown>;
    delete old['accountScaling'];
    expect(contentSchema.parse(old).accountScaling).toEqual(DEFAULT_CONTENT.accountScaling);
  });

  test('hasta el nivel from no cambia nada; desde ahí, +hpPerLevel por nivel', () => {
    const at = (level: number) => accountFactor(quietSim(undefined, levels(level)), 'fauna');
    expect(at(1)).toBe(1);
    expect(at(5)).toBe(1);
    expect(at(6)).toBeCloseTo(1.02, 12);
    expect(at(30)).toBeCloseTo(1.5, 12);
  });

  test('sin nivel (una partida de antes) cuenta como nivel 1', () => {
    expect(accountFactor(quietSim(undefined, levels(undefined)), 'fauna')).toBe(1);
    expect(quietSim(undefined, levels(undefined)).probes[0]!.accountLevel).toBe(1);
  });

  test('no pasa de hpMax, y el peso de la fauna y de los Núcleos multiplica el extra', () => {
    const sim = quietSim((c) => {
      c.accountScaling = { from: 5, hpPerLevel: 0.1, hpMax: 0.6, fauna: 2, core: 0.5 };
    }, levels(40));
    expect(accountFactor(sim, 'fauna')).toBeCloseTo(1 + 0.6 * 2, 12);
    expect(accountFactor(sim, 'core')).toBeCloseTo(1 + 0.6 * 0.5, 12);
  });

  test('en grupo cuenta la media de los niveles, y no cuenta quien se ha ido', () => {
    const sim = quietSim(undefined, levels(10, 30));
    // The average, 20: 15 levels past 5.
    expect(accountFactor(sim, 'fauna')).toBeCloseTo(1.3, 12);
    sim.probes[1]!.life = 'left';
    expect(accountFactor(sim, 'fauna')).toBeCloseTo(1.1, 12);
    // A fallen probe still counts.
    sim.probes[1]!.life = 'down';
    expect(accountFactor(sim, 'fauna')).toBeCloseTo(1.3, 12);
  });

  test('la vida de la fauna lo lleva encima del sector, y los élites y las divisiones lo heredan', () => {
    const plain = quietSim(undefined, levels(1));
    const veteran = quietSim(undefined, levels(30));
    expect(scaleAt(veteran).hp).toBeCloseTo(scaleAt(plain).hp * 1.5, 12);
    expect(scaleAt(veteran).damage).toBe(scaleAt(plain).damage);
    const dummy = veteran.content.enemies.find((e) => e.id === 'dummy')!;
    const e = spawnEnemy(veteran, dummy, 50, 0, { scale: scaleAt(veteran), elite: veteran.content.elites[0] });
    expect(veteran.enemies.maxHp[e]).toBeCloseTo(dummy.hp * scaleAt(plain).hp * 1.5 * veteran.sector.elite.hp, 9);
  });

  test('se aplica después de la tregua: en el minuto 15 la vida es mayor con nivel que sin él', () => {
    const truce = (level: number) => {
      const sim = quietSim((c) => {
        c.sectors[0]!.scaling = { ...c.sectors[0]!.scaling, hpHoldFrom: 8, hpHoldUntil: 30, hpDoubleEvery: 5, hpHoldMax: 1.2 };
      }, levels(level));
      sim.tick = 8 * 3600;
      holdLife(sim);
      sim.tick = 15 * 3600;
      return scaleAt(sim).hp;
    };
    // The frozen growth is clipped at 1.2; the account's +50 % goes on top of it, not into it.
    expect(truce(1)).toBeCloseTo(1.2, 12);
    expect(truce(30)).toBeCloseTo(1.2 * 1.5, 12);
  });

  test('el Núcleo lo lleva en su vida, pero no en la que guarda para el siguiente (clocks.coreHp)', () => {
    const at = (level: number): Sim => {
      const sim = quietSim((c) => {
        c.sectors[0]!.scaling.coreRise = 0.1;
      }, levels(level));
      spawnBoss(sim);
      return sim;
    };
    const plain = at(1);
    const veteran = at(30);
    expect(veteran.enemies.maxHp[veteran.boss!.index]).toBeCloseTo(plain.enemies.maxHp[plain.boss!.index]! * 1.5, 9);
    expect(veteran.clocks['coreHp']).toBe(plain.clocks['coreHp']);
  });

  test('con nivel 1, o sin extra, la partida es idéntica bit a bit', () => {
    const play = (level: number | undefined, over?: (c: ReturnType<typeof tinyContent>) => void) => {
      const content = tinyContent((c) => {
        const s = c.sectors[0]!;
        s.spawns = structuredClone(DEFAULT_CONTENT.sectors[0]!.spawns).map((sp) => ({ ...sp, from: 0 }));
        s.density = { ...s.density, base: 1.5, max: 1.5, cap: 40 };
        c.probes[0]!.weapon = 'pulse';
        over?.(c);
      });
      const sim = createSim(options(content, levels(level)));
      sim.probes[0]!.hp = 1e9;
      run(sim, 90 * 60);
      return runSummary(sim).hash;
    };
    const base = play(undefined);
    expect(play(1)).toBe(base);
    expect(play(5)).toBe(base);
    expect(play(30, (c) => (c.accountScaling = { ...c.accountScaling, hpPerLevel: 0 }))).toBe(base);
    // And a level that counts does change it (the test can tell).
    expect(play(30)).not.toBe(base);
  });

  test('un enemigo ya en juego conserva la vida con la que salió aunque cambie la media', () => {
    const sim = quietSim(undefined, levels(30, 30));
    const dummy = sim.content.enemies.find((e) => e.id === 'dummy')!;
    const e = spawnEnemy(sim, dummy, 80, 0, { scale: scaleAt(sim) });
    const before = sim.enemies.maxHp[e];
    sim.probes[1]!.life = 'left';
    step(sim, [IDLE, IDLE]);
    expect(sim.enemies.maxHp[e]).toBe(before);
    dealDamage(sim, e, 1, { probe: 0, weapon: null, relic: null, element: null });
    expect(sim.enemies.maxHp[e]).toBe(before);
  });
});
