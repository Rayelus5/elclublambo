import { expect, test } from 'vitest';
import { API_ERROR_CODES, parseConfig, TUTORIAL_CHAPTERS, TUTORIAL_TIPS, tutorialUpdateSchema } from '../src/index';

// The guided tutorial's API (GDD §12.2; tutorial plan, deliveries D–G): the chapters, the actions the client may send
// (the exact step, the tips seen on a first visit, the station's replay for veterans and their offer) and the live
// config of the material PERKINS tops a player up to.

const ok = (body: unknown) => tutorialUpdateSchema.safeParse(body).success;

test('los capítulos siguen el orden en que los ve un jugador nuevo', () => {
  expect(TUTORIAL_CHAPTERS).toEqual(['hub', 'scanner', 'hangar', 'run', 'results', 'station', 'done']);
});

test('los consejos de PERKINS son uno por pantalla fuera del tutorial', () => {
  expect(TUTORIAL_TIPS).toEqual(['taller', 'colisionador', 'laboratorio', 'comunicaciones', 'planetario', 'temporada']);
});

test('las acciones de siempre se siguen aceptando', () => {
  expect(ok({ action: 'advance', chapter: 'station' })).toBe(true);
  expect(ok({ action: 'skip' })).toBe(true);
  expect(ok({ action: 'restart' })).toBe(true);
  expect(ok({ action: 'advance', chapter: 'nope' })).toBe(false);
});

test('el paso exacto lleva su capítulo y un identificador corto', () => {
  expect(ok({ action: 'step', chapter: 'station', step: 'station-refinery-load' })).toBe(true);
  expect(ok({ action: 'step', chapter: 'hub', step: 'a' })).toBe(true);
  expect(ok({ action: 'step', chapter: 'station', step: 'x'.repeat(40) })).toBe(true);
  expect(ok({ action: 'step', chapter: 'station', step: 'x'.repeat(41) })).toBe(false);
  expect(ok({ action: 'step', chapter: 'station', step: '' })).toBe(false);
  expect(ok({ action: 'step', chapter: 'station', step: 'Station' })).toBe(false);
  expect(ok({ action: 'step', chapter: 'station', step: 'con espacio' })).toBe(false);
  expect(ok({ action: 'step', chapter: 'nope', step: 'hub-start' })).toBe(false);
  expect(ok({ action: 'step', step: 'hub-start' })).toBe(false);
  expect(ok({ action: 'step', chapter: 'hub', step: 'hub-start', extra: 1 })).toBe(false);
});

test('un consejo visto es uno de la lista, y se pueden volver a ver todos', () => {
  for (const id of TUTORIAL_TIPS) expect(ok({ action: 'tip', id })).toBe(true);
  expect(ok({ action: 'tip', id: 'mercado' })).toBe(false);
  expect(ok({ action: 'tip' })).toBe(false);
  expect(ok({ action: 'tipsReset' })).toBe(true);
  expect(ok({ action: 'tipsReset', id: 'taller' })).toBe(false);
});

test('solo se repite el capítulo de la estación, y la oferta solo se aplaza', () => {
  expect(ok({ action: 'replay', chapter: 'station' })).toBe(true);
  expect(ok({ action: 'replay', chapter: 'hub' })).toBe(false);
  expect(ok({ action: 'replay' })).toBe(false);
  expect(ok({ action: 'offer', answer: 'later' })).toBe(true);
  expect(ok({ action: 'offer', answer: 'yes' })).toBe(false);
  expect(ok({ action: 'offer' })).toBe(false);
});

test('la clave viva tutorial da 40 de material por defecto, entero de 0 a 1000', () => {
  expect(parseConfig('tutorial', {})).toEqual({ materialGift: 40 });
  expect(parseConfig('tutorial', { materialGift: 0 })).toEqual({ materialGift: 0 });
  expect(parseConfig('tutorial', { materialGift: 1000 })).toEqual({ materialGift: 1000 });
  expect(() => parseConfig('tutorial', { materialGift: 1001 })).toThrow();
  expect(() => parseConfig('tutorial', { materialGift: -1 })).toThrow();
  expect(() => parseConfig('tutorial', { materialGift: 2.5 })).toThrow();
  expect(() => parseConfig('tutorial', { materialGfit: 10 })).toThrow();
});

test('acelerar la refinería tiene sus códigos de error', () => {
  for (const code of ['tutorial_rush_unavailable', 'refinery_empty']) expect(API_ERROR_CODES, code).toContain(code);
});
