import { expect, test } from 'vitest';
import { lampNote, LIGHTUP, lightOnAt, lightsOf, lit } from '../src/station/lightup';

// A room repaired lights up light by light (lote 1.1, PR8, the approved demo): its lamps are the bright pixels of the
// working room's first frame, joined when they touch, turned on from left to right (a little scattered) before the
// sweep, each with a short stutter.

/** A strip of four 64×44 frames, dark, with these pixels painted (in the first frame unless x ≥ 64). */
function strip(paint: [number, number, [number, number, number]][]): { data: Uint8ClampedArray; w: number; h: number } {
  const w = 256;
  const h = 44;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([20, 24, 60, 255], i * 4);
  for (const [x, y, rgb] of paint) data.set([...rgb, 255], (y * w + x) * 4);
  return { data, w, h };
}
const WHITE: [number, number, number] = [255, 255, 255];
const NOVA: [number, number, number] = [255, 77, 109];

test('cada lámpara es un grupo de píxeles claros que se tocan, de izquierda a derecha', () => {
  const lights = lightsOf(
    strip([
      [40, 10, WHITE],
      [41, 10, WHITE],
      [41, 11, WHITE],
      [5, 30, NOVA],
      [6, 30, NOVA],
      [60, 2, WHITE],
      // Another frame's pixel is not a lamp of the first.
      [70, 10, WHITE],
    ]),
  );
  expect(lights.map((l) => l.px.length)).toEqual([2, 3, 1]);
  expect(lights[0]).toMatchObject({ cx: 5.5, cy: 30 });
  expect(lights[1]!.cx).toBeCloseTo(40 + 2 / 3, 6);
  // A dull pixel (the room's dark paint) never lights.
  expect(lightsOf(strip([[10, 10, [90, 90, 110]]]))).toEqual([]);
});

test('una sala con muchas luces las junta en grupos, sin perder ninguna', () => {
  const many = strip(Array.from({ length: 30 }, (_, i) => [i * 2, 20, WHITE] as [number, number, [number, number, number]]));
  const lights = lightsOf(many, 16);
  expect(lights).toHaveLength(16);
  expect(lights.reduce((n, l) => n + l.px.length, 0)).toBe(30);
  // The same room always lights up in the same order.
  expect(lightsOf(many, 16)).toEqual(lights);
});

test('las luces se encienden una tras otra antes del barrido, con un parpadeo al nacer', () => {
  const n = 8;
  const at = Array.from({ length: n }, (_, i) => lightOnAt(i, n));
  for (let i = 1; i < n; i++) expect(at[i]).toBeGreaterThan(at[i - 1]!);
  expect(at[0]).toBeGreaterThanOrEqual(LIGHTUP.lights);
  expect(at[n - 1]).toBeLessThan(LIGHTUP.sweep);
  expect(LIGHTUP.sweep).toBeLessThan(LIGHTUP.flash);
  // Before its moment it is off; just after, it stutters off and on once; then it stays on.
  expect(lit(at[2]! - 0.01, at[2]!, false)).toBe(false);
  expect(lit(at[2]! + 0.02, at[2]!, false)).toBe(false);
  expect(lit(at[2]! + 0.05, at[2]!, false)).toBe(true);
  expect(lit(at[2]! + 0.085, at[2]!, false)).toBe(false);
  expect(lit(at[2]! + 0.2, at[2]!, false)).toBe(true);
  // With reduced motion there is no stutter (and no light-up at all on the screen).
  expect(lit(at[2]! + 0.02, at[2]!, true)).toBe(true);
});

// Beta 1.2, M2: after a stall (a hidden tab, a long frame) every lamp that came on meanwhile played its note in the same
// frame, a chord. They all count as on, and only the last one sounds.
test('tras un parón, las luces que se encendieron a la vez suenan como una sola nota', () => {
  const n = 6;
  const on = Array.from({ length: n }, (_, i) => lightOnAt(i, n));
  // Before the first light, nothing; as it shows (after its first stutter), its note.
  expect(lampNote(on[0]! + 0.01, on, 0)).toEqual({ heard: 0, note: null });
  expect(lampNote(on[0]! + 0.05, on, 0)).toEqual({ heard: 1, note: 0 });
  // Nothing new the next frame.
  expect(lampNote(on[0]! + 0.06, on, 1)).toEqual({ heard: 1, note: null });
  // A stall: four more came on meanwhile; one note, the last one's.
  expect(lampNote(on[4]! + 0.05, on, 1)).toEqual({ heard: 5, note: 4 });
  // And after the last light, nothing more to play.
  expect(lampNote(LIGHTUP.flash, on, 6)).toEqual({ heard: 6, note: null });
});
