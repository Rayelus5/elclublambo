import { describe, expect, test } from 'vitest';
import { deathColumns } from '../../src/runs/death';

// Beta 1.2 (SIM 1.24.0): what destroyed the probe goes to `death_cause` and `death_source` for «Equilibrio».

describe('qué acabó con la sonda, en su fila', () => {
  test('una muerte guarda la causa y su id', () => {
    expect(deathColumns('died', { by: 'shot', source: 'spitter', tick: 900 })).toEqual({ death_cause: 'shot', death_source: 'spitter' });
    expect(deathColumns('died', { by: 'static', source: null, tick: 900 })).toEqual({ death_cause: 'static', death_source: null });
  });

  test('una extracción, un abandono o un cliente que no lo dice no guardan nada', () => {
    const none = { death_cause: null, death_source: null };
    expect(deathColumns('extracted', { by: 'core', source: 'hive', tick: 900 })).toEqual(none);
    expect(deathColumns('abandoned', { by: 'core', source: 'hive', tick: 900 })).toEqual(none);
    expect(deathColumns('died', undefined)).toEqual(none);
    expect(deathColumns('died', null)).toEqual(none);
  });
});
