import { landingSeasonBlocks, landingSeasonView } from '@galaxy/shared';
import { expect, test } from 'vitest';
import { countdownParts, step, stripFrames } from '../src/client/season-clock';

// Portada v2, PR 2: what client/season.ts works out by itself (the countdown it ticks, the frames of each skin's strip,
// the carousel's next skin). The DOM side is checked in a real browser by scripts/check.mjs.

test('la cuenta atrás que avanza el navegador es la que pinta el servidor', () => {
  const view = landingSeasonView({
    now: new Date('2026-12-01T00:00:00Z'),
    seasons: [{ id: 'season-3', name: 'El Gran Frío', state: 'scheduled', startsAt: '2026-12-31T23:00:00.000Z', endsAt: '2027-02-28T23:00:00.000Z', rules: { anomaly: null }, route: { currency: { name: 'Esquirlas' }, steps: [], shop: [] } }],
    anomalies: [],
    skins: [],
    events: [],
  })!;
  for (const iso of ['2026-12-12T12:00:00Z', '2026-12-31T22:59:59Z', '2026-12-20T08:07:06Z']) {
    const now = new Date(iso);
    const p = countdownParts(Date.parse(view.startsAt) - now.getTime());
    const hero = landingSeasonBlocks(view, now).hero;
    for (const k of ['d', 'h', 'm', 's'] as const) expect(hero, `${iso} ${k}`).toContain(`data-cd="${k}">${p[k]}<`);
  }
  expect(countdownParts(0)).toEqual({ d: '00', h: '00', m: '00', s: '00' });
  expect(countdownParts(-5000)).toEqual({ d: '00', h: '00', m: '00', s: '00' });
  expect(countdownParts(120 * 86_400_000).d).toBe('120');
});

test('cada tira dice sus fotogramas por su tamaño: 24 px de alto, de 4, 6 u 8 de ancho', () => {
  expect(stripFrames(96, 24)).toBe(4);
  expect(stripFrames(144, 24)).toBe(6);
  expect(stripFrames(192, 24)).toBe(8);
  expect(stripFrames(24, 24)).toBe(1);
  // An image that has not loaded yet is one frame.
  expect(stripFrames(0, 0)).toBe(1);
});

test('el carrusel da la vuelta por los dos lados', () => {
  expect(step(0, 8, 1)).toBe(1);
  expect(step(7, 8, 1)).toBe(0);
  expect(step(0, 8, -1)).toBe(7);
  expect(step(3, 8, -1)).toBe(2);
});
