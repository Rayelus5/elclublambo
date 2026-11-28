import { expect, test } from 'vitest';
import { BLANK_RELIEF, brailleCells, brailleMask, DOT_BIT, dotCentre, domeNormal, reliefGrid, type Box } from '../src/cards/braille-dots';

// The braille relief of a card's back (Entrega 2 of the back's plan): the engine's 48-column text read as dots, laid on a
// grid computed from the box (never from a font, whose braille glyphs are not monospaced), so it never leaves the box.

test('cada carácter braille da sus ocho puntos con la numeración estándar', () => {
  expect(brailleMask('⠀')).toBe(0);
  expect(brailleMask('⣿')).toBe(0xff);
  // Dots 1, 2, 3 and 7 go down the left column; 4, 5, 6 and 8 down the right one.
  expect(brailleMask('⠁')).toBe(DOT_BIT[0]![0]); // dot 1: left, top
  expect(brailleMask('⠂')).toBe(DOT_BIT[0]![1]); // dot 2
  expect(brailleMask('⠄')).toBe(DOT_BIT[0]![2]); // dot 3
  expect(brailleMask('⡀')).toBe(DOT_BIT[0]![3]); // dot 7: left, bottom
  expect(brailleMask('⠈')).toBe(DOT_BIT[1]![0]); // dot 4: right, top
  expect(brailleMask('⠐')).toBe(DOT_BIT[1]![1]); // dot 5
  expect(brailleMask('⠠')).toBe(DOT_BIT[1]![2]); // dot 6
  expect(brailleMask('⢀')).toBe(DOT_BIT[1]![3]); // dot 8: right, bottom
  expect(DOT_BIT.flat().sort((a, b) => a - b)).toEqual([1, 2, 4, 8, 16, 32, 64, 128]);
  // Anything that is not braille is an empty cell.
  expect(brailleMask('a')).toBe(0);
  expect(brailleMask(' ')).toBe(0);
});

test('el texto se lee como una rejilla de celdas, línea a línea', () => {
  const cells = brailleCells('⠀⣿⠁\n⢀⠈');
  expect(cells.cols).toBe(3);
  expect(cells.rows).toBe(2);
  // A short line is padded with empty cells.
  expect([...cells.masks]).toEqual([0, 0xff, 0x01, 0x80, 0x08, 0]);
  expect(brailleCells(['⠁', '⠂']).masks).toEqual(new Uint8Array([1, 2]));
  // The blank sheet a card shows while its galaxy loads: 48 columns, 24 lines, no dot.
  const blank = brailleCells(BLANK_RELIEF);
  expect([blank.cols, blank.rows]).toEqual([48, 24]);
  expect(blank.masks.every((m) => m === 0)).toBe(true);
});

const boxes: Box[] = [
  { x: 0, y: 0, w: 590, h: 590 },
  { x: 13.5, y: 7.25, w: 145.3, h: 145.3 },
  { x: 31, y: 27, w: 333, h: 341 },
  { x: 2, y: 5, w: 600, h: 400 },
  { x: 0, y: 0, w: 96, h: 96 },
];

test('la rejilla de 48 × 24 cabe entera en su caja: cada punto con su sombra queda dentro', () => {
  for (const box of boxes) {
    const g = reliefGrid(box, 48, 24);
    expect(g.radius).toBeGreaterThan(0);
    expect(g.reach).toBeGreaterThanOrEqual(g.radius);
    for (let row = 0; row < 24; row++) {
      for (let col = 0; col < 48; col++) {
        for (let dx = 0; dx < 2; dx++) {
          for (let dy = 0; dy < 4; dy++) {
            const [x, y] = dotCentre(g, col, row, dx, dy);
            expect(x - g.reach, `${box.w}: ${col},${row}`).toBeGreaterThanOrEqual(box.x - 1e-9);
            expect(y - g.reach).toBeGreaterThanOrEqual(box.y - 1e-9);
            expect(x + g.reach).toBeLessThanOrEqual(box.x + box.w + 1e-9);
            expect(y + g.reach).toBeLessThanOrEqual(box.y + box.h + 1e-9);
          }
        }
      }
    }
  }
});

test('la rejilla es regular, va centrada y llena la caja', () => {
  for (const box of boxes) {
    const g = reliefGrid(box, 48, 24);
    // Constant pitch inside a cell, from cell to cell and from line to line.
    for (let col = 0; col < 47; col++) {
      expect(dotCentre(g, col + 1, 3, 0, 0)[0] - dotCentre(g, col, 3, 0, 0)[0]).toBeCloseTo(g.cellAdvance, 9);
      expect(dotCentre(g, col, 3, 1, 0)[0] - dotCentre(g, col, 3, 0, 0)[0]).toBeCloseTo(g.pitch, 9);
    }
    for (let row = 0; row < 23; row++) {
      expect(dotCentre(g, 5, row + 1, 0, 0)[1] - dotCentre(g, 5, row, 0, 0)[1]).toBeCloseTo(g.lineAdvance, 9);
      expect(dotCentre(g, 5, row, 0, 1)[1] - dotCentre(g, 5, row, 0, 0)[1]).toBeCloseTo(g.pitch, 9);
    }
    // The 96 × 96 dots make a square: a round galaxy stays round.
    expect(48 * g.cellAdvance).toBeCloseTo(24 * g.lineAdvance, 9);
    // Centred in the box (within a pixel), and it uses most of its shorter side.
    const [left, top] = dotCentre(g, 0, 0, 0, 0);
    const [right, bottom] = dotCentre(g, 47, 23, 1, 3);
    expect(Math.abs(left - box.x - (box.x + box.w - right))).toBeLessThanOrEqual(1);
    expect(Math.abs(top - box.y - (box.y + box.h - bottom))).toBeLessThanOrEqual(1);
    expect(Math.max(right - left + 2 * g.reach, bottom - top + 2 * g.reach)).toBeGreaterThan(0.9 * Math.min(box.w, box.h));
  }
});

test('con sitio, cada celda cae en píxeles enteros: todas se pintan igual', () => {
  const g = reliefGrid({ x: 0, y: 0, w: 590, h: 590 }, 48, 24);
  expect(Number.isInteger(g.cellAdvance)).toBe(true);
  expect(Number.isInteger(g.lineAdvance)).toBe(true);
  expect(g.x0 - g.reach).toBeCloseTo(Math.round(g.x0 - g.reach), 9);
});

test('el mapa de normales codifica cúpulas en espacio tangente (verde hacia arriba, como three.js)', () => {
  const r = 10;
  expect(domeNormal(0, 0, r, 0.6)).toEqual([128, 128, 255]);
  // Outside the dot the paper is flat.
  expect(domeNormal(r, 0, r, 0.6)).toEqual([128, 128, 255]);
  expect(domeNormal(8, 8, r, 0.6)).toEqual([128, 128, 255]);
  // A raised dot: its right side faces right, its upper side faces up (canvas y grows downwards).
  const right = domeNormal(5, 0, r, 0.6);
  expect(right[0]).toBeGreaterThan(160);
  expect(right[1]).toBe(128);
  const up = domeNormal(0, -5, r, 0.6);
  expect(up[1]).toBeGreaterThan(160);
  expect(up[0]).toBe(128);
  expect(domeNormal(0, 5, r, 0.6)[1]).toBeLessThan(96);
  // A debossed mark is the other way round.
  expect(domeNormal(5, 0, r, -0.2)[0]).toBeLessThan(128);
  // Every texel decodes to a unit vector.
  for (const [dx, dy] of [[3, 4], [-6, 2], [1, -9], [-4, -4]] as const) {
    const n = domeNormal(dx, dy, r, 0.6).map((c) => (c / 255) * 2 - 1);
    expect(Math.hypot(n[0]!, n[1]!, n[2]!)).toBeCloseTo(1, 1);
    expect(n[2]).toBeGreaterThan(0);
  }
});
