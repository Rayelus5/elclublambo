import { expect, test } from 'vitest';
import type { SpriteDef } from '../src/arena/sprites';
import { DEATH_VARIANTS, type DeathVariant, deathFrame, deathMatrix, deathTimes, probePixels, spillCount } from '../src/arena/stage/probe-death';

// The probe's death (the owner's storyboard, 2026-12-12): the killing hit, the lean and the slow motion, the probe
// turning white while the world goes black, a white flash, the burst with its loot, the colours back and a pixel mosaic
// into the results, in 5 s at most. In a group my fall is a short version and the probe stays down; the burst comes when
// the whole group falls. These are its numbers.

const ENDING: DeathVariant[] = ['solo', 'wipe'];
const sample = (v: DeathVariant, reduced: boolean, every = 0.02) => {
  const out = [];
  for (let t = 0; t <= deathTimes(v, reduced).end + 1e-9; t += every) out.push({ t, f: deathFrame(t, v, reduced) });
  return out;
};

test('cada variante dura 5 s o menos, la de solitario unos 4,8, y con movimiento reducido todas son más cortas', () => {
  for (const v of DEATH_VARIANTS) {
    const full = deathTimes(v, false).end;
    const short = deathTimes(v, true).end;
    expect(full).toBeLessThanOrEqual(5);
    expect(short).toBeLessThan(full);
  }
  expect(deathTimes('solo', false).end).toBeCloseTo(4.8, 1);
  expect(deathTimes('solo', true).end).toBeLessThanOrEqual(2.4);
});

test('en solitario las fases van en orden: golpe, carga, implosión, destello, estallido, mosaico y fin', () => {
  const s = deathTimes('solo', false);
  expect(0).toBeLessThan(s.impact);
  expect(s.impact).toBeLessThan(s.charge);
  expect(s.charge).toBeLessThan(s.flash);
  expect(s.flash).toBeLessThan(s.back);
  expect(s.back).toBeLessThanOrEqual(s.mosaic);
  expect(s.mosaic).toBeLessThan(s.end);
});

test('el golpe deja la sonda blanca y el tiempo lento; al final de la carga todo es negro salvo ella', () => {
  const hit = deathFrame(0.05, 'solo', false);
  expect(hit.white).toBeGreaterThan(0.6);
  expect(hit.timeScale).toBeLessThan(0.5);
  const s = deathTimes('solo', false);
  const top = deathFrame(s.charge - 0.01, 'solo', false);
  expect(top.white).toBeCloseTo(1, 2);
  expect(top.grey).toBeCloseTo(1, 1);
  expect(top.light).toBeLessThan(0.2);
  expect(top.vignette).toBeGreaterThan(0.8);
  expect(top.zoom).toBeGreaterThan(1.4);
  expect(Math.abs(top.tilt)).toBeGreaterThan(0);
  expect(top.timeScale).toBe(1);
});

test('el destello llega una vez, en blanco casi total, y la sonda estalla en ese momento', () => {
  const s = deathTimes('solo', false);
  expect(deathFrame(s.flash - 0.01, 'solo', false).flash).toBe(0);
  expect(deathFrame(s.flash, 'solo', false).flash).toBeGreaterThan(0.85);
  expect(deathFrame(s.flash - 0.01, 'solo', false).shown).toBe(true);
  expect(deathFrame(s.flash + 0.01, 'solo', false).shown).toBe(false);
  // One flash only: after it fades it never comes back.
  const flashes = sample('solo', false).filter(({ t, f }) => t > s.flash + 0.5 && f.flash > 0);
  expect(flashes).toEqual([]);
});

test('tras el estallido vuelven el color, el zoom y la inclinación antes del mosaico, que acaba en negro', () => {
  for (const v of ENDING) {
    const s = deathTimes(v, false);
    const back = deathFrame(s.back, v, false);
    expect(back.grey).toBeCloseTo(0, 2);
    expect(back.light).toBeCloseTo(1, 2);
    expect(back.zoom).toBeCloseTo(1, 2);
    expect(back.tilt).toBeCloseTo(0, 3);
    expect(back.vignette).toBeCloseTo(0, 2);
    const end = deathFrame(s.end, v, false);
    expect(end.mosaic).toBeCloseTo(1, 2);
    expect(end.fade).toBeCloseTo(1, 2);
    expect(end.done).toBe(true);
  }
});

test('solo se puede saltar desde el destello', () => {
  for (const v of ENDING) {
    const s = deathTimes(v, false);
    expect(deathFrame(s.flash - 0.01, v, false).skippable).toBe(false);
    expect(deathFrame(s.flash, v, false).skippable).toBe(true);
    // A skip goes straight to the mosaic.
    expect(s.skipTo).toBe(s.mosaic);
  }
});

test('al caer en grupo es corta: blanco, destello pequeño y chispas, sin estallar ni mosaico, y la sonda sigue ahí', () => {
  const s = deathTimes('fall', false);
  expect(s.end).toBeLessThanOrEqual(2.2);
  for (const { f } of sample('fall', false)) {
    expect(f.shown).toBe(true);
    expect(f.mosaic).toBe(0);
    expect(f.fade).toBe(0);
    expect(f.flash).toBeLessThanOrEqual(0.5);
    expect(f.skippable).toBe(false);
  }
  expect(deathTimes('fall', false).burst).toBe(false);
  const end = deathFrame(s.end, 'fall', false);
  expect(end.grey).toBeCloseTo(0, 2);
  expect(end.zoom).toBeCloseTo(1, 2);
  expect(end.white).toBeCloseTo(0, 2);
  expect(end.done).toBe(true);
});

test('quien ya miraba a otro solo ve el mosaico, y quien se desangra se deshace sin destello ni mosaico', () => {
  for (const { f } of sample('watch', false)) {
    expect(f.white).toBe(0);
    expect(f.flash).toBe(0);
    expect(f.zoom).toBe(1);
  }
  expect(deathFrame(deathTimes('watch', false).end, 'watch', false).fade).toBeCloseTo(1, 2);
  const out = deathTimes('out', false);
  expect(out.end).toBeLessThanOrEqual(1);
  for (const { f } of sample('out', false)) {
    expect(f.mosaic).toBe(0);
    expect(f.flash).toBe(0);
    expect(f.zoom).toBe(1);
  }
  expect(deathFrame(out.end, 'out', false).shown).toBe(false);
});

test('con movimiento reducido no hay inclinación, zoom, temblor ni cámara lenta, el destello es suave y hay fundido en vez de mosaico', () => {
  for (const v of DEATH_VARIANTS) {
    for (const { f } of sample(v, true)) {
      expect(f.tilt).toBe(0);
      expect(f.zoom).toBe(1);
      expect(f.jitter).toBe(0);
      expect(f.timeScale).toBe(1);
      expect(f.flash).toBeLessThanOrEqual(0.35);
      expect(f.mosaic).toBe(0);
    }
  }
  expect(deathFrame(deathTimes('solo', true).end, 'solo', true).fade).toBeCloseTo(1, 2);
});

test('el botín que se derrama sigue a lo que llevabas, con un tope, y nada si no llevabas nada', () => {
  expect(spillCount(0, 24)).toBe(0);
  expect(spillCount(1, 24)).toBeGreaterThan(0);
  expect(spillCount(10_000_000, 24)).toBe(24);
  expect(spillCount(400, 24)).toBeGreaterThanOrEqual(spillCount(40, 24));
  expect(spillCount(400, 16)).toBeLessThanOrEqual(16);
});

test('el mundo pierde el color y la luz con la matriz: sin tocar, en grises y más oscuro', () => {
  expect(deathMatrix(0, 1)).toEqual([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]);
  const grey = deathMatrix(1, 1);
  // Every colour row is the same luma: no hue left.
  expect(grey.slice(0, 3)).toEqual(grey.slice(5, 8));
  expect(grey.slice(0, 3)).toEqual(grey.slice(10, 13));
  expect(grey[0]! + grey[1]! + grey[2]!).toBeCloseTo(1, 5);
  // Darker keeps the alpha row.
  const dark = deathMatrix(0, 0.5);
  expect(dark[0]).toBeCloseTo(0.5, 5);
  expect(dark.slice(15)).toEqual([0, 0, 0, 1, 0]);
});

test('los píxeles de la sonda para los restos: sin contorno ni transparencia, y en espejo si la sonda mira al otro lado', () => {
  const def = { w: 3, h: 1, anchor: [0.5, 0.5], palette: { a: '#ff0000', k: '#0b0c24' }, frames: [['a.k']] } as unknown as SpriteDef;
  expect(probePixels(def)).toEqual([[-1, 0, 0xff0000]]);
  expect(probePixels(def, -1)).toEqual([[1, 0, 0xff0000]]);
  expect(probePixels(undefined)).toEqual([]);
});
