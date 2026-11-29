import { describe, expect, test } from 'vitest';
import { gradientFbmAt, gradientNoiseAt, gradientWarpedFbmAt, valueNoiseAt } from '../src/index';

// Engine 1.1.0 (2026-11-29): the nebular dust and the CMB move from value noise to gradient noise. Value noise
// interpolates random heights on an integer lattice, so a steep threshold on it leaves contours lined up with the axes
// (the dust's «square edges» the owner saw); gradient noise interpolates random slopes and has no such grain. Its
// gradients come from a fixed table (no trigonometry at run time), so every browser draws the same dots.

describe('ruido de gradiente', () => {
  test('vale 0,5 en cada nudo de la red: sin alturas en la rejilla, sin escalones alineados', () => {
    for (const seed of [1, 7, 4242]) {
      for (const [x, y] of [
        [0, 0],
        [3, -2],
        [-5, 11],
        [17, 4],
      ]) {
        expect(gradientNoiseAt(x!, y!, seed)).toBe(0.5);
      }
    }
    // The value noise it replaces is not: its lattice carries the heights.
    expect(new Set([0, 1, 2, 3].map((i) => valueNoiseAt(i, 0, 7))).size).toBeGreaterThan(1);
  });

  test('entre 0 y 1, continuo y sin saltos', () => {
    let worst = 0;
    for (let k = 0; k < 4000; k++) {
      const x = (k % 80) * 0.137 - 3;
      const y = Math.floor(k / 80) * 0.173 - 4;
      const a = gradientNoiseAt(x, y, 99);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(1);
      worst = Math.max(worst, Math.abs(gradientNoiseAt(x + 1e-3, y, 99) - a), Math.abs(gradientNoiseAt(x, y + 1e-3, 99) - a));
    }
    expect(worst).toBeLessThan(0.01);
  });

  test('determinista y distinto con cada semilla', () => {
    expect(gradientNoiseAt(1.234, 5.678, 11)).toBe(gradientNoiseAt(1.234, 5.678, 11));
    expect(gradientNoiseAt(1.234, 5.678, 11)).not.toBe(gradientNoiseAt(1.234, 5.678, 12));
    expect(gradientFbmAt(0.3, 0.7, 5)).toBe(gradientFbmAt(0.3, 0.7, 5));
    expect(gradientWarpedFbmAt(0.3, 0.7, 5, 0.9, 6)).toBe(gradientWarpedFbmAt(0.3, 0.7, 5, 0.9, 6));
  });

  test('su fBm y su fBm deformado se quedan entre 0 y 1, centrados', () => {
    let sum = 0;
    const n = 2500;
    for (let k = 0; k < n; k++) {
      const x = (k % 50) * 0.21;
      const y = Math.floor(k / 50) * 0.19;
      const f = gradientFbmAt(x, y, 3, 6);
      const w = gradientWarpedFbmAt(x, y, 3, 0.9, 6);
      for (const v of [f, w]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      sum += f;
    }
    expect(sum / n).toBeGreaterThan(0.4);
    expect(sum / n).toBeLessThan(0.6);
  });
});
