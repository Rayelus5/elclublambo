import { expect, test } from 'vitest';
import { runScene, type RunMood } from '../src/audio/music/state';

// The music of a run (plan «banda sonora», part A): calm at first, combat from the second layer or at the beacon, danger
// with little life left, the Núcleo's own piece while it is on the field (the deep one its own; the others alternate by
// layer), dimmed while choosing a level-up, ducked in pause.

const mood = (over: Partial<RunMood> = {}): RunMood => ({ hp: 100, maxHp: 100, phase: 'waves', layer: 1, status: 'running', boss: null, ...over });

test.each([
  ['las primeras oleadas, calma', mood(), 1],
  ['la segunda capa, combate', mood({ layer: 2 }), 2],
  ['la baliza, combate', mood({ phase: 'beacon' }), 2],
  ['poca vida, peligro', mood({ hp: 25 }), 3],
  ['el Núcleo, combate', mood({ phase: 'boss', boss: { phase: 1 } }), 2],
  ['el Núcleo en su segunda fase, peligro', mood({ phase: 'boss', boss: { phase: 2 } }), 3],
] as const)('%s', (_, m, intensity) => {
  const scene = runScene(m, 'ice', false, false);
  expect(scene).toMatchObject({ kind: 'run', biome: 'ice', intensity });
});

test('el Núcleo trae su pieza: el profundo la suya, los demás alternan por capa', () => {
  expect(runScene(mood(), 'reef', false, false)).toMatchObject({ boss: null });
  expect(runScene(mood({ phase: 'boss', layer: 1, boss: { phase: 1 } }), 'reef', false, false)).toMatchObject({ boss: { deep: false, form: 1 } });
  expect(runScene(mood({ phase: 'boss', layer: 2, boss: { phase: 1 } }), 'reef', false, false)).toMatchObject({ boss: { deep: false, form: 2 } });
  expect(runScene(mood({ phase: 'boss', layer: 4, boss: { phase: 1 } }), 'reef', true, false)).toMatchObject({ boss: { deep: true } });
});

test('el Núcleo dice de qué sector es: la OST toca el tema de ese sector', () => {
  expect(runScene(mood({ phase: 'boss', layer: 1, boss: { phase: 1 } }), 'forge', false, false)).toMatchObject({ boss: { sector: 'forge' } });
  expect(runScene(mood({ phase: 'fall', layer: 1 }), 'rift', false, false)).toMatchObject({ boss: { sector: 'rift' } });
});

test('mientras cae el Núcleo sigue su pieza, más baja, y al estallar vuelve la de la capa', () => {
  // Lote 1.1: the Núcleo is gone from the field during its fall, but its piece holds until it bursts.
  expect(runScene(mood({ phase: 'fall', layer: 1 }), 'reef', false, false)).toMatchObject({ boss: { deep: false, form: 1 }, intensity: 2, fall: true });
  expect(runScene(mood({ phase: 'fall', layer: 4 }), 'reef', true, false)).toMatchObject({ boss: { deep: true }, fall: true });
  expect(runScene(mood({ phase: 'beacon', layer: 1 }), 'reef', false, false)).toMatchObject({ boss: null, fall: false });
});

test('eligiendo mejora se atenúa, y en pausa baja', () => {
  expect(runScene(mood({ status: 'choosing' }), 'nebula', false, false)).toMatchObject({ choosing: true, paused: false });
  expect(runScene(mood(), 'nebula', false, true)).toMatchObject({ choosing: false, paused: true });
});

test('al acabar (extraída o caída) la partida ya no manda en la música: suenan el remate y los resultados', () => {
  expect(runScene(mood({ status: 'dead', hp: 0 }), 'nebula', false, false)).toBeNull();
  expect(runScene(mood({ status: 'extracted' }), 'nebula', false, false)).toBeNull();
});
