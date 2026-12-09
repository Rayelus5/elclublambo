import { describe, expect, test } from 'vitest';
import { type BossPattern, type Content, DEFAULT_CONTENT, DEFAULT_COOP_RULES, debugEvent, type HarmKind, hurtProbe, IDLE, runSummary, type Sim, spawnEnemy, stateHash, step } from '../src/index';
import { quietSim } from './fixtures';

// What took a probe's life (beta 1.2, the balance page): every harm says its kind and its source (the content id of the
// enemy, the Núcleo or the event), and a probe that runs out of life keeps the last one with its tick. It is never part
// of the state hash: only the results and the server read it.

/** Steps until the probe falls (or `seconds` pass); its death. */
function untilDeath(sim: Sim, seconds = 20) {
  const p = sim.probes[0]!;
  for (let t = 0; t < seconds * 60 && p.alive; t++) step(sim, sim.probes.map(() => IDLE));
  return p.death;
}
/** A fragile probe in the quiet world. */
function fragile(over?: (c: Content) => void): Sim {
  const sim = quietSim(over);
  sim.probes[0]!.hp = 1;
  return sim;
}
const enemyDef = (sim: Sim, id: string) => sim.content.enemies.find((e) => e.id === id)!;

/** A Núcleo whose only phase repeats `pattern` every second, already on the field (boss.test.ts `withPattern`). */
function core(pattern: BossPattern): Sim {
  const sim = quietSim((c) => {
    c.sectors[0]!.layerSeconds = 1;
    c.bosses[0]!.phases = [{ below: 1, interval: 1, telegraph: 0.5, speed: 0.01, patterns: [pattern] }];
  });
  sim.probes[0]!.hp = 1e9;
  for (let i = 0; i < 70 && !sim.boss; i++) step(sim, [IDLE]);
  const b = sim.boss!.index;
  // Far enough that its body never touches the probe.
  sim.enemies.x[b] = 150;
  sim.enemies.y[b] = 0;
  sim.probes[0]!.hp = 1;
  return sim;
}

describe('causa de la muerte', () => {
  test('el cuerpo de un enemigo normal: fauna, con su especie', () => {
    const sim = fragile();
    spawnEnemy(sim, enemyDef(sim, 'dummy'), 0, 0);
    const death = untilDeath(sim);
    expect(death).toEqual({ by: 'fauna', source: 'dummy', tick: sim.tick });
  });

  test('el cuerpo de un élite: elite, con su especie', () => {
    const sim = fragile();
    spawnEnemy(sim, enemyDef(sim, 'dummy'), 0, 0, { elite: sim.content.elites[0] });
    expect(untilDeath(sim)).toMatchObject({ by: 'elite', source: 'dummy' });
  });

  test('una bala de un enemigo: shot, con quien la disparó', () => {
    const sim = fragile();
    const e = spawnEnemy(sim, enemyDef(sim, 'spitter'), 70, 0);
    sim.enemies.speed[e] = 0;
    expect(untilDeath(sim)).toMatchObject({ by: 'shot', source: 'spitter' });
  });

  test('el cuerpo de un Núcleo: core, con su id', () => {
    const sim = core({ kind: 'radial', count: 4, speed: 1, damage: 0 });
    const b = sim.boss!.index;
    sim.enemies.x[b] = 0;
    expect(untilDeath(sim)).toMatchObject({ by: 'core', source: sim.boss?.def ?? 'hive' });
  });

  test('las balas de un Núcleo: shot, con su id', () => {
    const sim = core({ kind: 'radial', count: 24, speed: 200, damage: 50 });
    expect(untilDeath(sim)).toMatchObject({ by: 'shot', source: 'hive' });
  });

  test('las minas de un Núcleo: blast, con su id', () => {
    const sim = core({ kind: 'mines', count: 2, spread: 0, radius: 30, delay: 0.5, damage: 50 });
    expect(untilDeath(sim)).toMatchObject({ by: 'blast', source: 'hive' });
  });

  test('una lluvia de meteoritos: blast, con el evento', () => {
    const sim = fragile((c) => {
      c.events = structuredClone(DEFAULT_CONTENT.events);
      c.events.slots = [];
      c.events.meteors = { ...c.events.meteors, spread: 0 };
    });
    expect(debugEvent(sim, 'meteors')).toBe('ok');
    expect(untilDeath(sim)).toMatchObject({ by: 'blast', source: 'meteors' });
  });

  test('una tormenta: hazard, con el evento', () => {
    const sim = fragile((c) => {
      c.events = structuredClone(DEFAULT_CONTENT.events);
      c.events.slots = [];
      c.events.storm = { ...c.events.storm, distance: 0 };
    });
    expect(debugEvent(sim, 'storm')).toBe('ok');
    expect(untilDeath(sim)).toMatchObject({ by: 'hazard', source: 'storm' });
  });

  test('la Estática: static, sin fuente', () => {
    const sim = fragile((c) => {
      c.stillness = { ...c.stillness, warn: 0, hurt: 0.5 };
    });
    sim.probes[0]!.hp = 5;
    expect(untilDeath(sim)).toMatchObject({ by: 'static', source: null });
  });

  test('cada tipo de daño se apunta tal cual llega', () => {
    const kinds: HarmKind[] = ['fauna', 'elite', 'core', 'shot', 'blast', 'hazard'];
    for (const by of kinds) {
      const sim = fragile();
      hurtProbe(sim, sim.probes[0]!, 10, { by, source: 'x' });
      expect(sim.probes[0]!.death, by).toEqual({ by, source: 'x', tick: 0 });
    }
  });

  test('mientras vive no hay causa, y el resumen de la partida dice la de su sonda', () => {
    const sim = fragile();
    expect(sim.probes[0]!.death).toBeNull();
    expect(runSummary(sim).death).toBeNull();
    spawnEnemy(sim, enemyDef(sim, 'dummy'), 0, 0);
    untilDeath(sim);
    expect(runSummary(sim).death).toEqual(sim.probes[0]!.death);
  });

  test('en grupo se apunta al caer, y la última caída manda', () => {
    const sim = quietSim(undefined, { probes: [0, 1].map(() => ({ probe: 'lumen', relics: [] })), coop: structuredClone(DEFAULT_COOP_RULES) });
    const a = sim.probes[0]!;
    hurtProbe(sim, a, 1e9, { by: 'fauna', source: 'mite' });
    expect(a.life).toBe('down');
    expect(a.death).toMatchObject({ by: 'fauna', source: 'mite' });
    a.life = 'up';
    a.alive = true;
    a.hp = 1;
    a.invulnT = 0;
    hurtProbe(sim, a, 1e9, { by: 'shot', source: 'ray' });
    expect(a.death).toMatchObject({ by: 'shot', source: 'ray' });
  });

  test('no entra en el hash de la partida', () => {
    const sim = fragile();
    const before = stateHash(sim);
    sim.probes[0]!.death = { by: 'core', source: 'hive', tick: 3 };
    expect(stateHash(sim)).toBe(before);
  });
});
