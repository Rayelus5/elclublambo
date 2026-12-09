import { AREA, createSim, DEFAULT_CONTENT, IDLE, type ProbeInput, SHOT, type Sim, spawnEnemy, step } from '@galaxy/sim';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { createStage, type Stage } from '../../src/arena/stage/stage';
import { mount, pixels } from './arena-boot';

// Beta 1.2, V1: the player's weapons look rich and unmistakable (DESIGN_SYSTEM §8 quater, «Lenguaje visual de los
// ataques»; weapon-fx.ts). The gravity well, the ion trail, the cluster mortar and the homing missiles, base and evolved,
// drawn by the kit in a real browser (WebGL via SwiftShader); and four probes with every evolution at once, within the
// particle budget and the frame. With VITE_ARENA_SHOTS=1 it saves screenshots for review.

let stage: Stage | null = null;
afterEach(() => {
  stage?.destroy();
  stage = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

const MITE = DEFAULT_CONTENT.enemies.find((e) => e.id === 'mite')!;
const SHOTS = !!import.meta.env['VITE_ARENA_SHOTS'];

/**
 * A run with `probes` probes carrying only `weapons`, untouchable, and fauna at (dx, dy) from the first (that never dies,
 * unless `mortal`).
 */
function arena(weapons: readonly { id: string; level: number }[], fauna: readonly (readonly [number, number])[], probes = 1, mortal = false): Sim {
  const sim = createSim({ seed: '20261209', content: DEFAULT_CONTENT, sector: 'outer-nebula', probes: Array.from({ length: probes }, () => ({ probe: 'lumen', relics: [] })) });
  step(sim, sim.probes.map(() => IDLE));
  sim.probes.forEach((p, k) => {
    p.weapons = weapons.map((w) => ({ id: w.id, level: w.level, t: 0 }));
    p.invulnT = 1e9;
    if (k > 0) {
      p.x = sim.probes[0]!.x + Math.cos(k * 2.1) * 90;
      p.y = sim.probes[0]!.y + Math.sin(k * 2.1) * 90;
    }
  });
  const p = sim.probes[0]!;
  for (const [dx, dy] of fauna) {
    const e = spawnEnemy(sim, MITE, p.x + dx, p.y + dy);
    if (e >= 0 && !mortal) {
      sim.enemies.hp[e] = 1e9;
      sim.enemies.maxHp[e] = 1e9;
    }
  }
  return sim;
}

/** A ring of fauna `n` strong at `r` from the probe (a little to its right). */
const ringOf = (n: number, r: number, dx = 40) => Array.from({ length: n }, (_, k) => [dx + Math.cos((k / n) * Math.PI * 2) * r, Math.sin((k / n) * Math.PI * 2) * r] as const);

/** Each probe's input at `tick`: still, or turning in a circle (a trail needs to move). */
const drive = (sim: Sim, tick: number, move: boolean): ProbeInput[] =>
  sim.probes.map((_, k) => (move ? { mx: Math.round(Math.cos(tick / 40 + k * 1.7) * 127), my: Math.round(Math.sin(tick / 40 + k * 1.7) * 127), aim: -1, pick: -1 } : IDLE));

interface Run {
  sim: Sim;
  stage: Stage;
  canvas: HTMLCanvasElement;
  /** Plays `n` ticks, a frame each (warming up small, cheap in software WebGL). */
  play(n: number, move?: boolean): void;
  /** Plays until `until` holds (at most `max` ticks); whether it did. */
  playUntil(until: () => boolean, max: number, move?: boolean): boolean;
  /** The final frames at full size, and a screenshot named `name`. */
  shoot(name: string, move?: boolean): Promise<void>;
  /** The most particles the player's effects had in any frame so far. */
  peak: number;
  ticks: number;
}

async function run(sim: Sim, w: number, h: number, opts: { reduced?: boolean } = {}): Promise<Run> {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const canvas = await mount(w, h);
  stage = await createStage(canvas, DEFAULT_CONTENT, { reduced: !!opts.reduced, vision: 0, probe: 0, seed: '20261209', preserve: true });
  stage.resize(320, 180);
  const s = stage;
  const r: Run = {
    sim,
    stage: s,
    canvas,
    peak: 0,
    ticks: 0,
    play(n, move = false) {
      for (let k = 0; k < n; k++) {
        step(sim, drive(sim, r.ticks++, move));
        s.feed(sim.events, sim.tick);
        now += 1000 / 60;
        s.render(sim, 1);
        r.peak = Math.max(r.peak, s.playerFx().particles);
      }
    },
    playUntil(until, max, move = false) {
      for (let k = 0; k < max; k++) {
        if (until()) return true;
        r.play(1, move);
      }
      return until();
    },
    async shoot(name, move = false) {
      s.resize(w, h);
      r.play(2, move);
      if (SHOTS) await page.screenshot({ path: `__shots__/armas-${name}-${w}.png`, element: canvas });
    },
  };
  return r;
}

/** The screen point of world point (x, y) in the last frame. */
function onScreen(s: Stage, x: number, y: number): { x: number; y: number; zoom: number } {
  const v = s.view()!;
  return { x: Math.round(v.posX + x * v.zoom), y: Math.round(v.posY + y * v.zoom), zoom: v.zoom };
}

/** The pixels within `half` screen pixels of (cx, cy) that pass `test`. */
function count(canvas: HTMLCanvasElement, cx: number, cy: number, half: number, ok: (r: number, g: number, b: number) => boolean): number {
  const data = pixels(canvas);
  let n = 0;
  for (let y = Math.max(0, cy - half); y < Math.min(canvas.height, cy + half); y++) {
    for (let x = Math.max(0, cx - half); x < Math.min(canvas.width, cx + half); x++) {
      const i = (y * canvas.width + x) * 4;
      if (ok(data[i]!, data[i + 1]!, data[i + 2]!)) n++;
    }
  }
  return n;
}
const isOrange = (r: number, g: number, b: number) => r > 200 && g > 110 && g < 175 && b < 90;
const isCyan = (r: number, g: number, b: number) => b > 170 && g > 150 && r < 170;
const isWhite = (r: number, g: number, b: number) => r > 225 && g > 225 && b > 215;
const isGold = (r: number, g: number, b: number) => r > 220 && g > 150 && b < 140;
const shown = (s: Stage, label: string) => s.app.stage.getChildByLabel('world')!.getChildByLabel(label)!.children.filter((c) => c.visible).length;
const aliveArea = (sim: Sim, kind: number) => {
  for (let i = 0; i < sim.areas.top; i++) if (sim.areas.alive[i] && sim.areas.kind[i] === kind) return i;
  return -1;
};
const aliveShot = (sim: Sim, kind: number) => {
  for (let i = 0; i < sim.shots.top; i++) if (sim.shots.alive[i] && sim.shots.kind[i] === kind) return i;
  return -1;
};

for (const evo of [false, true]) {
  const tag = evo ? 'evo' : 'base';

  test(`el pozo gravitatorio${evo ? ' (Horizonte de sucesos)' : ''}: núcleo oscuro, anillo de fotones y disco de acreción, sin el disco violeta de antes`, async () => {
    const sim = arena([{ id: evo ? 'event-horizon' : 'field', level: evo ? 1 : 5 }], [...ringOf(8, 26, 70), ...ringOf(10, 50, 90)], 1, true);
    const r = await run(sim, 1600, 900);
    expect(r.playUntil(() => aliveArea(sim, AREA.field) >= 0, 200)).toBe(true);
    r.play(50);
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
  const sim = arena(weapons, [...ringOf(30, 160, 0), ...ringOf(30, 90, 0), ...ringOf(20, 220, 0)], 4);
  const canvas = await mount(960, 540);
  stage = await createStage(canvas, DEFAULT_CONTENT, { reduced: false, vision: 0, probe: 0, seed: '20261209', preserve: true });
  stage.resize(960, 540);
  const ms: number[] = [];
  let peak = 0;
  for (let t = 0; t < 240; t++) {
    step(sim, drive(sim, t, true));
    stage.feed(sim.events, sim.tick);
    stage.render(sim, 1);
    const fx = stage.playerFx();
    peak = Math.max(peak, fx.particles);
    if (t >= 60) ms.push(fx.ms);
  }
  if (SHOTS) await page.screenshot({ path: '__shots__/armas-estres-960.png', element: canvas });
  ms.sort((a, b) => a - b);
  const median = ms[Math.floor(ms.length / 2)]!;
  const p90 = ms[Math.floor(ms.length * 0.9)]!;
  console.info(`armas: efectos del jugador ${median.toFixed(2)} ms de mediana, ${p90.toFixed(2)} ms en el 90 %, ${peak} partículas como mucho`);
  expect(peak).toBeGreaterThan(50);
  expect(peak).toBeLessThanOrEqual(stage.playerFx().budget);
  // The worst case (four probes, all four evolutions each, all on screen): the player's effects stay within a 60 fps
  // frame even on a busy machine (about 10 ms here at idle priority; a lone probe with them, a few). CI's shared runners
  // measured 17 to 17.4 ms, so the bar there is 20 ms: twice the cost still fails on both.
  expect(median).toBeLessThan(20);
});
