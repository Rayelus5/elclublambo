import { AREA, createSim, DEFAULT_CONTENT, type ElementId, ELEMENT_IDS, IDLE, type ProbeInput, type Sim, spawnArea, spawnEnemy, step } from '@galaxy/sim';
import { vi } from 'vitest';
import { page } from 'vitest/browser';
import { createStage, type Stage } from '../../src/arena/stage/stage';
import { mount, pixels } from './arena-boot';

// What the player's weapons' browser tests share (arena-armas.browser.test.ts for V1, arena-armas-2.browser.test.ts for
// V2 of beta 1.2; split so CI's shards share the slow software WebGL): a run with only the weapons under test and fauna
// placed around the probe, played a frame per tick on a real stage, its screenshots (VITE_ARENA_SHOTS=1) and pixels.
//
// Software WebGL (SwiftShader) fills every pixel on the CPU, in the GPU process, behind the test's back: a frame at
// 1600 × 900 costs it about a tenth of a second, and the frames queue up until something waits for them (a screenshot,
// reading pixels, destroying the stage). A decoy's scene played 170 frames at full size after its first look, and its
// teardown then waited 22 s here and over a minute on CI. So a run plays small (320 × 180) and only the frames looked at
// (`look`, `shoot`) are drawn at full size; the next `play` goes back to small. The player's effects are drawn in world
// texels, so they do the same work at either size.

let current: Stage | null = null;
/** Destroys the stage a test made (its afterEach). */
export function destroyStage(): void {
  current?.destroy();
  current = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
}
/**
 * On CI (its shared runners, where wall-clock times swing with the neighbours): the frame-time bars are logged, not
 * asserted. vitest.config.ts hands CI's flag to the page as VITE_CI.
 */
export const ON_CI = !!import.meta.env['VITE_CI'];

/** A stage on `canvas` the next destroyStage cleans up. */
export async function stageOn(canvas: HTMLCanvasElement, opts: { reduced?: boolean } = {}): Promise<Stage> {
  current = await createStage(canvas, DEFAULT_CONTENT, { reduced: !!opts.reduced, vision: 0, probe: 0, seed: '20261209', preserve: true });
  return current;
}

/** The size a run plays at between its looks. */
const SMALL_W = 320;
const SMALL_H = 180;

export const MITE = DEFAULT_CONTENT.enemies.find((e) => e.id === 'mite')!;
export const SHOTS = !!import.meta.env['VITE_ARENA_SHOTS'];

/**
 * A run with `probes` probes carrying only `weapons`, untouchable, and fauna at (dx, dy) from the first (that never dies,
 * unless `mortal`).
 */
export function arena(weapons: readonly { id: string; level: number }[], fauna: readonly (readonly [number, number])[], probes = 1, mortal = false): Sim {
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

/**
 * A supernova relic going off around probe `k`, spawned as the sim's relics do (its area, following the probe for 24
 * ticks), of radius `r` and `element`: the look under test, whatever the relic's own rules are.
 */
export function supernova(sim: Sim, k: number, r: number, element: ElementId | null = null): number {
  const p = sim.probes[k]!;
  return spawnArea(sim, p, AREA.supernova, p.x, p.y, r, { ttl: 24, follow: true, srcKind: 1, srcIdx: 0, element: element ? ELEMENT_IDS.indexOf(element) + 1 : 0 });
}

/** A ring of fauna `n` strong at `r` from the probe (a little to its right). */
export const ringOf = (n: number, r: number, dx = 40) => Array.from({ length: n }, (_, k) => [dx + Math.cos((k / n) * Math.PI * 2) * r, Math.sin((k / n) * Math.PI * 2) * r] as const);

/** Each probe's input at `tick`: still, or turning in a circle (a trail needs to move). */
export const drive = (sim: Sim, tick: number, move: boolean): ProbeInput[] =>
  sim.probes.map((_, k) => (move ? { mx: Math.round(Math.cos(tick / 40 + k * 1.7) * 127), my: Math.round(Math.sin(tick / 40 + k * 1.7) * 127), aim: -1, pick: -1 } : IDLE));

export interface Run {
  sim: Sim;
  stage: Stage;
  canvas: HTMLCanvasElement;
  /** Plays `n` ticks, a frame each, small (cheap in software WebGL). */
  play(n: number, move?: boolean): void;
  /** Plays until `until` holds (at most `max` ticks); whether it did. */
  playUntil(until: () => boolean, max: number, move?: boolean): boolean;
  /** Plays `n` ticks (2 by default) at full size, to read its pixels; the next `play` goes back to small. */
  look(n?: number, move?: boolean): void;
  /** With VITE_ARENA_SHOTS=1, a screenshot named `name` at full size (looking first if the last frame was small). */
  shoot(name: string, move?: boolean): Promise<void>;
  /** The most particles the player's effects had in any frame so far. */
  peak: number;
  ticks: number;
}

export async function run(sim: Sim, w: number, h: number, opts: { reduced?: boolean } = {}): Promise<Run> {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const canvas = await mount(w, h);
  const s = await stageOn(canvas, opts);
  s.resize(SMALL_W, SMALL_H);
  let big = false;
  const frame = (move: boolean) => {
    step(sim, drive(sim, r.ticks++, move));
    s.feed(sim.events, sim.tick);
    now += 1000 / 60;
    s.render(sim, 1);
    r.peak = Math.max(r.peak, s.playerFx().particles);
  };
  const r: Run = {
    sim,
    stage: s,
    canvas,
    peak: 0,
    ticks: 0,
    play(n, move = false) {
      if (big) {
        s.resize(SMALL_W, SMALL_H);
        big = false;
      }
      for (let k = 0; k < n; k++) frame(move);
    },
    playUntil(until, max, move = false) {
      for (let k = 0; k < max; k++) {
        if (until()) return true;
        r.play(1, move);
      }
      return until();
    },
    look(n = 2, move = false) {
      if (!big) {
        s.resize(w, h);
        big = true;
      }
      for (let k = 0; k < n; k++) frame(move);
    },
    async shoot(name, move = false) {
      if (!SHOTS) return;
      if (!big) r.look(2, move);
      await page.screenshot({ path: `__shots__/armas-${name}-${w}.png`, element: canvas });
    },
  };
  return r;
}

/** The screen point of world point (x, y) in the last frame. */
export function onScreen(s: Stage, x: number, y: number): { x: number; y: number; zoom: number } {
  const v = s.view()!;
  return { x: Math.round(v.posX + x * v.zoom), y: Math.round(v.posY + y * v.zoom), zoom: v.zoom };
}

/** The pixels within `half` screen pixels of (cx, cy) that pass `test`. */
export function count(canvas: HTMLCanvasElement, cx: number, cy: number, half: number, ok: (r: number, g: number, b: number) => boolean): number {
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
export const isOrange = (r: number, g: number, b: number) => r > 200 && g > 110 && g < 175 && b < 90;
export const isCyan = (r: number, g: number, b: number) => b > 170 && g > 150 && r < 170;
export const isWhite = (r: number, g: number, b: number) => r > 225 && g > 225 && b > 215;
export const isGold = (r: number, g: number, b: number) => r > 220 && g > 150 && b < 140;
export const shown = (s: Stage, label: string) => s.app.stage.getChildByLabel('world')!.getChildByLabel(label)!.children.filter((c) => c.visible).length;
export const aliveArea = (sim: Sim, kind: number) => {
  for (let i = 0; i < sim.areas.top; i++) if (sim.areas.alive[i] && sim.areas.kind[i] === kind) return i;
  return -1;
};
export const aliveShot = (sim: Sim, kind: number) => {
  for (let i = 0; i < sim.shots.top; i++) if (sim.shots.alive[i] && sim.shots.kind[i] === kind) return i;
  return -1;
};

/**
 * The worst case: four probes, each with its own `loadouts[k]` (and supernova relics going off, with `supernovas`), and a
 * lot of fauna, all on screen (the world 960×540 shows) for 180 ticks. The player's effects' median and 90th-percentile time per frame (after the first second) and
 * their peak; the caller asserts the time only off CI (`ON_CI`).
 */
export async function stress(
  loadouts: readonly (readonly { id: string; level: number }[])[],
  name: string,
  opts: { supernovas?: boolean } = {},
): Promise<{ median: number; p90: number; peak: number; budget: number }> {
  const sim = arena(loadouts[0]!, [...ringOf(30, 160, 0), ...ringOf(30, 90, 0), ...ringOf(20, 220, 0)], loadouts.length);
  sim.probes.forEach((p, k) => {
    p.weapons = (loadouts[k] ?? loadouts[0]!).map((w) => ({ id: w.id, level: w.level, t: 0 }));
  });
  // 480 × 270 shows the world 960 × 540 does (zoom 1 instead of 2) at a quarter of the pixels to fill in software.
  const canvas = await mount(960, 540);
  const stage = await stageOn(canvas);
  stage.resize(480, 270);
  const ms: number[] = [];
  let peak = 0;
  const elements: (ElementId | null)[] = [null, 'slow', 'burn', 'shock'];
  for (let t = 0; t < 180; t++) {
    // With `supernovas`, a supernova relic going off every three quarters of a second, each probe in turn (far more often
    // than a relic's cooldown lets it), from 60 to 140 units across.
    if (opts.supernovas && t % 45 === 0) {
      const k = (t / 45) % sim.probes.length;
      supernova(sim, k, 60 + ((t / 45) % 3) * 40, elements[k % elements.length]);
    }
    step(sim, drive(sim, t, true));
    stage.feed(sim.events, sim.tick);
    stage.render(sim, 1);
    const fx = stage.playerFx();
    peak = Math.max(peak, fx.particles);
    if (t >= 60) ms.push(fx.ms);
  }
  if (SHOTS) {
    stage.resize(960, 540);
    for (let t = 180; t < 182; t++) {
      step(sim, drive(sim, t, true));
      stage.feed(sim.events, sim.tick);
      stage.render(sim, 1);
    }
    await page.screenshot({ path: `__shots__/armas-${name}-960.png`, element: canvas });
  }
  ms.sort((a, b) => a - b);
  const median = ms[Math.floor(ms.length / 2)]!;
  const p90 = ms[Math.floor(ms.length * 0.9)]!;
  console.info(`armas (${name}): efectos del jugador ${median.toFixed(2)} ms de mediana, ${p90.toFixed(2)} ms en el 90 %, ${peak} partículas como mucho${ON_CI ? ' (CI: el tiempo solo se anota)' : ''}`);
  return { median, p90, peak, budget: stage.playerFx().budget };
}
