import type { RunStart } from '@galaxy/shared';
import { createSim, DEFAULT_CONTENT, IDLE, type ProbeInput, type Sim, startEvent, step, ticks } from '@galaxy/sim';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { ArenaScreen } from '../../src/arena/ArenaScreen';
import { copy } from '../../src/copy/es';
import { createWorldPins, type PinMark, pinCards, type WorldPins as Pins } from '../../src/arena/hud/pins';
import { WorldPins } from '../../src/arena/hud/WorldPins';
import { createStage, type Stage } from '../../src/arena/stage/stage';
import '../../src/styles/app.css';

// Plan del lote 1.1, PR2, in a real browser (WebGL via SwiftShader): the world cards follow the world the stage draws,
// every frame, while the probe moves, the screen shakes and the zoom glides; an arrow at the edge aims at its target.
// With VITE_ARENA_SHOTS=1 it saves the cards over the arena at 1280, 1600, 1920 and 2560 for review.

const SHOTS = Boolean(import.meta.env['VITE_ARENA_SHOTS']);
const SIZES: [number, number][] = [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
];

let stage: Stage | null = null;
let root: Root | null = null;
let pins: Pins | null = null;
let now = 0;
let clock: ReturnType<typeof vi.spyOn> | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  pins?.destroy();
  pins = null;
  stage?.destroy();
  stage = null;
  clock?.mockRestore();
  clock = null;
  document.body.innerHTML = '';
  // Every run here is the first one (PERKINS's opening line marks itself heard).
  localStorage.clear();
});

/** A field with nothing else on it (no fauna, no Núcleo, no events of its own). */
function quietContent() {
  const content = structuredClone(DEFAULT_CONTENT);
  for (const s of content.sectors) {
    s.waves = [];
    s.density = { ...s.density, base: 0, perMinute: 0, max: 0 };
    s.layerSeconds = 9999;
  }
  return content;
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

interface Scene {
  sim: Sim;
  host: HTMLElement;
  /** Draws what the cards say now (the HUD's reading) and lets the layout and the size observer settle. */
  read(): Promise<void>;
  /** One frame: a step of the world every other frame (the probe moving), drawn halfway between two. */
  tick(f: number, input?: ProbeInput): number;
}

async function scene(width: number, height: number, marks: PinMark[] = []): Promise<Scene> {
  now = 0;
  clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  await page.viewport(width, height);
  document.body.style.margin = '0';
  const host = document.createElement('div');
  host.style.position = 'relative';
  host.style.width = `${width}px`;
  host.style.height = `${height}px`;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.display = 'block';
  const layer = document.createElement('div');
  host.append(canvas, layer);
  document.body.appendChild(host);
  const content = quietContent();
  const sim = createSim({ seed: '5', content, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] });
  sim.probes[0]!.hp = 1e9;
  stage = await createStage(canvas, content, { reduced: false, vision: 0, probe: 0, seed: '5', preserve: true });
  stage.resize(width, height);
  const p = (pins = createWorldPins());
  p.setMarks(marks);
  root = createRoot(layer);
  const s: Scene = {
    sim,
    host,
    async read() {
      const v = stage!.view();
      const focus = v ? { x: v.camX, y: v.camY } : sim.probes[0]!;
      root!.render(createElement(WorldPins, { pins: p, cards: pinCards({ sim, focus, marks, players: [{ username: 'rayelus' }, { username: 'vega' }], me: 0 }) }));
      await frame();
      await frame();
      s.tick(1);
      await frame();
    },
    tick(f, input = IDLE) {
      now += 1000 / 60;
      const alpha = f % 2 ? 0.5 : 1;
      if (alpha === 1 && sim.status === 'running') {
        step(sim, [input]);
        stage!.feed(sim.events, sim.tick);
      }
      stage!.render(sim, alpha);
      p.frame(sim, alpha, stage!.view());
      return alpha;
    },
  };
  for (let f = 0; f < 12; f++) s.tick(f);
  return s;
}

/** Opens the beacon at (dx, dy) world units from the probe, `age` s ago, with `held` s of its hold done. */
function openBeacon(sim: Sim, dx: number, dy: number, opts: { age?: number; held?: number } = {}): void {
  const p = sim.probes[0]!;
  const bc = sim.sector.beacon;
  sim.phase = 'beacon';
  sim.phaseTick = 0;
  sim.beacon = { x: p.x + dx, y: p.y + dy, t: ticks(bc.seconds) - ticks(opts.age ?? 0), hold: ticks(opts.held ?? 0), holdNeeded: ticks(bc.hold), radius: bc.radius };
}

function addSatellite(sim: Sim, dx: number, dy: number): void {
  const p = sim.probes[0]!;
  const x = p.x + dx;
  const y = p.y + dy;
  sim.world.satellites.push({ x, y, px: x, py: y, vx: 0, vy: 0, hp: 10, maxHp: 10, radius: 8, until: sim.tick + ticks(600), flashT: 0, shot: 0, shotGen: 0, touchT: 0 });
}

/** An event of `kind` put (dx, dy) world units from the probe (a bounty: its quarry, which then flees from there). */
function addEvent(sim: Sim, kind: Parameters<typeof startEvent>[1], seq: number, dx: number, dy: number): void {
  const p = sim.probes[0]!;
  const ev = startEvent(sim, kind, seq);
  ev.x = p.x + dx;
  ev.y = p.y + dy;
  ev.t = ticks(600);
  if (ev.enemy >= 0) {
    const en = sim.enemies;
    en.x[ev.enemy] = en.px[ev.enemy] = ev.x;
    en.y[ev.enemy] = en.py[ev.enemy] = ev.y;
  }
}

const pinOf = (key: string) => document.querySelector<HTMLElement>(`[data-pin="${key}"]`)!;

test('la tarjeta sobre la baliza va pegada a ella en cada fotograma, con la sonda moviéndose, temblor y zoom', async () => {
  const s = await scene(1280, 720);
  // The beacon falls next to the probe: its landing shakes the screen.
  openBeacon(s.sim, 60, 30);
  stage!.feed([{ t: 'beaconOpen', x: s.sim.beacon!.x, y: s.sim.beacon!.y }], s.sim.tick);
  await s.read();
  // The wheel: the zoom glides closer while the probe flies off.
  stage!.zoom(1);
  const world = stage!.app.stage.getChildByLabel('world')!;
  const box = s.host.getBoundingClientRect();
  const here = pinOf('beacon').querySelector<HTMLElement>('.pin-here')!;
  const zooms = new Set<number>();
  const shakes = new Set<number>();
  const cams = new Set<number>();
  for (let f = 0; f < 60; f++) {
    s.tick(f, { ...IDLE, mx: 127, my: 38 });
    const v = stage!.view()!;
    expect(pinOf('beacon').dataset['edge']).toBe('0');
    const b = s.sim.beacon!;
    const g = world.toGlobal({ x: Math.floor(b.x), y: Math.floor(b.y) });
    const r = here.getBoundingClientRect();
    // Centred over the beacon, its foot 20 world units above it: exactly where the stage drew it this frame.
    expect(Math.abs(r.left + r.width / 2 - box.left - g.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(r.bottom - box.top - (g.y - 20 * world.scale.y))).toBeLessThanOrEqual(1);
    zooms.add(world.scale.x);
    shakes.add(world.position.x + Math.round(v.camX * v.zoom));
    cams.add(Math.round(v.camX));
  }
  // It was a real test: the zoom glided, the screen shook and the camera moved.
  expect(zooms.size).toBeGreaterThan(3);
  expect(shakes.size).toBeGreaterThan(1);
  expect(cams.size).toBeGreaterThan(10);
}, 120_000);

test('la flecha del borde apunta justo al satélite mientras la cámara se mueve', async () => {
  const s = await scene(1280, 720);
  addSatellite(s.sim, 900, -300);
  await s.read();
  const world = stage!.app.stage.getChildByLabel('world')!;
  const pin = pinOf('satellite');
  const arrow = pin.querySelector<HTMLElement>('.edge-arrow')!;
  const card = pin.querySelector<HTMLElement>('.edge-card')!;
  for (let f = 0; f < 40; f++) {
    s.tick(f, { ...IDLE, mx: 76, my: 101 });
    expect(pin.dataset['edge']).toBe('1');
    const sat = s.sim.world.satellites[0]!;
    const g = world.toGlobal({ x: sat.x, y: sat.y });
    const [ax, ay] = arrow.style.translate.split(' ').map((t) => Number.parseFloat(t) + 14);
    const a = Number.parseFloat(arrow.style.getPropertyValue('--pin-a'));
    const dir = { x: Math.cos(a), y: Math.sin(a) };
    const to = { x: g.x - ax!, y: g.y - ay! };
    // On the arrow's line, ahead of it.
    expect(Math.abs(dir.x * to.y - dir.y * to.x)).toBeLessThan(1.5);
    expect(dir.x * to.x + dir.y * to.y).toBeGreaterThan(0);
    // The arrow inside the screen, and the card behind it (towards the screen's middle).
    expect(ax).toBeGreaterThan(0);
    expect(ax).toBeLessThan(1280);
    expect(ay).toBeGreaterThan(0);
    expect(ay).toBeLessThan(720);
    const r = card.getBoundingClientRect();
    expect(r.left + r.width / 2).toBeLessThan(ax!);
  }
}, 120_000);

// Beta 1.2: at 2560 and up the cards read as at 1920, a quarter bigger (each scales itself: the layer stays the screen,
// placed in its pixels), the card over the beacon still centred on it and the one in a corner still inside the screen.
// The Núcleo falling off to the left (beta 1.2: its fall point is a target too) has its card at the edge. With
// VITE_ARENA_SHOTS=1 it saves both sizes.
test('a 2560 las tarjetas del mundo se leen como a 1920: un cuarto más grandes y dentro de la pantalla', async () => {
  const shown = async (w: number, h: number) => {
    await page.viewport(w, h);
    document.body.style.margin = '0';
    const host = document.createElement('div');
    host.className = 'arena';
    document.body.appendChild(host);
    const sim = createSim({ seed: '5', content: quietContent(), sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] });
    const p = sim.probes[0]!;
    openBeacon(sim, 60, 0, { age: 20, held: 4 });
    addSatellite(sim, 4000, -4000);
    sim.fall = { x: p.x - 4000, y: p.y + 600, boss: 'glacier', deep: false, start: sim.tick, total: 420 };
    const view = { zoom: 2, posX: w / 2 - p.x * 2, posY: h / 2 - p.y * 2, w, h, camX: p.x, camY: p.y, bars: 0 };
    const writer = (pins = createWorldPins());
    root = createRoot(host);
    flushSync(() => root!.render(createElement(WorldPins, { pins: writer, cards: pinCards({ sim, focus: p }) })));
    // Measured, placed, and the edge card's grow-in done.
    for (let f = 0; f < 3; f++) {
      writer.frame(sim, 1, view);
      await frame();
    }
    await new Promise((r) => setTimeout(r, 400));
    writer.frame(sim, 1, view);
    await frame();
    expect(pinOf('beacon').dataset['edge']).toBe('0');
    expect(pinOf('satellite').dataset['edge']).toBe('1');
    expect(pinOf('fall').dataset['edge']).toBe('1');
    if (SHOTS) await page.screenshot({ path: `__shots__/pins-scale-${w}.png` });
    const box = (key: string, sel: string) => pinOf(key).querySelector(sel)!.getBoundingClientRect();
    const out = { here: box('beacon', '.pin-here'), card: box('satellite', '.edge-card'), arrow: box('satellite', '.edge-arrow'), wide: document.documentElement.scrollWidth };
    root!.unmount();
    root = null;
    writer.destroy();
    pins = null;
    document.body.innerHTML = '';
    return out;
  };
  const a = await shown(1920, 1080);
  const b = await shown(2560, 1440);
  expect(b.here.width / a.here.width).toBeCloseTo(1.25, 1);
  expect(b.here.height / a.here.height).toBeCloseTo(1.25, 1);
  expect(b.card.width / a.card.width).toBeCloseTo(1.25, 1);
  expect(b.arrow.width / a.arrow.width).toBeCloseTo(1.25, 1);
  // Over the beacon (60 world units right of the probe, at zoom 2), whatever its size.
  expect((b.here.left + b.here.right) / 2).toBeCloseTo(1280 + 120, 0);
  expect(b.card.right).toBeLessThanOrEqual(2560);
  expect(b.card.top).toBeGreaterThanOrEqual(0);
  expect(b.wide).toBeLessThanOrEqual(2560);
}, 120_000);

// The cards over the arena at every review size with VITE_ARENA_SHOTS=1 (one test each: SwiftShader is slow at 2560);
// 1280 only otherwise. On screen: the beacon being held and two marks of the group; at the edges: the satellite, a
// wreck, a bounty, a storm and a mark far away, three of them on the same side (spread, never on top of each other).
for (const [w, h] of SHOTS ? SIZES : SIZES.slice(0, 1)) {
  test(`las tarjetas del mundo sobre la arena (${w})`, async () => {
    const marks: PinMark[] = [
      { id: 1, slot: 1, kind: 'help', x: 0, y: 0 },
      { id: 2, slot: 1, kind: 'danger', x: 0, y: 0 },
    ];
    const s = await scene(w, h, marks);
    const p = s.sim.probes[0]!;
    openBeacon(s.sim, -70, 40, { age: 20, held: 4 });
    marks[0]!.x = p.x + 80;
    marks[0]!.y = p.y - 50;
    marks[1]!.x = p.x - 400;
    marks[1]!.y = p.y + 900;
    addSatellite(s.sim, 900, -260);
    addEvent(s.sim, 'wreck', 1, 1100, 40);
    addEvent(s.sim, 'storm', 2, 1000, 220);
    addEvent(s.sim, 'bounty', 3, -1200, -500);
    pins!.setMarks(marks);
    await s.read();
    // Drawn only, never stepped: the sim ends the layer's events when the beacon opens, and this is a picture of every
    // kind of card at once.
    for (let f = 0; f < 30; f++) s.tick(2 * f + 1);
    await s.read();
    for (const key of ['satellite', 'mark:2']) expect(pinOf(key).dataset['edge']).toBe('1');
    for (const key of ['beacon', 'mark:1']) expect(pinOf(key).dataset['edge']).toBe('0');
    // No two cards at the edge on top of each other.
    const edge = [...document.querySelectorAll<HTMLElement>('.pin[data-edge="1"] .edge-card')].map((c) => c.getBoundingClientRect());
    expect(edge.length).toBe(5);
    for (let i = 0; i < edge.length; i++) {
      for (let j = i + 1; j < edge.length; j++) {
        const a = edge[i]!;
        const b = edge[j]!;
        const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        expect(apart).toBe(true);
      }
    }
    // Nothing of the layer outside the screen.
    for (const c of edge) {
      expect(c.left).toBeGreaterThanOrEqual(0);
      expect(c.right).toBeLessThanOrEqual(w);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    if (SHOTS) await page.screenshot({ path: `__shots__/pins-${w}.png`, element: s.host });
  }, 240_000);
}

const run: RunStart = {
  id: '00000000-0000-4000-8000-000000000003',
  seed: '20261208',
  sector: 'outer-nebula',
  probe: 'lumen',
  relics: [],
  bonuses: [],
  variant: null,
  anomaly: null,
  skin: null,
  accountLevel: 1,
  content: DEFAULT_CONTENT,
  contentVersion: 0,
  startedAt: '2026-12-08T10:00:00.000Z',
};

/** A busy CI browser may lose the window's focus, which pauses the run (by design): back to it. */
const unpause = () => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === copy.arena.resume)?.click();

// The whole run screen: the cards at the edge keep out of the HUD (its top row and the kit), at every review size.
for (const [w, h] of SHOTS ? SIZES : SIZES.slice(0, 1)) {
  test(`en la incursión las tarjetas del borde no se meten bajo el HUD (${w})`, async () => {
    await page.viewport(w, h);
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
          // Into the layer first (its start ends whatever is going on), then a target off every corner the HUD covers.
          for (let k = 0; k < 3; k++) step(s, [IDLE]);
          addSatellite(s, 700, -330);
          addEvent(s, 'wreck', 1, -900, -340);
          addEvent(s, 'bounty', 2, -1000, 330);
        },
      }),
    );
    await vi.waitFor(
      () => {
        unpause();
        expect(document.querySelectorAll('.pin[data-edge="1"]').length).toBe(3);
        expect(document.querySelector('.hud-kit-item')).not.toBeNull();
      },
      { timeout: 30_000 },
    );
    // The HUD's next readings: the margins measured, the cards placed with them.
    await new Promise((r) => setTimeout(r, 400));
    const top = document.querySelector('.hud-top')!.getBoundingClientRect();
    const kit = document.querySelector('.hud-kit')!.getBoundingClientRect();
    for (const c of document.querySelectorAll<HTMLElement>('.pin[data-edge="1"] .edge-card')) {
      const r = c.getBoundingClientRect();
      expect(r.top).toBeGreaterThanOrEqual(top.bottom);
      expect(r.bottom).toBeLessThanOrEqual(kit.top);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    if (SHOTS) await page.screenshot({ path: `__shots__/pins-hud-${w}.png` });
  }, 120_000);
}

// PR3 del lote 1.1: PERKINS's card at the top centre makes room while it shows (beta 1.2: a box of its own there, not
// the whole top band), so a target straight above keeps its card and arrow in sight, below his card (they glide there,
// never jump). His card here is his opening line: the Static's warning is the HUD's pill alone (beta 1.2).
for (const [w, h] of SHOTS ? SIZES : SIZES.slice(0, 1)) {
  test(`con PERKINS hablando, la tarjeta del borde de arriba queda debajo de la suya (${w})`, async () => {
    await page.viewport(w, h);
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
          for (let k = 0; k < 3; k++) step(s, [IDLE]);
          addSatellite(s, 0, -900);
        },
      }),
    );
    // His opening line (the first run ever) is on and the satellite's card is at the top edge: once the HUD's next
    // readings are in and the glide is done, the card and its arrow sit below his card and what hangs under it (the
    // Static's warning: the probe stands still). Checked as it happens, whatever a busy browser's pace.
    await vi.waitFor(
      () => {
        unpause();
        // His card's whole box (its wrapper: the card itself grows in as it comes).
        const said = document.querySelector('.rn-wrap.rn-on')?.getBoundingClientRect();
        const pin = document.querySelector('.pin[data-edge="1"]');
        expect(said).toBeDefined();
        expect(pin).not.toBeNull();
        const card = pin!.querySelector('.edge-card')!.getBoundingClientRect();
        const arrow = pin!.querySelector('.edge-arrow')!.getBoundingClientRect();
        expect(card.top).toBeGreaterThanOrEqual(said!.bottom);
        expect(arrow.top).toBeGreaterThanOrEqual(said!.bottom);
        const still = document.querySelector('.hud-static')?.getBoundingClientRect();
        if (still) {
          expect(card.top).toBeGreaterThanOrEqual(still.bottom);
          expect(arrow.top).toBeGreaterThanOrEqual(still.bottom);
        }
      },
      { timeout: 60_000, interval: 100 },
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    if (SHOTS) await page.screenshot({ path: `__shots__/pins-perkins-${w}.png` });
  }, 120_000);
}
