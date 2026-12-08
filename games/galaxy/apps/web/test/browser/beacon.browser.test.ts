import { createSim, DEFAULT_CONTENT, IDLE, type Sim, step, ticks } from '@galaxy/sim';
import { type Container, Graphics, Sprite } from 'pixi.js';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { createStage, type Stage } from '../../src/arena/stage/stage';

// Plan del lote 1.1, PR4, in a real browser (WebGL via SwiftShader): the extraction beacon drawn like the approved
// demo («Baliza»), from the shaft falling to the lift-off, still with reduced motion; and the Núcleos at the size of
// their body (with the debug collisions on, the drawing fills the circle). With VITE_ARENA_SHOTS=1 it saves every
// moment at 1280, 1600, 1920 and 2560 for review.

const SHOTS = Boolean(import.meta.env['VITE_ARENA_SHOTS']);

/**
 * Ticks per drawing outside the shots: every tick steps the world and its events, every third is drawn (its clock
 * moves on as much), and the page breathes a frame after each drawing. A CI browser draws with software WebGL in one
 * GPU process for every page of its shard: this file's 600 frames in a row at 1280×720 held that process for minutes
 * and the pages beside it froze (trades.browser, debug-panel.browser), as core-fall.browser found.
 */
const EVERY = SHOTS ? 1 : 3;
const breathe = () => new Promise<void>((r) => setTimeout(r, 16));
const SIZES: [number, number][] = [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
];

let stage: Stage | null = null;
let now = 0;
let clock: ReturnType<typeof vi.spyOn> | null = null;
afterEach(() => {
  stage?.destroy();
  stage = null;
  clock?.mockRestore();
  clock = null;
  document.body.innerHTML = '';
});

/** A field with nothing else on it (no fauna, no Núcleo), so the beacon is all that moves. */
function quietContent() {
  const content = structuredClone(DEFAULT_CONTENT);
  for (const s of content.sectors) {
    s.waves = [];
    s.density = { ...s.density, base: 0, perMinute: 0, max: 0 };
    s.layerSeconds = 9999;
  }
  return content;
}

/** The canvas on a `width`×`height` screen: its full size for the shots or when asked, a quarter of its pixels otherwise. */
async function mount(width: number, height: number, full = SHOTS): Promise<HTMLCanvasElement> {
  await page.viewport(width, height);
  document.body.style.margin = '0';
  const canvas = document.createElement('canvas');
  canvas.width = full ? width : width / 2;
  canvas.height = full ? height : height / 2;
  canvas.style.display = 'block';
  document.body.appendChild(canvas);
  return canvas;
}

function pixels(canvas: HTMLCanvasElement): Uint8ClampedArray {
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0);
  return ctx.getImageData(0, 0, copy.width, copy.height).data;
}

/** Whether anything of a layer is drawn: a visible sprite, or a visible graphics with something in it. */
function lit(c: Container): boolean {
  if (!c.visible) return false;
  if (c instanceof Sprite) return true;
  if (c instanceof Graphics && c.context.instructions.length > 0) return true;
  return c.children.some(lit);
}

/** The share of pixels inside a screen box that changed visibly between two frames. */
function changedIn(a: Uint8ClampedArray, b: Uint8ClampedArray, width: number, box: { x0: number; y0: number; x1: number; y1: number }): number {
  let n = 0;
  let seen = 0;
  for (let y = Math.max(0, box.y0); y < box.y1; y += 2) {
    for (let x = Math.max(0, box.x0); x < Math.min(width, box.x1); x += 2) {
      const i = (y * width + x) * 4;
      seen++;
      if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 12) n++;
    }
  }
  return n / Math.max(1, seen);
}

interface Scene {
  sim: Sim;
  canvas: HTMLCanvasElement;
  /** Advances `seconds` of play: the world steps (while it runs) every tick, the stage draws every EVERY ticks and at the end. */
  play(seconds: number): Promise<void>;
  /** Opens the beacon `dx` world units right of the probe, `age` s ago, with `held` s of its hold done. */
  open(dx: number, opts?: { age?: number; held?: number }): void;
  /** The screen box around the beacon (world units around it). */
  box(left: number, top: number, right: number, bottom: number): { x0: number; y0: number; x1: number; y1: number };
}

async function scene(width: number, height: number, reduced = false, full = SHOTS): Promise<Scene> {
  now = 0;
  clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  const content = quietContent();
  const sim = createSim({ seed: '5', content, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] });
  sim.probes[0]!.hp = 1e9;
  const canvas = await mount(width, height, full);
  stage = await createStage(canvas, content, { reduced, vision: 0, probe: 0, seed: '5', preserve: true });
  stage.resize(canvas.width, canvas.height);
  const s: Scene = {
    sim,
    canvas,
    async play(seconds) {
      const n = Math.round(seconds * 60);
      for (let k = 0; k < n; k++) {
        now += 1000 / 60;
        if (sim.status === 'running') {
          step(sim, [IDLE]);
          stage!.feed(sim.events, sim.tick);
        }
        if ((k + 1) % EVERY === 0 || k === n - 1) {
          stage!.render(sim, 1);
          if (!SHOTS) await breathe();
        }
      }
    },
    open(dx, opts = {}) {
      const p = sim.probes[0]!;
      const bc = sim.sector.beacon;
      sim.phase = 'beacon';
      sim.phaseTick = 0;
      sim.beacon = { x: p.x + dx, y: p.y + 20, t: ticks(bc.seconds) - ticks(opts.age ?? 0), hold: ticks(opts.held ?? 0), holdNeeded: ticks(bc.hold), radius: bc.radius };
    },
    box(left, top, right, bottom) {
      const c = stage!.camera()!;
      const b = sim.beacon!;
      const sx = (wx: number) => Math.round(c.bars + (wx - (c.x - c.worldW / 2)) * c.zoom);
      const sy = (wy: number) => Math.round((wy - (c.y - c.worldH / 2)) * c.zoom);
      return { x0: sx(b.x + left), y0: sy(b.y + top), x1: sx(b.x + right), y1: sy(b.y + bottom) };
    },
  };
  await s.play(0.2);
  return s;
}

const shot = async (canvas: HTMLCanvasElement, name: string) => {
  if (SHOTS) await page.screenshot({ path: `__shots__/${name}.png`, element: canvas });
};

// Every moment at every review size with VITE_ARENA_SHOTS=1 (one test each: SwiftShader is slow at 2560); 1280 only
// otherwise.
for (const [w, h] of SHOTS ? SIZES : SIZES.slice(0, 1)) {
  test(`la baliza cae del cielo, se despliega, se enciende mientras aguantas dentro y despega contigo (${w})`, async () => {
    const s = await scene(w, h);
    const world = stage!.app.stage.getChildByLabel('world')!;
    // Its pad under the fauna, its light over it and under the probes.
    const at = (label: string) => world.getChildIndex(world.getChildByLabel(label)!);
    expect(at('beaconFloor')).toBeLessThan(at('enemies'));
    expect(at('beaconLight')).toBeGreaterThan(at('enemies'));
    expect(at('beaconLight')).toBeLessThan(at('probes'));
    const empty = pixels(s.canvas);
    // The shaft falling: the beacon arrives (its open event, as the sim sends it).
    s.open(0);
    stage!.feed([{ t: 'beaconOpen', x: s.sim.beacon!.x, y: s.sim.beacon!.y }], s.sim.tick);
    await s.play(0.2);
    const falling = pixels(s.canvas);
    expect(changedIn(empty, falling, s.canvas.width, s.box(-10, -200, 10, 0))).toBeGreaterThan(0.05);
    await shot(s.canvas, `beacon-1-cae-${w}`);
    // Landed and unfolding by segments.
    await s.play(0.4);
    await shot(s.canvas, `beacon-2-despliega-${w}`);
    // Held from inside for a while: its segments fill, its column widens and motes rise.
    await s.play(3.4);
    expect(s.sim.beacon!.hold).toBeGreaterThan(ticks(3));
    expect(lit(world.getChildByLabel('beaconLight')!)).toBe(true);
    const held = pixels(s.canvas);
    expect(changedIn(empty, held, s.canvas.width, s.box(-80, -160, 80, 80))).toBeGreaterThan(0.1);
    await shot(s.canvas, `beacon-3-aguantas-${w}`);
    // Its last 10 s: red segments, its lights chasing, its column stuttering.
    s.sim.beacon!.t = ticks(6);
    await s.play(0.5);
    await shot(s.canvas, `beacon-4-ultimos-${w}`);
    // The lift-off: the hold completes, a white flash and the probe rises up the column.
    s.sim.beacon!.hold = s.sim.beacon!.holdNeeded - 1;
    await s.play(0.25);
    expect(s.sim.status).toBe('extracted');
    await shot(s.canvas, `beacon-5-despega-${w}`);
    const probe = world.getChildByLabel('probes')!.children.find((c) => c.visible)!;
    const before = probe.y;
    await s.play(0.6);
    expect(probe.y).toBeLessThan(before - 20);
    await shot(s.canvas, `beacon-6-sube-${w}`);
    // Gone once the show is over.
    await s.play(1.5);
    expect(lit(world.getChildByLabel('beaconLight')!)).toBe(false);
    expect(lit(world.getChildByLabel('beaconFloor')!)).toBe(false);
  }, 240_000);
}

test('con movimiento reducido la baliza se queda quieta: ni motas ni parpadeo, ni en sus últimos segundos', async () => {
  for (const reduced of [false, true]) {
    const s = await scene(1280, 720, reduced);
    // The probe stays outside: nothing fills, so only the beacon's own motion could change the picture.
    s.open(160, { age: 20 });
    s.sim.beacon!.t = ticks(6);
    await s.play(1);
    await shot(s.canvas, `beacon-${reduced ? 'reducido' : 'animado'}-1280`);
    // Only the beacon drawn (the sky has its own slow drift, tested apart): what changes is the beacon's own motion.
    const root = stage!.app.stage;
    const world = root.getChildByLabel('world')!;
    for (const c of root.children) c.visible = c === world;
    for (const c of world.children) c.visible = c.label === 'beaconFloor' || c.label === 'beaconLight';
    await s.play(0.1);
    const a = pixels(s.canvas);
    await s.play(0.37);
    const b = pixels(s.canvas);
    const moved = changedIn(a, b, s.canvas.width, s.box(-90, -170, 90, 90));
    if (reduced) expect(moved).toBe(0);
    else expect(moved).toBeGreaterThan(0.002);
    stage!.destroy();
    stage = null;
    clock!.mockRestore();
    clock = null;
    document.body.innerHTML = '';
  }
}, 120_000);

for (const [w, h] of SHOTS ? SIZES : SIZES.slice(0, 1)) {
  test(`los Núcleos se dibujan del tamaño de su cuerpo: con las colisiones a la vista, el dibujo llena el círculo (${w})`, async () => {
    // One drawing: at its full size, so all 18 are on screen.
    const s = await scene(w, h, true, true);
    const en = s.sim.enemies;
    const p = s.sim.probes[0]!;
    // The 18 Núcleos in three rows of six, the probe in the gap between the middle row's two central ones.
    DEFAULT_CONTENT.bosses.forEach((def, k) => {
      const i = en.spawn();
      en.type[i] = k;
      en.boss[i] = 1;
      en.x[i] = en.px[i] = p.x - 225 + (k % 6) * 90;
      en.y[i] = en.py[i] = p.y - 100 + Math.floor(k / 6) * 100;
      en.hp[i] = en.maxHp[i] = 1000;
      en.radius[i] = def.radius;
      en.facing[i] = 0;
    });
    stage!.setDebug({ hitboxes: true });
    stage!.render(s.sim, 1);
    await shot(s.canvas, `nucleos-cuerpo-${w}`);
    // Every Núcleo drawn bigger than its 40×40 canvas, so its drawing reaches its body's circle (boss-scale.ts).
    const zoom = stage!.camera()!.zoom;
    const bosses = stage!.app.stage.getChildByLabel('world')!.getChildByLabel('enemies')!.children.filter((c) => c.visible && c.scale.x > 1.2);
    expect(bosses.length).toBeGreaterThanOrEqual(DEFAULT_CONTENT.bosses.length);
    // The widest side lands on whole screen pixels at this zoom.
    for (const b of bosses) {
      const side = Math.max(b.width, b.height) * zoom;
      expect(side).toBeGreaterThan(40 * zoom);
    }
  }, 120_000);
}
