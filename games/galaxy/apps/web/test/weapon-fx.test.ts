import { AREA, createSim, DEFAULT_CONTENT, IDLE, type Sim, spawnEnemy, step } from '@galaxy/sim';
import { expect, test } from 'vitest';
import type { Raster } from '../src/arena/stage/player-fx';
import { createWeaponFx } from '../src/arena/stage/weapon-fx';

// Beta 1.2, V1: the player's weapons on screen (weapon-fx.ts). It draws the looks the sim's areas and shots stand for,
// and what lies off screen is not drawn at all (only owned, so the arena does not draw its older look either).

function counter(): Raster & { n: () => number } {
  let n = 0;
  return { add: { put: () => void n++ }, over: { put: () => void n++ }, n: () => n };
}

/** A run whose only weapon is a gravity well, played until its first well is open. */
function withWell(): { sim: Sim; well: number } {
  const sim = createSim({ seed: '20261209', content: DEFAULT_CONTENT, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] });
  step(sim, [IDLE]);
  const p = sim.probes[0]!;
  p.weapons = [{ id: 'field', level: 1, t: 0 }];
  p.invulnT = 1e9;
  const mite = DEFAULT_CONTENT.enemies.find((e) => e.id === 'mite')!;
  const e = spawnEnemy(sim, mite, p.x + 60, p.y);
  if (e >= 0) sim.enemies.hp[e] = 1e9;
  for (let t = 0; t < 600; t++) {
    step(sim, [IDLE]);
    for (let i = 0; i < sim.areas.top; i++) if (sim.areas.alive[i] && sim.areas.kind[i] === AREA.field) return { sim, well: i };
  }
  throw new Error('no well');
}

test('un pozo fuera de la pantalla no se dibuja, pero sigue siendo suyo', () => {
  const { sim, well } = withWell();
  const x = sim.areas.x[well]!;
  const y = sim.areas.y[well]!;
  const draw = (view: { x: number; y: number; w: number; h: number }) => {
    const fx = createWeaponFx({ reduced: true });
    const under = counter();
    const over = counter();
    fx.frame({ sim, alpha: 1, clock: 1, dt: 1 / 60, live: false, me: 0, under, over, view });
    return { texels: under.n() + over.n(), owned: fx.ownsArea(well) };
  };
  const near = draw({ x, y, w: 320, h: 180 });
  const far = draw({ x: x + 2000, y, w: 320, h: 180 });
  expect(near.texels).toBeGreaterThan(500);
  expect(near.owned).toBe(true);
  expect(far.texels).toBe(0);
  expect(far.owned).toBe(true);
});
