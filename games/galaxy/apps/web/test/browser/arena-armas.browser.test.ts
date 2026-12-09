import { AREA, SHOT } from '@galaxy/sim';
import { afterEach, expect, test } from 'vitest';
import { aliveArea, aliveShot, arena, count, destroyStage, isCyan, isGold, isOrange, isWhite, ON_CI, onScreen, ringOf, run, shown, stress } from './armas-kit';

// Beta 1.2, V1: the player's weapons look rich and unmistakable (DESIGN_SYSTEM §8 quater, «Lenguaje visual de los
// ataques»; weapon-fx.ts). The gravity well, the ion trail, the cluster mortar and the homing missiles, base and evolved,
// drawn by the kit in a real browser (WebGL via SwiftShader); and four probes with every evolution at once, within the
// particle budget and the frame. With VITE_ARENA_SHOTS=1 it saves screenshots for review.

afterEach(destroyStage);

for (const evo of [false, true]) {
  const tag = evo ? 'evo' : 'base';

  test(`el pozo gravitatorio${evo ? ' (Horizonte de sucesos)' : ''}: núcleo oscuro, anillo de fotones y disco de acreción, sin el disco violeta de antes`, async () => {
    const sim = arena([{ id: evo ? 'event-horizon' : 'field', level: evo ? 1 : 5 }], [...ringOf(8, 26, 70), ...ringOf(10, 50, 90)], 1, true);
    const r = await run(sim, 1600, 900);
    expect(r.playUntil(() => aliveArea(sim, AREA.field) >= 0, 200)).toBe(true);
    r.play(50);
    r.look();
    await r.shoot(`pozo-${tag}`);
    const i = aliveArea(sim, AREA.field);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(shown(r.stage, 'playerFxUnder')).toBeGreaterThan(0);
    expect(shown(r.stage, 'playerFxOver')).toBeGreaterThan(0);
    // Its old violet disc is gone from the areas' layer.
    expect(r.stage.app.stage.getChildByLabel('world')!.getChildByLabel('areas')!.getLocalBounds().width).toBe(0);
    const at = onScreen(r.stage, sim.areas.x[i]!, sim.areas.y[i]!);
    // A bright photon ring hugs its dark heart.
    expect(count(r.canvas, at.x, at.y, Math.round(at.zoom * 12), isWhite)).toBeGreaterThan(4);
    expect(r.peak).toBeLessThanOrEqual(r.stage.playerFx().budget);
  });

  test(`la estela ${evo ? 'de plasma' : 'iónica'}: una cinta de luz con chispas que se apaga por la cola`, async () => {
    const sim = arena([{ id: evo ? 'plasma-wake' : 'trail', level: evo ? 1 : 5 }], ringOf(5, 120, 0));
    const r = await run(sim, 1600, 900);
    // Long enough for its tail to fade (its puddles last up to four seconds).
    r.play(300, true);
    r.look(2, true);
    await r.shoot(`estela-${tag}`, true);
    expect(aliveArea(sim, AREA.trail)).toBeGreaterThanOrEqual(0);
    expect(shown(r.stage, 'playerFxUnder')).toBeGreaterThan(0);
    const p = sim.probes[0]!;
    const at = onScreen(r.stage, p.x, p.y);
    // Ice and cyan for the ion trail; gold for the plasma.
    expect(count(r.canvas, at.x, at.y, Math.round(at.zoom * 40), evo ? isGold : isCyan)).toBeGreaterThan(20);
    expect(r.peak).toBeLessThanOrEqual(r.stage.playerFx().budget);
  });

  test(`el mortero ${evo ? 'de asedio' : 'de racimo'}: bólido con estela, retícula cian que gira y bombitas de luz, sin el anillo naranja`, async () => {
    const sim = arena([{ id: evo ? 'siege-mortar' : 'mortar', level: evo ? 1 : 5 }], ringOf(6, 18, 130));
    const r = await run(sim, 1600, 900);
    const mid = () => {
      const i = aliveShot(sim, SHOT.shell);
      return i >= 0 && sim.shots.ttl[i]! <= sim.shots.life[i]! * 0.5;
    };
    expect(r.playUntil(mid, 300)).toBe(true);
    r.look();
    await r.shoot(`mortero-vuelo-${tag}`);
    const i = aliveShot(sim, SHOT.shell);
    const land = onScreen(r.stage, sim.shots.tx[i]!, sim.shots.ty[i]!);
    // The player's reticle over where it lands: cyan, never the enemies' closing orange ring.
    expect(count(r.canvas, land.x, land.y, Math.round(land.zoom * 40), isCyan)).toBeGreaterThan(8);
    expect(count(r.canvas, land.x, land.y, Math.round(land.zoom * 40), isOrange)).toBe(0);
    expect(r.playUntil(() => aliveArea(sim, AREA.bomblet) >= 0, 120)).toBe(true);
    r.play(8);
    await r.shoot(`mortero-impacto-${tag}`);
    expect(shown(r.stage, 'playerFxOver')).toBeGreaterThan(0);
    expect(r.peak).toBeLessThanOrEqual(r.stage.playerFx().budget);
  });

  test(`los misiles${evo ? ' (Enjambre)' : ''}: punta cian, estela de llama dorada a humo gris y tu explosión al llegar`, async () => {
    const sim = arena([{ id: evo ? 'missile-swarm' : 'homing', level: evo ? 1 : 5 }], ringOf(5, 20, 170));
    const r = await run(sim, 1600, 900);
    expect(r.playUntil(() => aliveShot(sim, SHOT.missile) >= 0, 200)).toBe(true);
    r.play(14);
    r.look();
    await r.shoot(`misiles-vuelo-${tag}`);
    expect(shown(r.stage, 'playerFxOver')).toBeGreaterThan(0);
    const m = aliveShot(sim, SHOT.missile);
    if (m >= 0) {
      const at = onScreen(r.stage, sim.shots.x[m]!, sim.shots.y[m]!);
      expect(count(r.canvas, at.x, at.y, Math.round(at.zoom * 16), isGold)).toBeGreaterThan(2);
    }
    expect(r.playUntil(() => aliveArea(sim, AREA.blast) >= 0, 200)).toBe(true);
    r.play(4);
    await r.shoot(`misiles-impacto-${tag}`);
    expect(r.peak).toBeLessThanOrEqual(r.stage.playerFx().budget);
  });
}

// The four together, base and evolved, at every screen size the owner checks.
for (const evo of [false, true]) {
  for (const [w, h] of [
    [1280, 720],
    [1600, 900],
    [1920, 1080],
    [2560, 1440],
  ] as const) {
    test(`el arsenal ${evo ? 'evolucionado' : 'base'} a la vez a ${w}×${h}`, async () => {
      const weapons = evo
        ? [
            { id: 'event-horizon', level: 1 },
            { id: 'plasma-wake', level: 1 },
            { id: 'siege-mortar', level: 1 },
            { id: 'missile-swarm', level: 1 },
          ]
        : [
            { id: 'field', level: 5 },
            { id: 'trail', level: 5 },
            { id: 'mortar', level: 5 },
            { id: 'homing', level: 5 },
          ];
      const sim = arena(weapons, [...ringOf(8, 30, 120), ...ringOf(6, 24, -130)]);
      const r = await run(sim, w, h);
      r.play(170, true);
      // At its own size: what this width shows.
      r.look(2, true);
      await r.shoot(`arsenal-${evo ? 'evo' : 'base'}`, true);
      expect(shown(r.stage, 'playerFxUnder') + shown(r.stage, 'playerFxOver')).toBeGreaterThan(2);
      expect(r.peak).toBeLessThanOrEqual(r.stage.playerFx().budget);
    });
  }
}

test('cuatro sondas con todas las evoluciones y mucha fauna: dentro del presupuesto de partículas y del fotograma', async () => {
  const weapons = [
    { id: 'event-horizon', level: 1 },
    { id: 'plasma-wake', level: 1 },
    { id: 'siege-mortar', level: 1 },
    { id: 'missile-swarm', level: 1 },
  ];
  const { median, peak, budget } = await stress([weapons, weapons, weapons, weapons], 'estres');
  expect(peak).toBeGreaterThan(50);
  expect(peak).toBeLessThanOrEqual(budget);
  // The worst case (four probes, all four evolutions each, all on screen): the player's effects stay within a 60 fps
  // frame even on a busy machine (about 7 ms here at idle priority). Only here: on CI's shared runners a wall-clock time
  // swings with the neighbours (17 ms one run, a failed shard the next), so there it is logged, not asserted.
  if (!ON_CI) expect(median).toBeLessThan(20);
});
