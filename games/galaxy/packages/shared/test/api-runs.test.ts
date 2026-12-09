import { describe, expect, test } from 'vitest';
import { DEFAULT_CONTENT, DEFAULT_COOP_RULES } from '@galaxy/sim';
import { coopSimOptions, finishRunRequestSchema, loadoutRequestSchema, replayOptionsOf, startRunRequestSchema } from '../src/index';

// Requests of the hangar and run API: strict, bounded and well formed before the server looks at them.

const finish = {
  outcome: 'died',
  ticks: 3600,
  depth: 2,
  kills: 120,
  bossKills: 1,
  level: 9,
  loot: [
    { coins: 4, dust: 2 },
    { coins: 1, dust: 0 },
  ],
  hash: '0123456789abcdef',
  inputs: 'AQEA',
};

describe('fin de partida', () => {
  test('acepta un final bien formado', () => {
    expect(finishRunRequestSchema.parse(finish)).toEqual(finish);
  });

  test('rechaza un botín de otra longitud que la profundidad, un hash mal formado y entradas que no son base64', () => {
    expect(() => finishRunRequestSchema.parse({ ...finish, loot: [{ coins: 1, dust: 1 }] })).toThrow(/loot_depth/);
    expect(() => finishRunRequestSchema.parse({ ...finish, hash: 'XYZ' })).toThrow();
    expect(() => finishRunRequestSchema.parse({ ...finish, inputs: 'no es base64!' })).toThrow();
    expect(() => finishRunRequestSchema.parse({ ...finish, outcome: 'won' })).toThrow();
    expect(() => finishRunRequestSchema.parse({ ...finish, ticks: -1 })).toThrow();
    expect(() => finishRunRequestSchema.parse({ ...finish, extra: 1 })).toThrow();
    expect(() => finishRunRequestSchema.parse({ ...finish, inputs: 'A'.repeat(2_800_004) })).toThrow();
  });
});

describe('inicio y equipo', () => {
  test('inicio: sector, sonda y versión de la simulación', () => {
    expect(startRunRequestSchema.parse({ sector: 'outer-nebula', probe: 'lumen', simVersion: '1.0.0' })).toBeTruthy();
    expect(() => startRunRequestSchema.parse({ sector: 'Outer Nebula', probe: 'lumen', simVersion: '1.0.0' })).toThrow();
  });

  test('equipo: hasta 6 huecos, vacíos permitidos, sin repetir galaxia', () => {
    const a = '00000000-0000-4000-8000-000000000001';
    const b = '00000000-0000-4000-8000-000000000002';
    expect(loadoutRequestSchema.parse({ relics: [a, null, b] })).toEqual({ relics: [a, null, b] });
    expect(() => loadoutRequestSchema.parse({ relics: [a, a] })).toThrow(/duplicate_ids/);
    expect(() => loadoutRequestSchema.parse({ relics: [a, null, null, null, null, null, b] })).toThrow();
  });
});

describe('incursión de prueba (modo depuración, 2026-11-15)', () => {
  test('el inicio y el fin aceptan test: true y nada más', () => {
    const start = { sector: 'outer-nebula', probe: 'lumen', simVersion: '1.0.0' };
    expect(startRunRequestSchema.parse({ ...start, test: true })).toEqual({ ...start, test: true });
    expect(startRunRequestSchema.parse(start)).toEqual(start);
    expect(() => startRunRequestSchema.parse({ ...start, test: false })).toThrow();
    expect(finishRunRequestSchema.parse({ ...finish, test: true })).toEqual({ ...finish, test: true });
    expect(() => finishRunRequestSchema.parse({ ...finish, test: false })).toThrow();
    expect(() => finishRunRequestSchema.parse({ ...finish, test: 'si' })).toThrow();
  });
});

// Beta 1.2 (SIM 1.24.0): the account level is part of the run's start, and its finish says what took the probe.
describe('nivel de cuenta y causa de muerte (beta 1.2)', () => {
  const start = { sector: 'outer-nebula', probe: 'lumen', simVersion: '1.24.0' };

  test('el inicio solo acepta un nivel de cuenta de prueba en una incursión de prueba', () => {
    expect(startRunRequestSchema.parse({ ...start, test: true, accountLevel: 20 })).toEqual({ ...start, test: true, accountLevel: 20 });
    expect(() => startRunRequestSchema.parse({ ...start, accountLevel: 20 })).toThrow(/account_level_needs_test/);
    for (const bad of [0, 100, 2.5, '20']) expect(() => startRunRequestSchema.parse({ ...start, test: true, accountLevel: bad })).toThrow();
  });

  test('el fin acepta qué acabó con la sonda, o nada, y rechaza lo que no lo es', () => {
    const death = { by: 'core', source: 'hive', tick: 3500 };
    expect(finishRunRequestSchema.parse({ ...finish, death })).toEqual({ ...finish, death });
    expect(finishRunRequestSchema.parse({ ...finish, death: null })).toEqual({ ...finish, death: null });
    expect(finishRunRequestSchema.parse({ ...finish, death: { by: 'static', source: null, tick: 0 } }).death).toEqual({ by: 'static', source: null, tick: 0 });
    expect(() => finishRunRequestSchema.parse({ ...finish, death: { ...death, by: 'lava' } })).toThrow();
    expect(() => finishRunRequestSchema.parse({ ...finish, death: { ...death, source: 'Núcleo!' } })).toThrow();
    expect(() => finishRunRequestSchema.parse({ ...finish, death: { ...death, tick: -1 } })).toThrow();
    expect(() => finishRunRequestSchema.parse({ ...finish, death: { ...death, extra: 1 } })).toThrow();
  });

  test('las opciones de la simulación llevan el nivel de cuenta de cada sonda (solo, en grupo y al repetir)', () => {
    const content = DEFAULT_CONTENT;
    const solo = { seed: '1', sector: 'outer-nebula', probe: 'lumen', relics: [], bonuses: [], variant: null, anomaly: null, content, accountLevel: 20 };
    expect(replayOptionsOf(solo).probes[0]!.accountLevel).toBe(20);
    expect(replayOptionsOf({ ...solo, accountLevel: undefined }).probes[0]!.accountLevel).toBeUndefined();
    const player = (accountLevel?: number) => ({ username: 'a', probe: 'lumen', relics: [], bonuses: [], variant: null, ...(accountLevel ? { accountLevel } : {}) });
    const group = coopSimOptions({ seed: '1', sector: 'outer-nebula', anomaly: null, content, rules: DEFAULT_COOP_RULES, players: [player(12), player()] });
    expect(group.probes.map((p) => p.accountLevel)).toEqual([12, undefined]);
  });
});
