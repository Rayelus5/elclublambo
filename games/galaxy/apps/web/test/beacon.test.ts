import { expect, test } from 'vitest';
import { type BeaconMoment, beaconLook, DROP, LAST_SECONDS, LIFT_SHOW, liftRise, READY, ringTexels, SEGMENTS, segmentFill, SHUT_SHOW, stutter } from '../src/arena/stage/beacon';

// Plan del lote 1.1, PR4: the extraction beacon, drawn like the approved demo («Baliza»). Its timeline is pure (the
// simulation's clock in, what to draw out), so it is tested here without a renderer; the drawing itself is checked in
// the browser (arena.browser.test.ts).

const at = (m: Partial<BeaconMoment>): BeaconMoment => ({ age: READY + 2, progress: 0, left: 50, t: 3, reduced: false, lift: null, shut: null, ...m });

test('llega del cielo: un haz cae en 0,35 s y después se despliega la plataforma', () => {
  const falling = beaconLook(at({ age: 0.1 }));
  expect(falling.fall).toBeCloseTo(0.1 / DROP);
  expect(falling.pad).toBe(0);
  expect(falling.width).toBe(0);
  expect(falling.light).toBe(0);
  // It lands: the pad starts to unfold and the column comes out white.
  const landed = beaconLook(at({ age: DROP + 0.02 }));
  expect(landed.fall).toBeNull();
  expect(landed.unfold).toBeGreaterThan(0);
  expect(landed.unfold).toBeLessThan(0.1);
  expect(landed.white).toBeGreaterThan(0.6);
  expect(landed.width).toBeGreaterThan(0);
  // Unfolded: the pad, the braille track and the column whole; the white flash is over.
  const ready = beaconLook(at({ age: READY }));
  expect(ready.unfold).toBe(1);
  expect(ready.pad).toBe(1);
  expect(ready.braille).toBe(1);
  expect(ready.white).toBe(0);
  expect(ready.width).toBeGreaterThan(landed.width);
});

test('los segmentos se llenan en el sentido de las agujas del reloj, uno tras otro', () => {
  expect(Array.from({ length: SEGMENTS }, (_, i) => segmentFill(0, i))).toEqual(Array(SEGMENTS).fill(0));
  const half = Array.from({ length: SEGMENTS }, (_, i) => segmentFill(0.5, i));
  expect(half).toEqual([1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0]);
  expect(segmentFill(1.5 / SEGMENTS, 1)).toBeCloseTo(0.5);
  expect(Array.from({ length: SEGMENTS }, (_, i) => segmentFill(1, i))).toEqual(Array(SEGMENTS).fill(1));
});

test('al aguantar dentro, la columna se ensancha y se enciende', () => {
  const empty = beaconLook(at({ progress: 0 }));
  const full = beaconLook(at({ progress: 1 }));
  expect(full.width).toBeGreaterThan(empty.width);
  expect(full.light).toBeGreaterThan(empty.light);
  // Widths are a few texture sizes (multiples of 4), not one per frame.
  for (let p = 0; p <= 1; p += 0.05) expect(beaconLook(at({ progress: p })).width % 4).toBe(0);
});

test('en los últimos 10 s avisa: segmentos en rojo, luces que corren y la columna que titubea', () => {
  expect(beaconLook(at({ left: LAST_SECONDS + 0.5 })).closing).toBe(false);
  expect(beaconLook(at({ left: LAST_SECONDS - 0.5 })).closing).toBe(true);
  // The red blinks on and off.
  const blinks = new Set(Array.from({ length: 40 }, (_, k) => beaconLook(at({ left: 5, t: k * 0.1 })).blink));
  expect(blinks).toEqual(new Set([true, false]));
  // The column dims now and then while it warns, never while it does not.
  const lights = (left: number) => Array.from({ length: 120 }, (_, k) => beaconLook(at({ left, t: 10 + k / 60 })).light);
  const calm = lights(30);
  const warn = lights(5);
  expect(Math.min(...warn)).toBeLessThan(Math.min(...calm) * 0.7);
});

test('su titubeo no pasa de 2 destellos por segundo (fotosensibilidad)', () => {
  let dips = 0;
  for (let second = 0; second < 30; second++) {
    let inSecond = 0;
    let was = 1;
    for (let k = 0; k < 120; k++) {
      const v = stutter(second + k / 120);
      if (v < 1 && was === 1) inSecond++;
      was = v;
    }
    expect(inSecond, `segundo ${second}`).toBeLessThanOrEqual(2);
    dips += inSecond;
  }
  expect(dips).toBeGreaterThan(20);
});

test('con movimiento reducido se queda quieta: sin haz que cae, sin giro, sin parpadeo y sin despegue', () => {
  const first = beaconLook(at({ age: 0.1, reduced: true }));
  expect(first.fall).toBeNull();
  for (const t of [0, 1.3, 7.7]) {
    const look = beaconLook(at({ t, left: 5, reduced: true }));
    expect(look.spin).toBe(0);
    expect(look.bspin).toBe(0);
    expect(look.head).toBe(-1);
    expect(look.blink).toBe(true);
  }
  // Its light does not breathe or stutter, even while it warns; it only fades in.
  const lights = Array.from({ length: 90 }, (_, k) => beaconLook(at({ t: k / 30, left: 5, reduced: true })).light);
  expect(new Set(lights).size).toBe(1);
  expect(beaconLook(at({ age: 0.2, reduced: true })).light).toBeLessThan(lights[0]!);
  // The column is whole at once: it does not open out from a thin beam.
  expect(beaconLook(at({ age: 0.2, reduced: true })).width).toBe(beaconLook(at({ reduced: true })).width);
  expect(liftRise(0.8, true)).toBe(0);
});

test('al extraer, la columna estalla en blanco y la sonda despega', () => {
  const flash = beaconLook(at({ lift: 0.1, progress: 1 }));
  expect(flash.white).toBeGreaterThan(0.8);
  expect(flash.stretch).toBeGreaterThan(1.5);
  expect(flash.closing).toBe(false);
  const later = beaconLook(at({ lift: 1.2, progress: 1 }));
  expect(later.stretch).toBeLessThan(1);
  expect(later.pad).toBeLessThan(0.5);
  expect(liftRise(0.5, false)).toBeLessThan(-50);
  expect(liftRise(1, false)).toBeLessThan(liftRise(0.5, false));
  expect(beaconLook(at({ lift: LIFT_SHOW, progress: 1 })).gone).toBe(true);
});

test('si se cierra sin nadie dentro, se apaga en medio segundo', () => {
  const open = beaconLook(at({}));
  const closing = beaconLook(at({ shut: SHUT_SHOW / 2 }));
  expect(closing.light).toBeLessThan(open.light);
  expect(closing.pad).toBeLessThan(open.pad);
  expect(closing.gone).toBe(false);
  expect(beaconLook(at({ shut: SHUT_SHOW })).gone).toBe(true);
});

test('un anillo de texels enteros a su radio, recortado en arco y deshecho por la trama', () => {
  const ring = ringTexels([], 0, 0, 20, 1);
  expect(ring.length).toBeGreaterThan(100);
  for (let i = 0; i < ring.length; i += 2) {
    expect(Number.isInteger(ring[i])).toBe(true);
    const d = Math.hypot(ring[i]! + 0.5, ring[i + 1]! + 0.5);
    expect(d).toBeGreaterThan(18.5);
    expect(d).toBeLessThan(21.5);
    if (i >= 2) expect(ring[i] === ring[i - 2] && ring[i + 1] === ring[i - 1]).toBe(false);
  }
  // A quarter arc keeps to its quarter; three rows are thicker; a full dither leaves nothing.
  const arc = ringTexels([], 0, 0, 20, 1, 0, 0, Math.PI / 2);
  for (let i = 0; i < arc.length; i += 2) expect(arc[i]! >= -1 && arc[i + 1]! >= -1).toBe(true);
  expect(ringTexels([], 0, 0, 20, 3).length).toBeGreaterThan(ring.length * 2);
  expect(ringTexels([], 0, 0, 20, 1, 1)).toHaveLength(0);
  expect(ringTexels([], 0, 0, 20, 1, 0.5).length).toBeLessThan(ring.length * 0.75);
});
