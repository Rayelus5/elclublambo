import { expect, test } from 'vitest';
import { opaqueBox } from '../src/arena/stage/boss-scale';
import { afterFrame, bodyPixels, FALL_ACCENT, FALL_STOP, fallFrame, iceTexel, keepShare, pullFocus } from '../src/arena/stage/core-fall';
import type { SpriteDef } from '../src/arena/sprites';

// The Núcleo's fall on screen (lote 1.1; the owner's approved demo «caída»): the timeline as pure numbers. The blow
// freezes it white for an instant; the light fills it (rings, streaks, small blasts) while the camera leans towards it;
// it breathes in, holds one white point and bursts; then the camera comes home. Reduced motion keeps the light but
// drops the camera move, the jitter and half the particles.

const SECONDS = 7;

test('el golpe congela el Núcleo en blanco un instante y la cámara aún no se mueve', () => {
  const f = fallFrame(0.05 / SECONDS, SECONDS, false);
  expect(f.frozen).toBe(true);
  expect(f.white).toBe(1);
  expect(f.camK).toBe(0);
  expect(fallFrame((FALL_STOP + 0.05) / SECONDS, SECONDS, false).frozen).toBe(false);
});

test('mientras se llena de luz salen anillos, estelas y explosiones cada vez más seguido', () => {
  const early = fallFrame(0.15, SECONDS, false);
  const late = fallFrame(0.8, SECONDS, false);
  for (const key of ['streaks', 'booms', 'motes'] as const) {
    expect(early[key], key).toBeGreaterThan(0);
    expect(late[key], key).toBeGreaterThan(early[key]);
  }
  expect(late.ringEvery).toBeLessThan(early.ringEvery);
  expect(late.white).toBeGreaterThan(early.white);
  expect(early.inward).toBe(0);
  // The camera has leant in fully after its first second.
  expect(fallFrame(0.5, SECONDS, false).camK).toBe(1);
});

test('se recoge (implosión), aguanta un punto blanco y estalla', () => {
  const implode = fallFrame(0.9, SECONDS, false);
  expect(implode.implode).toBeGreaterThan(0);
  expect(implode.streaks).toBe(0);
  expect(implode.inward).toBeGreaterThan(0);
  expect(implode.pull).toBeGreaterThan(0);
  expect(implode.veil).toBeGreaterThan(fallFrame(0.5, SECONDS, false).veil);
  expect(implode.shrink).toBeLessThan(1);
  const held = fallFrame(0.98, SECONDS, false);
  expect(held.held).toBe(true);
  expect(held.inward).toBe(0);
});

test('con movimiento reducido no hay cámara ni temblor, y la mitad de partículas', () => {
  const full = fallFrame(0.6, SECONDS, false);
  const calm = fallFrame(0.6, SECONDS, true);
  expect(calm.camK).toBe(0);
  expect(calm.jitter).toBe(0);
  expect(full.jitter).toBeGreaterThan(0);
  expect(calm.booms).toBeCloseTo(full.booms / 2);
  expect(calm.motes).toBeCloseTo(full.motes / 2);
  expect(afterFrame(0.2, true).camK).toBe(0);
});

test('tras el estallido la cámara vuelve a la sonda y el destello se apaga', () => {
  expect(afterFrame(0, false).camK).toBe(1);
  expect(afterFrame(0, false).flash).toBeGreaterThan(0.5);
  expect(afterFrame(0, true).flash).toBeLessThan(afterFrame(0, false).flash);
  expect(afterFrame(1, false).camK).toBeGreaterThan(0);
  expect(afterFrame(1, false).camK).toBeLessThan(1);
  expect(afterFrame(2.5, false)).toMatchObject({ camK: 0, flash: 0 });
});

test('la cámara se inclina un tercio hacia el Núcleo, nunca más', () => {
  const leant = pullFocus({ x: 0, y: 0 }, { x: 300, y: -90 }, 1);
  expect(leant.x).toBeCloseTo(105);
  expect(leant.y).toBeCloseTo(-31.5);
  expect(pullFocus({ x: 10, y: 20 }, { x: 300, y: -90 }, 0)).toEqual({ x: 10, y: 20 });
});

// In a group a teammate may be far from the Núcleo that falls: the lean stops at a few probe lengths, so their own
// probe never leaves their screen (half a 1280 screen at zoom 2 is 320 units).
test('lejos del Núcleo la cámara se inclina como mucho 120 unidades y tu sonda sigue en pantalla', () => {
  const far = pullFocus({ x: 0, y: 0 }, { x: 1500, y: 0 }, 1);
  expect(far.x).toBeCloseTo(120);
  expect(far.y).toBeCloseTo(0);
  const diagonal = pullFocus({ x: 100, y: 100 }, { x: 100 + 3000, y: 100 + 4000 }, 1);
  expect(Math.hypot(diagonal.x - 100, diagonal.y - 100)).toBeCloseTo(120);
  expect(diagonal.x - 100).toBeCloseTo(72);
  // Halfway through the move, half of it.
  expect(pullFocus({ x: 0, y: 0 }, { x: 1500, y: 0 }, 0.5).x).toBeCloseTo(60);
});

test('las partículas tienen un presupuesto: con poco sitio se guarda solo una parte', () => {
  expect(keepShare(100, 500)).toBe(1);
  expect(keepShare(1000, 250)).toBe(0.25);
  expect(keepShare(50, 0)).toBe(0);
});

test('el hielo es un disco tramado con su borde brillante y nada fuera', () => {
  const r = 12;
  expect(iceTexel(r, r, r)).toBeGreaterThan(0);
  expect(iceTexel(0, 0, r)).toBe(0);
  // The rim is brighter than the inside.
  expect(iceTexel(r * 2 - 1, r, r)).toBeGreaterThan(0);
  let inside = 0;
  for (let y = 0; y <= r * 2; y++) for (let x = 0; x <= r * 2; x++) if (iceTexel(x, y, r) > 0) inside++;
  // A dithered disc: lit, but not solid.
  expect(inside).toBeGreaterThan(Math.PI * r * r * 0.3);
  expect(inside).toBeLessThan(Math.PI * (r + 1) * (r + 1));
});

test('cada bioma tiene su color de caída', () => {
  for (const biome of ['nebula', 'ice', 'reef', 'forge', 'rift'] as const) expect(FALL_ACCENT[biome]).toBeGreaterThan(0);
});

// PR4 draws a Núcleo at the size of its body (boss-scale.ts): the fall's white Núcleo and the pixels it breaks into keep
// that size and that centre, so nothing jumps at the blow.
test('los píxeles del Núcleo que cae salen a la medida de su cuerpo y centrados en su dibujo', () => {
  // An 8×8 drawing whose opaque part is a 4×4 block off its centre, with a contour pixel left out.
  const rows = ['........', '........', '........', '........', '..aaaa..', '..aaaa..', '..aaaa..', '..aaao..'];
  const def: SpriteDef = { w: 8, h: 8, frames: [rows], palette: { a: '#ff00ff', o: '#0b0c24' }, fps: 0, anchor: [0.5, 0.5] };
  const r = 10;
  const px = bodyPixels(def, opaqueBox(def), r);
  expect(px).toHaveLength(15);
  const xs = px.map(([x]) => x);
  const ys = px.map(([, y]) => y);
  // Each texel is 2r / 4 = 5 units: the block spans the body's diameter less one texel, centred on 0.
  expect(Math.min(...xs)).toBeCloseTo(-7.5);
  expect(Math.max(...xs)).toBeCloseTo(7.5);
  expect(Math.min(...ys)).toBeCloseTo(-7.5);
  expect(Math.max(...ys)).toBeCloseTo(7.5);
  expect(px[0]![2]).toBe(0xff00ff);
});
