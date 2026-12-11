import type { RunStart } from '@galaxy/shared';
import { type Content, createSim, dealDamage, DEFAULT_CONTENT, IDLE, type Sim, spawnEnemy, step } from '@galaxy/sim';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { ArenaScreen } from '../../src/arena/ArenaScreen';
import { copy } from '../../src/copy/es';
import { createStage, type Stage } from '../../src/arena/stage/stage';
import '../../src/styles/app.css';

// Lote 1.1, the Núcleo's fall in a real browser (the owner's approved demo «caída»): the blow, the wave that undoes the
// fauna, the streaks while it fills with light, the implosion and the burst, drawn by the stage on the game's camera;
// the Escarcha's ice on the ground; and the whole run screen with the Núcleo's bar turned «Núcleo purgado» at the four
// widths. With VITE_ARENA_SHOTS=1 it saves screenshots for review.

const SHOTS = !!import.meta.env['VITE_ARENA_SHOTS'];
let stage: Stage | null = null;
let root: Root | null = null;
afterEach(() => {
  stage?.destroy();
  stage = null;
  root?.unmount();
  root = null;
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  localStorage.clear();
});

/** Colours seen on a sparse sample of the canvas: a real scene, not one flat colour. */
function distinctColours(canvas: HTMLCanvasElement): number {
  const copyOf = document.createElement('canvas');
  copyOf.width = canvas.width;
  copyOf.height = canvas.height;
  const ctx = copyOf.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0);
  const data = ctx.getImageData(0, 0, copyOf.width, copyOf.height).data;
  const seen = new Set<number>();
  for (let i = 0; i < data.length; i += 4 * 97) seen.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
  return seen.size;
}

/** Ticks per drawing: a CI browser draws with software WebGL, so the show is drawn every third tick (and its clock moves on as much). */
const EVERY = 3;

/**
 * A frame's time for the browser after each drawing: the test files of a shard share one main thread (same-origin
 * iframes), and a loop drawing hundreds of frames without a pause starved the others' frames, timers and CSS
 * transitions (comms.browser failed beside this file in the CI).
 */
const breathe = () => new Promise<void>((r) => setTimeout(r, 16));

/** The canvas: 1280×720 for the shots; a quarter of the pixels otherwise, cheap for the CI's software WebGL and for the files beside this one. */
const CANVAS = SHOTS ? { w: 1280, h: 720 } : { w: 640, h: 360 };

/** A stage on its canvas whose clock moves `ticks` frames (of 1/60 s) per drawing. */
async function stageFor(content: Content, sim: Sim, biome: 'nebula' | 'ice' = 'nebula'): Promise<{ canvas: HTMLCanvasElement; frame: (ticks?: number) => void }> {
  await page.viewport(1280, 720);
  document.body.style.margin = '0';
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS.w;
  canvas.height = CANVAS.h;
  document.body.appendChild(canvas);
  let now = performance.now();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  stage = await createStage(canvas, content, { reduced: false, vision: 0, probe: 0, seed: '9', preserve: true, biome });
  stage.resize(CANVAS.w, CANVAS.h);
  return {
    canvas,
    frame: (ticks = 1) => {
      now += (1000 / 60) * ticks;
      stage!.render(sim, 1);
    },
  };
}

const src = { probe: 0, weapon: null, relic: null, element: null };

test('la caída del Núcleo: golpe, onda, estelas, implosión y estallido', async () => {
  const content = structuredClone(DEFAULT_CONTENT);
  content.sectors[0]!.layerSeconds = 2;
  const sim = createSim({ seed: '9', content, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] });
  const p = sim.probes[0]!;
  p.hp = p.stats.maxHp = 1e9;
  p.weapons = [];
  const { canvas, frame } = await stageFor(content, sim);
  // Every tick is fed (the events), every third is drawn.
  let behind = 0;
  const tick = async () => {
    step(sim, [IDLE]);
    stage!.feed(sim.events, sim.tick);
    if (++behind >= EVERY) {
      frame(behind);
      behind = 0;
      await breathe();
    }
  };
  /** Draws the ticks not drawn yet (before a screenshot). */
  const catchUp = () => {
    if (behind > 0) frame(behind);
    behind = 0;
  };
  for (let t = 0; t < 400 && !sim.boss; t++) await tick();
  // The Núcleo close by, on screen, and a crowd around for the wave to undo.
  const b = sim.boss!.index;
  sim.enemies.x[b] = sim.enemies.px[b] = p.x + 120;
  sim.enemies.y[b] = sim.enemies.py[b] = p.y - 30;
  const mite = content.enemies.find((e) => e.id === 'mite') ?? content.enemies[0]!;
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * Math.PI * 2;
    spawnEnemy(sim, mite, p.x + Math.cos(a) * (90 + (k % 4) * 40), p.y + Math.sin(a) * (70 + (k % 3) * 35));
  }
  await tick();
  dealDamage(sim, b, 1e9, src);
  expect(sim.fall).not.toBeNull();
  stage!.feed(sim.events, sim.tick);
  const total = sim.fall!.total;
  const at = () => (sim.fall ? (sim.tick - sim.fall.start) / total : 1);
  const shoot = async (name: string) => {
    catchUp();
    if (SHOTS) await page.screenshot({ path: `__shots__/${name}.png`, element: canvas });
  };
  catchUp();
  frame();
  await shoot('core-fall-golpe');
  const until = async (k: number, name: string) => {
    while (sim.fall && at() < k) await tick();
    await shoot(name);
  };
  await until(0.08, 'core-fall-onda');
  await until(0.55, 'core-fall-estelas');
  expect(distinctColours(canvas)).toBeGreaterThan(12);
  // The wave has undone the crowd by now; nothing new came.
  let alive = 0;
  for (let e = 0; e < sim.enemies.top; e++) if (sim.enemies.alive[e]) alive++;
  expect(alive).toBe(0);
  await until(0.9, 'core-fall-implosion');
  await until(0.985, 'core-fall-aliento');
  while (sim.fall) await tick();
  expect(sim.beacon).not.toBeNull();
  catchUp();
  for (let f = 0; f < 4; f++) frame();
  await shoot('core-fall-estallido');
  for (let t = 0; t < 100; t++) await tick();
  await shoot('core-fall-botin');
  expect(distinctColours(canvas)).toBeGreaterThan(12);
}, 120_000);

test('la Escarcha deja hielo en el suelo y la sonda patina encima', async () => {
  const content = structuredClone(DEFAULT_CONTENT);
  const frost = content.anomalies.find((a) => a.id === 'frost-trail')!;
  frost.frost = { ...frost.frost!, chance: 1 };
  content.sectors[1]!.layerSeconds = 600;
  const sim = createSim({ seed: '9', content, sector: content.sectors[1]!.id, probes: [{ probe: 'lumen', relics: [] }], anomaly: 'frost-trail' });
  const p = sim.probes[0]!;
  p.hp = p.stats.maxHp = 1e9;
  p.weapons = [];
  const { canvas, frame } = await stageFor(content, sim, 'ice');
  const runner = content.enemies.find((e) => e.id === content.sectors[1]!.spawns[0]?.enemy) ?? content.enemies[0]!;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    spawnEnemy(sim, runner, p.x + Math.cos(a) * 150, p.y + Math.sin(a) * 110);
  }
  for (let t = 0; t < 150; t++) {
    step(sim, [t < 90 ? IDLE : { ...IDLE, mx: 1, my: 0 }]);
    stage!.feed(sim.events, sim.tick);
    if (t % EVERY === EVERY - 1) {
      frame(EVERY);
      await breathe();
    }
  }
  expect(sim.frost!.patches.length).toBeGreaterThan(5);
  expect(distinctColours(canvas)).toBeGreaterThan(8);
  if (SHOTS) await page.screenshot({ path: '__shots__/escarcha-hielo.png', element: canvas });
}, 120_000);

/** A busy CI browser may lose the window's focus, which pauses the run (by design): back to it. */
const unpause = () => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === copy.arena.resume)?.click();

/** The four screens the HUD must fit (DESIGN_SYSTEM §1). */
const SCREENS = [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const;

// One arena for the four screens: it is resized while its fall is held halfway (a CI browser draws a whole arena with
// software WebGL, and four of them crowded out the tests beside them).
test('la barra del Núcleo se vuelve «Núcleo purgado» y se vacía de luz a 1280, 1600, 1920 y 2560', async () => {
  const content = structuredClone(DEFAULT_CONTENT);
  content.sectors[0]!.layerSeconds = 2;
  const run: RunStart = {
    id: '00000000-0000-4000-8000-000000000011',
    seed: '20261208',
    sector: 'outer-nebula',
    probe: 'lumen',
    relics: [],
    bonuses: [],
    variant: null,
    anomaly: null,
    skin: null,
    accountLevel: 1,
    content,
    contentVersion: 0,
    startedAt: '2026-12-08T10:00:00.000Z',
  };
  await page.viewport(SCREENS[0][0], SCREENS[0][1]);
  document.body.style.margin = '0';
  const host = document.createElement('div');
  document.body.appendChild(host);
  let sim: Sim | null = null;
  root = createRoot(host);
  root.render(
    createElement(ArenaScreen, {
      run,
      onEnd: () => {},
      onSim: (s: Sim) => {
        if (sim) return;
        sim = s;
        s.debug = { god: true };
        const p = s.probes[0]!;
        p.xpNext = 1e12;
        while (!s.boss && s.tick < 600) step(s, [IDLE]);
        // One hit left, right beside the probe: its own weapons finish it.
        const b = s.boss!.index;
        s.enemies.hp[b] = 1;
        s.enemies.x[b] = s.enemies.px[b] = p.x + 40;
        s.enemies.y[b] = s.enemies.py[b] = p.y;
      },
    }),
  );
  await vi.waitFor(
    () => {
      unpause();
      expect(document.querySelector('.cine-fall')).not.toBeNull();
    },
    { timeout: 30_000 },
  );
  expect(document.querySelector('.cine-fall-title')!.textContent).toBe(copy.arena.fall.title);
  const fall = sim!.fall!;
  const at = () => (sim!.tick - fall.start) / fall.total;
  // PERKINS's card, when it shows, sits under the bar (the arena moves it down while a Núcleo's bar is up).
  const clearOfBar = () => {
    const card = document.querySelector('.rn-wrap.rn-on .rn-card')?.getBoundingClientRect();
    const bar = document.querySelector('.cine-fall')?.getBoundingClientRect();
    if (card && bar) expect(card.top).toBeGreaterThanOrEqual(bar.bottom);
  };
  const light = () => Number.parseFloat(document.querySelector<HTMLElement>('.cine-fall-bar')?.style.getPropertyValue('--p') ?? '100');
  for (const [w, h] of SCREENS) {
    await page.viewport(w, h);
    // A third of the way through, a third of its light gone: the test holds the fall there on every try (the run goes on
    // in real time meanwhile, and a bar that drifted would pass any range).
    const hold = () => (fall.start = sim!.tick - Math.round(fall.total * 0.3));
    hold();
    await vi.waitFor(
      () => {
        unpause();
        hold();
        expect(window.innerWidth).toBe(w);
        expect(light()).toBeGreaterThanOrEqual(60);
        expect(light()).toBeLessThanOrEqual(75);
      },
      { timeout: 15_000 },
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    const bar = document.querySelector('.cine-fall')!.getBoundingClientRect();
    expect(bar.left).toBeGreaterThanOrEqual(0);
    expect(bar.right).toBeLessThanOrEqual(w);
    clearOfBar();
    if (SHOTS) await page.screenshot({ path: `__shots__/core-fall-hud-${w}.png` });
  }
  // It bursts: the bar fades out and goes, the beacon opens. The screen plays the last ticks itself, so it sees the burst;
  // back on the small screen, which a CI browser draws faster.
  await page.viewport(SCREENS[0][0], SCREENS[0][1]);
  while (sim!.fall && at() < 0.97) step(sim!, [IDLE]);
  await vi.waitFor(
    () => {
      unpause();
      expect(sim!.beacon).not.toBeNull();
    },
    { timeout: 30_000 },
  );
  await vi.waitFor(
    () => {
      unpause();
      expect(document.querySelector('.cine-fall')).toBeNull();
    },
    { timeout: 20_000 },
  );
  // PERKINS celebrates the burst on his channel (after the beacon's alert), under where the bar was.
  await vi.waitFor(
    () => {
      unpause();
      expect(document.querySelector('.rn-wrap.rn-on .sr-only')?.textContent).toContain(copy.arena.radio.coreDown.split('. ')[1]);
    },
    { timeout: 30_000 },
  );
  if (SHOTS) await page.screenshot({ path: '__shots__/core-fall-perkins.png' });
}, 120_000);
