import { AREA } from '@galaxy/sim';
import { afterEach, expect, test } from 'vitest';
import { aliveArea, arena, count, destroyStage, isGold, isWhite, onScreen, ringOf, run, shown, supernova } from './armas-kit';

// Beta 1.2: a supernova relic going off is a star exploding (relic-fx.ts; DESIGN_SYSTEM §8 quater), in a real browser
// (WebGL via SwiftShader): its white-hot flash, its gold and white shock rings out to its real reach, and its halo in its
// element's light still fading after its area is gone; never the enemies' red, and never a shake. A small and a large one,
// and one among the arsenal with every probe's. Light for CI: small frames between the ones looked at (armas-kit.ts).
// With VITE_ARENA_SHOTS=1 it saves the sequence's screenshots.

afterEach(destroyStage);

/** The danger red (Static, #ff4d6d) on the screen. */
const isDanger = (r: number, g: number, b: number) => r > 200 && g < 120 && b > 70 && b < 150;
/** The slow element's ice blue (its halo). */
const isIce = (r: number, g: number, b: number) => b > 200 && g > 150 && r < 200;

for (const [size, R, element] of [
  ['pequena', 60, null],
  ['grande', 140, 'slow'],
] as const) {
  test(`la supernova ${size} (${R} u): destello, dos anillos hasta su alcance y un halo que se apaga despacio, sin temblor ni rojo`, async () => {
    // No fauna: its pink would read as the enemies' red in the checks below.
    const sim = arena([], []);
    const r = await run(sim, 1600, 900);
    r.play(20);
    const p = sim.probes[0]!;
    supernova(sim, 0, R, element);
    // The flash: the first frames at full size, and the world never moves (no shake).
    const world = r.stage.app.stage.getChildByLabel('world')!;
    r.look(1);
    const still = { x: world.position.x, y: world.position.y };
    r.look(1);
    r.look(1);
    expect(Math.abs(world.position.x - still.x) + Math.abs(world.position.y - still.y)).toBe(0);
    await r.shoot(`supernova-${size}-destello`);
    let at = onScreen(r.stage, p.x, p.y);
    expect(count(r.canvas, at.x, at.y, Math.round(at.zoom * R * 0.2), isWhite)).toBeGreaterThan(40);
    expect(shown(r.stage, 'playerFxOver')).toBeGreaterThan(0);
    // The rings, a quarter of a second in: white and gold near its reach, nothing past it but debris.
    r.play(10);
    r.look();
    await r.shoot(`supernova-${size}-anillos`);
    at = onScreen(r.stage, p.x, p.y);
    const near = count(r.canvas, at.x, at.y, Math.round(at.zoom * R * 0.55), isGold);
    const all = count(r.canvas, at.x, at.y, Math.round(at.zoom * (R + 4)), isGold);
    expect(all - near).toBeGreaterThan(30);
    expect(count(r.canvas, at.x, at.y, Math.round(at.zoom * (R + 4)), isDanger)).toBe(0);
    // The halo, after its area is gone: still there, fading.
    r.play(31);
    expect(aliveArea(sim, AREA.supernova)).toBe(-1);
    r.look();
    await r.shoot(`supernova-${size}-halo`);
    at = onScreen(r.stage, p.x, p.y);
    expect(count(r.canvas, at.x, at.y, Math.round(at.zoom * (R + 4)), element ? isIce : isGold)).toBeGreaterThan(20);
    expect(count(r.canvas, at.x, at.y, Math.round(at.zoom * (R + 4)), isDanger)).toBe(0);
    expect(r.peak).toBeLessThanOrEqual(r.stage.playerFx().budget);
    // And it is over: nothing of it a second later.
    r.play(60);
    expect(r.stage.playerFx().particles).toBe(0);
  });
}

test('supernovas entre el arsenal de cuatro sondas: dentro del presupuesto', async () => {
  const sets = [
    ['pulse-storm', 'stellar-collapse', 'neutron-lance'],
    ['sentinel-swarm', 'crystal-crown', 'minefield'],
    ['orbital-lance', 'defense-battery'],
    ['event-horizon', 'plasma-wake'],
  ];
  const sim = arena([], [...ringOf(10, 40, 120), ...ringOf(8, 30, -130), ...ringOf(8, 70, 0)], sets.length);
  sim.probes.forEach((p, k) => {
    p.weapons = sets[k]!.map((id) => ({ id, level: 1, t: 0 }));
  });
  const r = await run(sim, 1600, 900);
  r.play(140, true);
  supernova(sim, 0, 120, 'shock');
  supernova(sim, 1, 90, null);
  supernova(sim, 2, 70, 'burn');
  r.play(6, true);
  r.look(2, true);
  await r.shoot('supernova-escena', true);
  expect(shown(r.stage, 'playerFxOver')).toBeGreaterThan(2);
  expect(r.peak).toBeLessThanOrEqual(r.stage.playerFx().budget);
});
