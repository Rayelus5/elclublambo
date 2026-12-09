import { AREA, SHOT, type Sim } from '@galaxy/sim';
import { afterEach, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { aliveArea, aliveShot, arena, count, destroyStage, isCyan, isGold, isWhite, onScreen, ringOf, run, shown, SHOTS, stress } from './armas-kit';

// Beta 1.2, V2: the rest of the arsenal looks rich and unmistakable (DESIGN_SYSTEM §8 quater, «Lenguaje visual de los
// ataques»; arsenal-fx.ts, weapon-fx.ts), base and evolved, in a real browser (WebGL via SwiftShader): every hit's spark
// and a crit's gold star; the enemies' blast and a Núcleo's gravity pulse, flat in the danger colour, with no flash and
// no shake; the arsenal at every width the owner checks; and four probes with a mixed loadout within the particle
// budget and the frame. With VITE_ARENA_SHOTS=1 it saves screenshots for review.

afterEach(destroyStage);

type Fauna = readonly (readonly [number, number])[];

interface Case {
  /** The name of its screenshots. */
  name: string;
  base: string;
  evo: string;
  fauna: Fauna;
  /** When its look is on screen, and how many ticks more before the screenshot. */
  ready: (sim: Sim) => boolean;
  more: number;
  /** Its impact, if it has one apart (a blast, a frost, a well). */
  impact?: { ready: (sim: Sim, evo: boolean) => boolean; more: number; max?: number };
}

const shot = (kind: number) => (sim: Sim) => aliveShot(sim, kind) >= 0;
const area = (kind: number) => (sim: Sim) => aliveArea(sim, kind) >= 0;

const CASES: Case[] = [
  { name: 'pulso', base: 'pulse', evo: 'pulse-storm', fauna: ringOf(6, 20, 110), ready: shot(SHOT.bolt), more: 5 },
  { name: 'onda', base: 'nova', evo: 'stellar-collapse', fauna: ringOf(10, 45, 0), ready: area(AREA.nova), more: 6, impact: { ready: () => true, more: 18 } },
  { name: 'lanza', base: 'lance', evo: 'neutron-lance', fauna: ringOf(6, 16, 120), ready: shot(SHOT.lance), more: 4 },
  { name: 'satelites', base: 'orbit', evo: 'asteroid-belt', fauna: ringOf(8, 70, 0), ready: shot(SHOT.orb), more: 40 },
  { name: 'dron', base: 'drone', evo: 'sentinel-swarm', fauna: ringOf(8, 26, 120), ready: shot(SHOT.droneBolt), more: 3 },
  { name: 'esquirlas', base: 'shards', evo: 'crystal-crown', fauna: ringOf(8, 30, 90), ready: shot(SHOT.shard), more: 8 },
  { name: 'minas', base: 'mine', evo: 'minefield', fauna: ringOf(6, 70, 0), ready: shot(SHOT.mine), more: 40, impact: { ready: area(AREA.blast), more: 6, max: 600 } },
  { name: 'disco', base: 'boomerang', evo: 'reaper-disc', fauna: ringOf(6, 20, 100), ready: shot(SHOT.disc), more: 12 },
  { name: 'bombardeo', base: 'strike', evo: 'orbital-lance', fauna: ringOf(6, 30, 120), ready: area(AREA.strike), more: 14, impact: { ready: area(AREA.blast), more: 2 } },
  { name: 'torreta', base: 'turret', evo: 'defense-battery', fauna: ringOf(8, 30, 120), ready: shot(SHOT.turret), more: 60 },
  { name: 'arpon', base: 'harpoon', evo: 'tow-harpoon', fauna: ringOf(5, 20, 140), ready: shot(SHOT.harpoon), more: 5 },
  { name: 'honda', base: 'sling', evo: 'singularity-catapult', fauna: ringOf(10, 30, 80), ready: shot(SHOT.sling), more: 6, impact: { ready: (sim, evo) => (evo ? aliveArea(sim, AREA.field) >= 0 : aliveArea(sim, AREA.blast) >= 0), more: 10 } },
  { name: 'senuelo', base: 'decoy', evo: 'mirage-legion', fauna: ringOf(8, 50, 60), ready: shot(SHOT.decoy), more: 40, impact: { ready: area(AREA.blast), more: 3, max: 500 } },
];

for (const c of CASES) {
  for (const evo of [false, true]) {
    const tag = evo ? 'evo' : 'base';
    test(`${c.name} (${evo ? c.evo : c.base}): su aspecto del jugador, dentro del presupuesto`, async () => {
      const sim = arena([{ id: evo ? c.evo : c.base, level: evo ? 1 : 5 }], c.fauna);
      const r = await run(sim, 1600, 900);
      expect(r.playUntil(() => c.ready(sim), 400)).toBe(true);
      r.play(c.more);
      await r.shoot(`${c.name}-${tag}`);
      expect(shown(r.stage, 'playerFxUnder') + shown(r.stage, 'playerFxOver')).toBeGreaterThan(0);
      if (c.impact) {
        expect(r.playUntil(() => c.impact!.ready(sim, evo), c.impact.max ?? 300)).toBe(true);
        r.play(c.impact.more);
        await r.shoot(`${c.name}-impacto-${tag}`);
        expect(shown(r.stage, 'playerFxUnder') + shown(r.stage, 'playerFxOver')).toBeGreaterThan(0);
      }
      expect(r.peak).toBeLessThanOrEqual(r.stage.playerFx().budget);
    });
  }
}

test('la onda de choque: un frente blanco que se abre alrededor de tu sonda', async () => {
  const sim = arena([{ id: 'nova', level: 5 }], ringOf(10, 45, 0));
  const r = await run(sim, 1600, 900);
  expect(r.playUntil(() => area(AREA.nova)(sim), 400)).toBe(true);
  r.play(8);
  r.stage.resize(1600, 900);
  r.play(2);
  const p = sim.probes[0]!;
  const at = onScreen(r.stage, p.x, p.y);
  const R = sim.areas.radius[aliveArea(sim, AREA.nova)] ?? 60;
  // The white front, out on its ring (away from the probe's own white).
  const near = count(r.canvas, at.x, at.y, Math.round(at.zoom * 16), isWhite);
  const all = count(r.canvas, at.x, at.y, Math.round(at.zoom * (R + 6)), isWhite);
  expect(all - near).toBeGreaterThan(40);
});

test('el bombardeo orbital: la mira es cian y blanca, nunca roja, y al caer baja un rayo de luz', async () => {
  const sim = arena([{ id: 'strike', level: 5 }], ringOf(6, 30, 120));
  const r = await run(sim, 1600, 900);
  expect(r.playUntil(() => area(AREA.strike)(sim), 400)).toBe(true);
  r.play(12);
  r.stage.resize(1600, 900);
  r.play(2);
  const i = aliveArea(sim, AREA.strike);
  const at = onScreen(r.stage, sim.areas.x[i]!, sim.areas.y[i]!);
  expect(count(r.canvas, at.x, at.y, Math.round(at.zoom * 40), isWhite)).toBeGreaterThan(8);
  expect(r.playUntil(() => area(AREA.blast)(sim), 200)).toBe(true);
  r.play(2);
  const b = aliveArea(sim, AREA.blast);
  const land = onScreen(r.stage, sim.areas.x[b]!, sim.areas.y[b]!);
  // The ray: light above the mark, where nothing else is.
  expect(count(r.canvas, land.x, land.y - Math.round(at.zoom * 60), Math.round(at.zoom * 8), (r0, g, b0) => isWhite(r0, g, b0) || isCyan(r0, g, b0))).toBeGreaterThan(10);
});

test('cada golpe enciende una chispa, y un crítico su estrella dorada', async () => {
  const sim = arena([], []);
  const r = await run(sim, 1600, 900);
  r.play(10);
  const p = sim.probes[0]!;
  const x = p.x + 60;
  const y = p.y;
  r.stage.resize(1600, 900);
  r.stage.feed(
    [
      { t: 'hit', x, y, amount: 12, crit: false, element: null },
      { t: 'hit', x: x + 30, y, amount: 40, crit: true, element: 'shock' },
    ],
    sim.tick,
  );
  r.play(3);
  if (SHOTS) await page.screenshot({ path: '__shots__/armas-golpes-1600.png', element: r.canvas });
  const fx = r.stage.playerFx();
  expect(fx.sheets).toBe(2);
  expect(fx.stars).toBe(1);
  const at = onScreen(r.stage, x + 30, y - 9);
  expect(count(r.canvas, at.x, at.y, Math.round(at.zoom * 6), isGold)).toBeGreaterThan(3);
  // They pass: nothing left half a second later.
  r.play(40);
  expect(r.stage.playerFx().sheets).toBe(0);
  expect(r.stage.playerFx().stars).toBe(0);
});

/** The danger red (Static, #ff4d6d) on the screen. */
const isDanger = (r: number, g: number, b: number) => r > 200 && g < 120 && b > 70 && b < 150;
/** The old gravity pulse's blue-violet (#6f7bff). */
const isViolet = (r: number, g: number, b: number) => b > 200 && r > 70 && r < 160 && g > 80 && g < 170;

test('la explosión enemiga es plana: un anillo del color de peligro, sin destello y sin temblor', async () => {
  const sim = arena([], []);
  const r = await run(sim, 1600, 900);
  r.stage.resize(1600, 900);
  r.play(30);
  const world = r.stage.app.stage.getChildByLabel('world')!;
  const still = { x: world.position.x, y: world.position.y };
  const p = sim.probes[0]!;
  r.stage.feed([{ t: 'blast', x: p.x + 90, y: p.y + 20, radius: 40 }], sim.tick);
  const moved: number[] = [];
  for (let k = 0; k < 6; k++) {
    r.play(1);
    moved.push(Math.abs(world.position.x - still.x) + Math.abs(world.position.y - still.y));
    if (k === 2) {
      if (SHOTS) await page.screenshot({ path: '__shots__/armas-enemigo-explosion-1600.png', element: r.canvas });
      const at = onScreen(r.stage, p.x + 90, p.y + 20);
      expect(count(r.canvas, at.x, at.y, Math.round(at.zoom * 48), isDanger)).toBeGreaterThan(20);
      expect(count(r.canvas, at.x, at.y, Math.round(at.zoom * 48), isWhite)).toBe(0);
    }
  }
  expect(Math.max(...moved)).toBe(0);
  expect(r.stage.playerFx().foeRings).toBe(1);
  r.play(40);
  expect(r.stage.playerFx().foeRings).toBe(0);
});

test('el pulso de gravedad del Núcleo: anillos planos de peligro que se cierran, sin el azul violeta', async () => {
  const sim = arena([], []);
  const r = await run(sim, 1600, 900);
  r.stage.resize(1600, 900);
  r.play(10);
  const p = sim.probes[0]!;
  const x = p.x + 150;
  const y = p.y;
  r.stage.feed([{ t: 'telegraph', kind: 'gravity', x, y, angle: 0, ticks: 120, radius: 90, arc: 70, count: 12 }], sim.tick);
  r.play(100);
  if (SHOTS) await page.screenshot({ path: '__shots__/armas-nucleo-gravedad-1600.png', element: r.canvas });
  const at = onScreen(r.stage, x, y);
  const half = Math.round(at.zoom * 96);
  expect(count(r.canvas, at.x, at.y, half, isDanger)).toBeGreaterThan(80);
  expect(count(r.canvas, at.x, at.y, half, isViolet)).toBe(0);
});

// The arsenal together (four probes: yours and three teammates', each with a part of it), base and evolved, at every
// screen size the owner checks.
const ARSENAL = {
  base: [
    ['pulse', 'nova', 'lance', 'orbit'],
    ['drone', 'shards', 'mine', 'boomerang'],
    ['strike', 'turret', 'harpoon'],
    ['sling', 'decoy'],
  ],
  evo: [
    ['pulse-storm', 'stellar-collapse', 'neutron-lance', 'asteroid-belt'],
    ['sentinel-swarm', 'crystal-crown', 'minefield', 'reaper-disc'],
    ['orbital-lance', 'defense-battery', 'tow-harpoon'],
    ['singularity-catapult', 'mirage-legion'],
  ],
} as const;

for (const evo of [false, true]) {
  for (const [w, h] of [
    [1280, 720],
    [1600, 900],
    [1920, 1080],
    [2560, 1440],
  ] as const) {
    test(`el resto del arsenal ${evo ? 'evolucionado' : 'base'} a la vez a ${w}×${h}`, async () => {
      const sets = ARSENAL[evo ? 'evo' : 'base'];
      const sim = arena([], [...ringOf(8, 30, 120), ...ringOf(6, 24, -130), ...ringOf(6, 60, 0)], sets.length);
      sim.probes.forEach((p, k) => {
        p.weapons = sets[k]!.map((id) => ({ id, level: evo ? 1 : 5, t: 0 }));
      });
      const r = await run(sim, w, h);
      r.play(170, true);
      await r.shoot(`arsenal2-${evo ? 'evo' : 'base'}`, true);
      expect(shown(r.stage, 'playerFxUnder') + shown(r.stage, 'playerFxOver')).toBeGreaterThan(2);
      expect(r.peak).toBeLessThanOrEqual(r.stage.playerFx().budget);
    });
  }
}

test('cuatro sondas con una mezcla de evoluciones y mucha fauna: dentro del presupuesto de partículas y del fotograma', async () => {
  const level = (ids: readonly string[]) => ids.map((id) => ({ id, level: 1 }));
  const { median, peak, budget } = await stress(
    [
      level(['pulse-storm', 'stellar-collapse', 'neutron-lance', 'asteroid-belt']),
      level(['sentinel-swarm', 'crystal-crown', 'minefield', 'reaper-disc']),
      level(['orbital-lance', 'defense-battery', 'tow-harpoon', 'singularity-catapult']),
      level(['mirage-legion', 'event-horizon', 'siege-mortar', 'missile-swarm']),
    ],
    'estres-mezcla',
  );
  expect(peak).toBeGreaterThan(50);
  expect(peak).toBeLessThanOrEqual(budget);
  // Like V1's worst case: within a 60 fps frame on CI's shared runners (about half of it here).
  expect(median).toBeLessThan(20);
});
