import { AREA, createSim, DEFAULT_CONTENT, ELEMENT_IDS, IDLE, type Sim, spawnArea, step } from '@galaxy/sim';
import { describe, expect, test } from 'vitest';
import type { Paint } from '../src/arena/stage/arsenal-fx';
import type { Raster } from '../src/arena/stage/player-fx';
import { SUPERNOVA_LIFE, supernovaLook } from '../src/arena/stage/relic-fx';
import { createWeaponFx } from '../src/arena/stage/weapon-fx';
import { stagePalette } from '../src/arena/stage/palette';
import { colorFamily, tonesOf } from '../src/arena/stage/weapon-style';

// Beta 1.2: a supernova relic going off is a star exploding (relic-fx.ts, weapon-fx.ts; DESIGN_SYSTEM §8 quater). The
// player's light only (never the enemies' red; orange only as burn's, with its white heart), no shake ever (it goes off
// every few seconds), a teammate's lighter, and its particles within the budget.

interface Put {
  c: number;
  a: number;
}

function recorder(): Raster & { puts: Put[] } {
  const puts: Put[] = [];
  const put = (_x: number, _y: number, c: number, a: number) => void puts.push({ c, a });
  return { puts, add: { put }, over: { put } };
}

/** Every texel a supernova of reach `R` lays over its whole life, frame by frame. */
function lifeOf(R: number, halo: number, mine: boolean): Put[] {
  const under = recorder();
  const over = recorder();
  const p: Paint = { under, over, clock: 0, reduced: false, A: mine ? 1 : 0.7, mine };
  for (let age = 0; age < SUPERNOVA_LIFE; age += 1 / 60) supernovaLook(p, 0, 0, R, age, halo);
  return [...under.puts, ...over.puts];
}

/** The colours a supernova of reach `R` lays over its whole life, and whether its heart burns white (no texel list: CI). */
function colorsOf(R: number, halo: number): { colors: Set<number>; white: boolean } {
  const colors = new Set<number>();
  let white = false;
  const put = (_x: number, _y: number, c: number, a: number) => {
    colors.add(c);
    if (c === 0xffffff && a >= 0.9) white = true;
  };
  const p: Paint = { under: { add: { put }, over: { put } }, over: { add: { put }, over: { put } }, clock: 0, reduced: false, A: 1, mine: true };
  for (let age = 0; age < SUPERNOVA_LIFE; age += 1 / 60) supernovaLook(p, 0, 0, R, age, halo);
  return { colors, white };
}

describe('el aspecto de la supernova', () => {
  test('solo la luz del jugador: nunca rojo ni los colores enemigos, naranja solo con quemadura, y su centro blanco', () => {
    for (const mode of ['none', 'protan', 'deutan', 'tritan'] as const) {
      const pal = stagePalette(mode);
      for (const el of [null, ...ELEMENT_IDS]) {
        const halo = el ? tonesOf(el, mode).c : 0xffc94a;
        const { colors, white } = colorsOf(90, halo);
        expect(white, `${el} ${mode}`).toBe(true);
        for (const c of colors) {
          const at = `${el ?? 'sin elemento'} ${mode} #${c.toString(16)}`;
          expect(colorFamily(c), at).not.toBe('red');
          expect([pal.danger, pal.bad], at).not.toContain(c);
          if (colorFamily(c) === 'orange') expect(el, at).toBe('burn');
        }
      }
    }
  }, 30_000);

  test('a su alcance real, de 60 a 140, y la de un compañero con muchos menos texels', () => {
    for (const R of [60, 140]) {
      const mine = lifeOf(R, 0xffc94a, true);
      const mate = lifeOf(R, 0xffc94a, false);
      expect(mate.length, `${R}`).toBeLessThan(mine.length * 0.6);
      expect(mate.length).toBeGreaterThan(0);
    }
    // The big one lays more than the small one: it is drawn at its reach.
    expect(lifeOf(140, 0xffc94a, true).length).toBeGreaterThan(lifeOf(60, 0xffc94a, true).length * 1.8);
  });
});

/** A run with no weapons: one probe and a teammate, still. */
function still(): Sim {
  const sim = createSim({ seed: '20261209', content: DEFAULT_CONTENT, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }, { probe: 'lumen', relics: [] }] });
  step(sim, [IDLE, IDLE]);
  for (const p of sim.probes) {
    p.weapons = [];
    p.invulnT = 1e9;
  }
  return sim;
}

const counter = (): Raster => ({ add: { put: () => {} }, over: { put: () => {} } });

describe('la supernova en la arena', () => {
  test('nunca hace temblar la pantalla, es suya mientras dura y su luz sigue después', () => {
    const sim = still();
    let shakes = 0;
    const fx = createWeaponFx({ reduced: false, shake: () => void shakes++ });
    const p = sim.probes[0]!;
    const view = { x: p.x, y: p.y, w: 640, h: 360 };
    let texelsAfter = 0;
    for (let t = 0; t < 200; t++) {
      if (t % 50 === 0) spawnArea(sim, p, AREA.supernova, p.x, p.y, 140, { ttl: 24, follow: true, srcKind: 1, srcIdx: 0, element: 0 });
      step(sim, [IDLE, IDLE]);
      let n = 0;
      const tally = (): Raster => ({ add: { put: () => void n++ }, over: { put: () => void n++ } });
      fx.frame({ sim, alpha: 1, clock: t / 60, dt: 1 / 60, live: true, me: 0, under: tally(), over: tally(), view });
      const i = sim.areas.kind.findIndex((k, j) => k === AREA.supernova && !!sim.areas.alive[j]);
      if (i >= 0) expect(fx.ownsArea(i)).toBe(true);
      // 30 to 40 ticks after one went off its area is gone, and its halo still draws.
      if (t % 50 >= 30 && t % 50 < 40) texelsAfter += n;
    }
    expect(shakes).toBe(0);
    expect(texelsAfter).toBeGreaterThan(0);
  });

  test('las de un compañero no pasan de su parte del presupuesto', () => {
    const sim = still();
    const fx = createWeaponFx({ reduced: false });
    const mate = sim.probes[1]!;
    for (let k = 0; k < 40; k++) spawnArea(sim, mate, AREA.supernova, mate.x, mate.y, 140, { ttl: 24, follow: true, srcKind: 1, srcIdx: 0, element: 4 });
    step(sim, [IDLE, IDLE]);
    fx.frame({ sim, alpha: 1, clock: 0, dt: 1 / 60, live: true, me: 0, under: counter(), over: counter(), view: { x: mate.x, y: mate.y, w: 640, h: 360 } });
    expect(fx.particles).toBeGreaterThan(0);
    expect(fx.particles).toBeLessThanOrEqual(fx.budget * 0.6);
  });
});
