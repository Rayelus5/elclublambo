import type { SimEvent } from '@galaxy/sim';
import { beforeEach, expect, test, vi } from 'vitest';
import { fakeContext } from './fake-audio';

// The arena's sounds through a silent WebAudio context: a relic's anomaly is heard (it once went off in silence and
// looked like a bug), only on its owner's screen.
const ctx = fakeContext();
vi.mock('../src/audio/mixer', () => ({ sfxOut: () => ({ ctx, out: ctx.createGain() }) }));
const { createBeaconClock, deathSound, playEvents } = await import('../src/arena/arena-sfx');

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

test('el zumbido de la caída se apaga solo si deja de recibir fotogramas (la pestaña oculta)', async () => {
  const { fallSound } = await import('../src/arena/arena-sfx');
  const gains = ctx.gains.length;
  fallSound(0.2);
  (ctx as unknown as { currentTime: number }).currentTime += 1;
  fallSound(0.5);
  const at = (ctx as unknown as { currentTime: number }).currentTime;
  // No more frames: what is already scheduled takes the level to silence within a second.
  const level = ctx.gains.slice(gains).find((g) => g.gain.moves.some((m) => Math.abs(m.value - 0.07) < 1e-9))!;
  const last = level.gain.moves.at(-1)!;
  expect(last.value).toBeLessThan(0.01);
  expect(last.at).toBeLessThanOrEqual(at + 1);
  fallSound(null);
});

test('pisar el hielo de la Escarcha cruje, solo en mi pantalla', () => {
  playEvents([{ t: 'frost', probe: 1, on: true }], 0);
  expect(ctx.started).toHaveLength(0);
  playEvents([{ t: 'frost', probe: 0, on: false }], 0);
  expect(ctx.started).toHaveLength(0);
  playEvents([{ t: 'frost', probe: 0, on: true }], 0);
  expect(ctx.started.filter((s) => s.kind === 'buffer').length).toBeGreaterThanOrEqual(1);
});

// Plan del lote 1.1, PR4: the beacon's own sounds, like the demo's. It arrives with a whoosh as its shaft falls, a thump
// where it lands, a tick per segment as the pad unfolds and a chime once it is up; the lift-off is a rising whoosh over
// a bright arpeggio. While it is held, every segment that fills rings a note higher, and its last 10 s tick.
const now = () => (ctx as unknown as { currentTime: number }).currentTime;
const wait = (s: number) => {
  (ctx as unknown as { currentTime: number }).currentTime += s;
};

test('la baliza llega con un silbido que cae, un golpe al posarse y una campanilla al desplegarse', () => {
  const t0 = now();
  playEvents([{ t: 'beaconOpen', x: 0, y: 0 }], 0);
  const noise = ctx.started.filter((s) => s.kind === 'buffer');
  const tones = ctx.started.filter((s) => s.kind === 'osc');
  // The whoosh now, the crunch of its landing after the fall.
  expect(noise.some((s) => s.at === t0)).toBe(true);
  expect(noise.some((s) => s.at > t0 + 0.3 && s.at < t0 + 0.4)).toBe(true);
  // The pad's ticks one after another, and the chime once it has unfolded.
  expect(tones.filter((s) => s.at > t0 + 0.35 && s.at < t0 + 0.95).length).toBeGreaterThanOrEqual(12);
  expect(tones.some((s) => s.at >= t0 + 0.9)).toBe(true);
});

test('al extraer, un silbido que sube y un arpegio brillante', () => {
  playEvents([{ t: 'extracted' }], 0);
  expect(ctx.started.filter((s) => s.kind === 'buffer').length).toBeGreaterThanOrEqual(1);
  expect(ctx.started.filter((s) => s.kind === 'osc').length).toBeGreaterThanOrEqual(5);
});

/** A beacon `left` s before it closes, with `hold` s of its 8 held. */
const beacon = (left: number, hold = 0) => ({ x: 100, y: 50, t: Math.round(left * 60), hold: Math.round(hold * 60), holdNeeded: 480, radius: 70 });

test('en sus últimos 10 s la baliza hace tic cada segundo, y antes no', () => {
  const clock = createBeaconClock();
  const ticks: number[] = [];
  for (let k = 14 * 60; k >= 0; k--) {
    wait(1 / 60);
    const before = ctx.started.length;
    clock.update(beacon(k / 60));
    if (ctx.started.length > before) ticks.push(k / 60);
  }
  expect(ticks).toHaveLength(10);
  expect(Math.max(...ticks)).toBeLessThanOrEqual(10);
  expect(Math.min(...ticks)).toBeGreaterThan(0);
});

test('cada segmento que se llena suena una nota más aguda', () => {
  const clock = createBeaconClock();
  let chimes = 0;
  for (let k = 0; k <= 480; k++) {
    wait(1 / 60);
    const before = ctx.started.length;
    clock.update(beacon(40, k / 60));
    if (ctx.started.length > before) chimes++;
  }
  expect(chimes).toBe(12);
});

test('con una baliza que acaba de aparecer, o mientras se pone al día, no suena nada', () => {
  const clock = createBeaconClock();
  clock.update(beacon(5, 4));
  expect(ctx.started).toHaveLength(0);
  // Catching up (co-op): it keeps count without sounding, and does not owe the ticks afterwards.
  for (let k = 5 * 60; k >= 2 * 60; k--) clock.update(beacon(k / 60, 4), false);
  expect(ctx.started).toHaveLength(0);
  wait(1);
  clock.update(beacon(1.9, 4));
  expect(ctx.started).toHaveLength(0);
  clock.update(beacon(0.9, 4));
  expect(ctx.started.length).toBeGreaterThan(0);
  // Gone (closed or extracted): silence.
  ctx.started.length = 0;
  clock.update(null);
  expect(ctx.started).toHaveLength(0);
});

// Plan «pulir los detalles» (2026-12-12): the death's long noises (the burst's rumble, the breath under the mosaic)
// outlast the 0.6 s noise buffer; it loops so they are heard their whole length instead of stopping short.
test('los ruidos largos de la muerte suenan enteros: su ruido se repite en vez de cortarse', () => {
  ctx.sources.length = 0;
  deathSound('solo', false);
  const long = ctx.sources.filter((src) => src.started !== null && src.buffer && (src.stops[0] ?? 0) - src.started > src.buffer.length / src.buffer.sampleRate);
  expect(long.length).toBeGreaterThanOrEqual(2);
  expect(long.every((src) => src.loop)).toBe(true);
});
