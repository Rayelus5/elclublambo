import { describe, expect, test } from 'vitest';
import { coneEdge, RAY_FADE, RAY_IN, RAY_OUT_TICKS, rayEnvelope, rayReach, rayTexel } from '../src/arena/stage/beams';

// Lasers that fade at their tip (2026-11-28, the owner: «habría que mejorar el final de dicho láser, añadiendo un fade
// … para que no se sienta algo tan sólido»). The ray's texture is pixel art made in code: a white core, its colour and a
// halo across; along it, its last 30 % thins and breaks up into a Bayer dither until nothing is left.

const W = 180;
const H = 14;
/** The mean light of four columns from `x` on (one period of the Bayer dither), across the whole ray. */
const column = (x: number, part: 'halo' | 'core', h = H) => {
  let sum = 0;
  for (let dx = 0; dx < 4; dx++) for (let y = 0; y < h; y++) sum += rayTexel(x + dx, y, W, h, part, 2);
  return sum / (4 * h);
};

describe('el láser se deshace en su punta', () => {
  test('igual de intenso hasta su último 30 %, y desde ahí cada vez menos, hasta nada', () => {
    expect(RAY_FADE).toBeCloseTo(0.3, 5);
    const body = column(Math.round(W * 0.3), 'halo');
    expect(column(Math.round(W * 0.6), 'halo')).toBeCloseTo(body, 5);
    const steps = [0.72, 0.8, 0.88, 0.95].map((f) => column(Math.round(W * f), 'halo'));
    expect(steps[0]!).toBeLessThan(body);
    for (let k = 1; k < steps.length; k++) expect(steps[k]!).toBeLessThan(steps[k - 1]!);
    expect(column(W - 4, 'halo')).toBeLessThan(body * 0.12);
  });

  test('en la punta se rompe en una trama: huecos entre píxeles encendidos, no un borde liso', () => {
    let holes = 0;
    for (let x = Math.round(W * 0.8); x < W; x++) {
      for (let y = 1; y + 1 < H; y++) {
        const here = rayTexel(x, y, W, H, 'halo', 2);
        const after = rayTexel(x + 1, y, W, H, 'halo', 2);
        if (here === 0 && after > 0) holes++;
      }
    }
    expect(holes).toBeGreaterThan(10);
  });

  test('de lado: núcleo intenso, su color y un halo tenue con el borde tramado', () => {
    const mid = Math.round(W * 0.4);
    const centre = rayTexel(mid, H / 2, W, H, 'halo', 2);
    const band = rayTexel(mid, 3, W, H, 'halo', 2);
    expect(centre).toBeGreaterThan(band);
    expect(band).toBeGreaterThan(0);
    // The outermost rows: dithered (some lit, some not).
    const edge = Array.from({ length: 16 }, (_, k) => rayTexel(mid + k, 0, W, H, 'halo', 2));
    expect(edge.some((a) => a === 0)).toBe(true);
    expect(edge.some((a) => a > 0)).toBe(true);
  });

  test('el núcleo blanco es fino y se acaba antes que el halo', () => {
    const mid = Math.round(W * 0.4);
    const lit = Array.from({ length: H }, (_, y) => rayTexel(mid, y, W, H, 'core', 2)).filter((a) => a > 0);
    expect(lit).toHaveLength(2);
    const thin = Array.from({ length: 7 }, (_, y) => rayTexel(mid, y, W, 7, 'core', 1)).filter((a) => a > 0);
    expect(thin).toHaveLength(1);
    expect(column(Math.round(W * 0.9), 'core')).toBe(0);
    expect(column(Math.round(W * 0.9), 'halo')).toBeGreaterThan(0);
  });

  test('pocos niveles de luz, como el pixel art', () => {
    const levels = new Set<number>();
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) levels.add(rayTexel(x, y, W, H, 'halo', 2));
    expect(levels.size).toBeLessThanOrEqual(8);
  });
});

describe('el láser se enciende y se apaga', () => {
  test('se enciende en unos 80 ms y se apaga en sus últimos ticks, sin saltos', () => {
    expect(rayEnvelope(0, 100)).toBe(0);
    expect(rayEnvelope(RAY_IN / 2, 100)).toBeGreaterThan(0);
    expect(rayEnvelope(RAY_IN / 2, 100)).toBeLessThan(1);
    expect(rayEnvelope(RAY_IN, 100)).toBe(1);
    expect(rayEnvelope(1, RAY_OUT_TICKS)).toBe(1);
    expect(rayEnvelope(1, RAY_OUT_TICKS / 2)).toBeCloseTo(0.5, 5);
    expect(rayEnvelope(1, 0)).toBe(0);
    // A lighthouse never ends.
    expect(rayEnvelope(1, Infinity)).toBe(1);
  });

  test('sale disparado desde la boquilla hasta su alcance; con movimiento reducido, entero desde el principio', () => {
    expect(rayReach(0, false)).toBeLessThan(0.2);
    expect(rayReach(RAY_IN / 2, false)).toBeGreaterThan(0.4);
    expect(rayReach(RAY_IN, false)).toBe(1);
    expect(rayReach(0, true)).toBe(1);
  });
});

describe('el borde del Lanzallamas', () => {
  test('se deshace en una trama: menos puntos cuanto más lejos, ninguno pasado su alcance', () => {
    const dots = coneEdge(0, 0, 100, 0, Math.PI / 6);
    expect(dots.length).toBeGreaterThan(20);
    const ring = (from: number, to: number) => dots.filter((d) => Math.hypot(d.x, d.y) >= from && Math.hypot(d.x, d.y) < to).length;
    expect(ring(70, 80)).toBeGreaterThan(ring(90, 101));
    for (const d of dots) {
      expect(Math.hypot(d.x, d.y)).toBeLessThanOrEqual(100.5);
      expect(Math.abs(Math.atan2(d.y, d.x))).toBeLessThanOrEqual(Math.PI / 6 + 0.02);
    }
  });
});
