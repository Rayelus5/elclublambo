import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { braille, flakeCount, starCount } from '../src/client/sky-math';
import { isWinter, WINTER } from '../src/client/winter-window';

// Portada v2, PR 1 (plan 2026-12-12, mock-up approved by the owner): the live deep-space sky all year, and the winter
// snow and frost only from 1 December to 31 January, by the visitor's own date.

test('el invierno de la portada va del 1 de diciembre al 31 de enero, con la fecha del visitante', () => {
  expect(WINTER).toEqual({ from: { month: 12, day: 1 }, to: { month: 1, day: 31 } });
  // Local dates: the visitor's calendar decides, wherever they are.
  expect(isWinter(new Date(2026, 11, 1, 0, 0))).toBe(true);
  expect(isWinter(new Date(2026, 11, 24, 20, 0))).toBe(true);
  expect(isWinter(new Date(2027, 0, 1, 0, 0))).toBe(true);
  expect(isWinter(new Date(2027, 0, 31, 23, 59))).toBe(true);
  expect(isWinter(new Date(2026, 10, 30, 23, 59))).toBe(false);
  expect(isWinter(new Date(2027, 1, 1, 0, 0))).toBe(false);
  expect(isWinter(new Date(2027, 6, 15, 12, 0))).toBe(false);
});

test('las galaxias lejanas se dibujan en celdas braille: dos columnas y cuatro filas de puntos por celda', () => {
  for (let i = 0; i < 400; i++) {
    const x = Math.random() * 600;
    const y = Math.random() * 400;
    const [bx, by] = braille(x, y);
    // Cells are 5 wide and 9 tall; the dots sit at columns 0 and 2 and rows 0, 2, 4 and 6 of their cell.
    expect([0, 2]).toContain(bx % 5);
    expect([0, 2, 4, 6]).toContain(by % 9);
    // Each point moves to a dot of its own cell, never further than the cell.
    expect(Math.abs(bx - x)).toBeLessThan(5);
    expect(Math.abs(by - y)).toBeLessThan(9);
  }
  expect(braille(5.9, 9.4)).toEqual([5, 9]);
  expect(braille(7.2, 15.1)).toEqual([7, 15]);
});

test('las estrellas llenan el cielo según su tamaño y la nieve es más escasa en un móvil', () => {
  // The sky canvas is the screen at a third of its pixels: one star every 70 of them.
  expect(starCount(640, 360)).toBe(Math.round((640 * 360) / 70));
  const desk = flakeCount(1920, 1080);
  const phone = flakeCount(390, 844);
  expect(desk).toBeGreaterThan(60);
  expect(desk).toBeLessThan(120);
  // Fewer flakes for the same area on a phone, so it never gets in the way.
  expect(phone / (390 * 844)).toBeLessThan(desk / (1920 * 1080));
  expect(phone).toBeGreaterThan(0);
});

test('la escarcha y la nieve solo aparecen con la clase de invierno, y nunca con movimiento reducido', () => {
  const css = readFileSync(new URL('../src/styles/landing.css', import.meta.url), 'utf8');
  // Hidden by default, shown under html.winter.
  expect(css).toMatch(/\.wi-frost \{[^}]*display: none/);
  expect(css).toMatch(/\.winter \.wi-frost \{[^}]*display: block/);
  expect(css).toMatch(/\.winter \.top\.scrolled::after \{/);
  // The canvases never catch the pointer.
  expect(css).toMatch(/\.sky-canvas, \.wi-snow \{[^}]*pointer-events: none/);
});

test('una capa negra translúcida oscurece el cielo, con y sin JavaScript, y deja la nieve y el contenido por encima', () => {
  const css = readFileSync(new URL('../src/styles/landing.css', import.meta.url), 'utf8');
  const z = (sel: string) => Number(new RegExp(`(?:^|\\n)${sel.replace(/[.:]/g, (c) => `\\${c}`)} \\{[^}]*z-index: (-?\\d+)`).exec(css)?.[1]);
  const dim = z('body::before');
  // Over the live sky and over its CSS fallback; under the snow (and so under all the content).
  expect(z('.sky-canvas')).toBeLessThan(dim);
  expect(z('.sky')).toBeLessThan(dim);
  expect(dim).toBeLessThan(z('.wi-snow'));
  const alpha = Number(/(?:^|\n)body::before \{[^}]*background: rgb\(0 0 0 \/ (\.\d+)\)/.exec(css)?.[1]);
  expect(alpha).toBeGreaterThan(0.2);
  expect(alpha).toBeLessThan(0.6);
});
