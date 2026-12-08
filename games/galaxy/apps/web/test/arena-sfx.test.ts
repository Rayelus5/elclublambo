import type { SimEvent } from '@galaxy/sim';
import { beforeEach, expect, test, vi } from 'vitest';
import { fakeContext } from './fake-audio';

// The arena's sounds through a silent WebAudio context: a relic's anomaly is heard (it once went off in silence and
// looked like a bug), only on its owner's screen.
const ctx = fakeContext();
vi.mock('../src/audio/mixer', () => ({ sfxOut: () => ({ ctx, out: ctx.createGain() }) }));
const { playEvents } = await import('../src/arena/arena-sfx');

const anomaly = (probe: number, what: 'blink' | 'freeze' | 'strike'): SimEvent => ({ t: 'anomaly', probe, what, fx: 0, fy: 0, tx: 0, ty: 0, radius: 0, targets: [] });

beforeEach(() => {
  ctx.started.length = 0;
  (ctx as unknown as { currentTime: number }).currentTime += 10;
});

test('la anomalía suena: un chasquido de estática y dos pasos que bajan', () => {
  playEvents([anomaly(0, 'blink')], 0);
  expect(ctx.started.filter((s) => s.kind === 'buffer').length).toBeGreaterThanOrEqual(3);
  expect(ctx.started.filter((s) => s.kind === 'osc').length).toBeGreaterThanOrEqual(2);
});

test('la de un compañero no suena en mi pantalla', () => {
  playEvents([anomaly(1, 'strike')], 0);
  expect(ctx.started).toHaveLength(0);
});

// The volatile elite (the owner, 2026-11-14: «no hay ninguna animación … ni sonido ni nada al explotar»): its fuse beeps
// faster and faster, and the blast is a deep thump with a crack of debris.
test('la mecha de una explosión pita cada vez más rápido y el estallido suena grave', () => {
  playEvents([{ t: 'telegraph', kind: 'explode', x: 0, y: 0, angle: 0, ticks: 72, radius: 50 }], 0);
  const beeps = ctx.started.filter((s) => s.kind === 'osc');
  expect(beeps).toHaveLength(5);
  ctx.started.length = 0;
  playEvents([{ t: 'blast', x: 0, y: 0, radius: 50 }], 0);
  expect(ctx.started.filter((s) => s.kind === 'osc').length).toBe(2);
  expect(ctx.started.filter((s) => s.kind === 'buffer').length).toBe(1);
});

test('otros avisos no pitan', () => {
  playEvents([{ t: 'telegraph', kind: 'charge', x: 0, y: 0, angle: 0, ticks: 40, radius: 160 }], 0);
  expect(ctx.started).toHaveLength(0);
});

// «Rayos que se ven» (2026-11-28): a jump between enemies crackles, short and quiet; a crowd of jumps in the same
// instant is one crackle, and a plain hit only blips as before.
test('un salto entre enemigos suena con un chasquido eléctrico, una vez aunque salten muchos a la vez', () => {
  const jump = (x: number): SimEvent => ({ t: 'hit', x, y: 0, amount: 5, crit: false, element: null, fx: 0, fy: 0, fe: 'shock' });
  playEvents([{ t: 'hit', x: 0, y: 0, amount: 5, crit: false, element: null }], 0);
  expect(ctx.started.filter((s) => s.kind === 'buffer')).toHaveLength(0);
  ctx.started.length = 0;
  (ctx as unknown as { currentTime: number }).currentTime += 10;
  playEvents([jump(40), jump(60), jump(80)], 0);
  expect(ctx.started.filter((s) => s.kind === 'buffer')).toHaveLength(1);
  ctx.started.length = 0;
  playEvents([jump(90)], 0);
  expect(ctx.started.filter((s) => s.kind === 'buffer')).toHaveLength(0);
});

// Lote 1.1, the Núcleo's fall: a crack at the killing blow, a drone that rises with the fall (its filter opens and its
// tremble quickens) and goes quiet in pause, a boom with a bright chord at the burst, and a crunch on stepping on ice.
test('la caída del Núcleo suena: chasquido, zumbido que sube y estallido con acorde', async () => {
  const { fallSound } = await import('../src/arena/arena-sfx');
  playEvents([{ t: 'bossDown', x: 0, y: 0, boss: 'hive', ticks: 420 }], 0);
  expect(ctx.started.filter((s) => s.kind === 'buffer').length).toBeGreaterThanOrEqual(1);
  expect(ctx.started.filter((s) => s.kind === 'osc').length).toBeGreaterThanOrEqual(1);
  ctx.started.length = 0;
  const gains = ctx.gains.length;
  fallSound(0.1);
  const voices = ctx.started.length;
  expect(voices).toBeGreaterThanOrEqual(2);
  fallSound(0.6);
  // The same drone: nothing new starts while it plays.
  expect(ctx.started.length).toBe(voices);
  fallSound(null);
  // Its level fades out from where it is.
  const faded = ctx.gains.slice(gains).filter((g) => g.gain.moves.some((m) => m.kind === 'cancel'));
  expect(faded).toHaveLength(1);
  expect(faded[0]!.gain.moves.at(-1)!.value).toBeLessThan(0.01);
  ctx.started.length = 0;
  playEvents([{ t: 'coreBurst', x: 0, y: 0, boss: 'hive' }], 0);
  expect(ctx.started.filter((s) => s.kind === 'osc').length).toBeGreaterThanOrEqual(5);
  expect(ctx.started.filter((s) => s.kind === 'buffer').length).toBeGreaterThanOrEqual(1);
});

test('pisar el hielo de la Escarcha cruje, solo en mi pantalla', () => {
  playEvents([{ t: 'frost', probe: 1, on: true }], 0);
  expect(ctx.started).toHaveLength(0);
  playEvents([{ t: 'frost', probe: 0, on: false }], 0);
  expect(ctx.started).toHaveLength(0);
  playEvents([{ t: 'frost', probe: 0, on: true }], 0);
  expect(ctx.started.filter((s) => s.kind === 'buffer').length).toBeGreaterThanOrEqual(1);
});
