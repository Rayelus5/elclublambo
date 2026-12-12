import { type Content, createSim, DEFAULT_CONTENT, DEFAULT_COOP_RULES, IDLE, type Sim, spawnBoss, spawnEnemy, step, ticks } from '@galaxy/sim';
import { RenderTexture } from 'pixi.js';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { createStage, type Stage } from '../../src/arena/stage/stage';
import { deathFrame, type DeathVariant } from '../../src/arena/stage/probe-death';

// The probe's death in a real browser (the owner's storyboard, 2026-12-12; probe-death.ts): the blow, the charge into
// black and white with the probe the only light, the flash, the burst with its loot, the mosaic into black; the group's
// short fall that leaves the probe down; reduced motion. With VITE_ARENA_SHOTS=1 it saves screenshots of each phase;
// with VITE_DEATH_VIDEO=1 it saves every frame at 30 fps (1280×720) for the owner's video.

const SHOTS = !!import.meta.env['VITE_ARENA_SHOTS'];
const VIDEO = !!import.meta.env['VITE_DEATH_VIDEO'];
let stage: Stage | null = null;
afterEach(() => {
  stage?.destroy();
  stage = null;
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

/** A cheap canvas for the CI's software WebGL, the full 1280×720 for shots and the video. */
const CANVAS = SHOTS || VIDEO ? { w: 1280, h: 720 } : { w: 640, h: 360 };
const breathe = () => new Promise<void>((r) => setTimeout(r, 16));

/** The canvas's pixels (a copy through a 2D canvas). */
function pixels(canvas: HTMLCanvasElement): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height).data;
}

/** Mean and brightest luma (0–255) of the whole canvas, on a sparse sample, and the brightest near its centre. */
function light(canvas: HTMLCanvasElement): { mean: number; centre: number } {
  const d = pixels(canvas);
  const { width: w, height: h } = canvas;
  const luma = (i: number) => 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 4 * 31) {
    sum += luma(i);
    n++;
  }
  let centre = 0;
  for (let y = Math.floor(h / 2 - h / 8); y < h / 2 + h / 8; y++) {
    for (let x = Math.floor(w / 2 - w / 8); x < w / 2 + w / 8; x++) centre = Math.max(centre, luma((y * w + x) * 4));
  }
  return { mean: sum / n, centre };
}

/** How long, on average, a run of equal pixels lasts along the middle row: big squares make long runs. */
function runLength(canvas: HTMLCanvasElement): number {
  const d = pixels(canvas);
  const { width: w, height: h } = canvas;
  const row = Math.floor(h / 2) * w * 4;
  let runs = 1;
  for (let x = 1; x < w; x++) {
    const a = row + (x - 1) * 4;
    const b = row + x * 4;
    if (d[a] !== d[b] || d[a + 1] !== d[b + 1] || d[a + 2] !== d[b + 2]) runs++;
  }
  return w / runs;
}

/** A run with a crowd around the probe and loot in the layer, and a stage on its canvas whose clock we move. */
async function scene(opts: { coop?: boolean; reduced?: boolean; size?: { w: number; h: number } } = {}): Promise<{ sim: Sim; canvas: HTMLCanvasElement; frame: (ticks?: number) => void; content: Content }> {
  const size = opts.size ?? CANVAS;
  await page.viewport(Math.max(1280, size.w), Math.max(720, size.h));
  document.body.style.margin = '0';
  const content = structuredClone(DEFAULT_CONTENT);
  content.sectors[0]!.layerSeconds = 600;
  const probes = (opts.coop ? [0, 1] : [0]).map(() => ({ probe: 'lumen', relics: [] }));
  const sim = createSim({ seed: '9', content, sector: 'outer-nebula', probes, ...(opts.coop ? { coop: structuredClone(DEFAULT_COOP_RULES) } : {}) });
  for (const p of sim.probes) {
    p.hp = p.stats.maxHp = 1e9;
    p.weapons = [];
  }
  const me = sim.probes[0]!;
  if (opts.coop) {
    sim.probes[1]!.x = sim.probes[1]!.px = me.x + 70;
    sim.probes[1]!.y = sim.probes[1]!.py = me.y + 20;
  }
  const mite = content.enemies.find((e) => e.id === 'mite') ?? content.enemies[0]!;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    spawnEnemy(sim, mite, me.x + Math.cos(a) * (110 + (k % 4) * 45), me.y + Math.sin(a) * (80 + (k % 3) * 40));
  }
  sim.loot[0]!.coins = 420;
  sim.loot[0]!.dust = 90;
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  document.body.appendChild(canvas);
  let now = performance.now();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  stage = await createStage(canvas, content, { reduced: !!opts.reduced, vision: 0, probe: 0, seed: '9', preserve: true, deathFx: true, ...(opts.coop ? { me: 0, names: ['yo', 'orion'] } : {}) });
  stage.resize(size.w, size.h);
  const frame = (ticks = 1) => {
    now += (1000 / 60) * ticks;
    stage!.render(sim, 1);
  };
  for (let t = 0; t < 30; t++) {
    step(sim, [...sim.probes.map(() => IDLE)]);
    stage.feed(sim.events, sim.tick);
    if (t % 3 === 2) frame(3);
  }
  frame();
  return { sim, canvas, frame, content };
}

/** Moves the death on by real time (two ticks a drawing: 30 fps), from `from` to `to` seconds; saves frames for the video. */
async function play(frame: (ticks?: number) => void, from: number, to: number, video?: { name: string; at: { n: number } }): Promise<number> {
  let t = from;
  while (t + 1e-9 < to) {
    frame(2);
    t += 2 / 60;
    if (video && VIDEO) await page.screenshot({ path: `__shots__/death-video/${video.name}/${String(++video.at.n).padStart(4, '0')}.png`, element: document.querySelector('canvas')! });
    else await breathe();
  }
  return t;
}

const shoot = async (canvas: HTMLCanvasElement, name: string) => {
  if (SHOTS) await page.screenshot({ path: `__shots__/${name}.png`, element: canvas });
};

/** A probe falls in a group as the sim does (systems/coop.ts downProbe): down, waiting; the run ends with the last. */
function downProbe(sim: Sim, p: Sim['probes'][number]): void {
  p.hp = 0;
  p.alive = false;
  p.life = 'down';
  p.downT = ticks(sim.coop!.downSeconds);
  p.reviveT = 0;
  sim.events.push({ t: 'probeDown', probe: p.index });
  if (!sim.probes.some((q) => q.life === 'up')) sim.status = 'dead';
}

/** Kills my probe in a solo run as the sim does (the run ends there). */
function dieSolo(sim: Sim): void {
  const p = sim.probes[0]!;
  p.hp = 0;
  p.alive = false;
  sim.status = 'dead';
}

test('en solitario: golpe, carga en blanco y negro, destello, estallido y mosaico hasta negro', async () => {
  const { sim, canvas, frame } = await scene();
  const before = light(canvas);
  dieSolo(sim);
  const end = stage!.die('solo');
  expect(end).toBeCloseTo(4.8, 1);
  let t = await play(frame, 0, 0.1);
  await shoot(canvas, 'muerte-golpe');
  expect(stage!.skipDeath()).toBeNull();
  t = await play(frame, t, 1.9);
  await shoot(canvas, 'muerte-carga');
  // The world gone dark, the probe still the brightest thing on screen.
  const charge = light(canvas);
  expect(charge.mean).toBeLessThan(Math.min(40, before.mean));
  expect(charge.centre).toBeGreaterThan(220);
  t = await play(frame, t, 2.25);
  await shoot(canvas, 'muerte-destello');
  expect(light(canvas).mean).toBeGreaterThan(150);
  t = await play(frame, t, 3.1);
  await shoot(canvas, 'muerte-estallido');
  // The colours are back (the void, the crowd, the loot on the ground).
  expect(light(canvas).mean).toBeGreaterThan(charge.mean);
  const sharp = runLength(canvas);
  t = await play(frame, t, 4.1);
  await shoot(canvas, 'muerte-mosaico');
  // Big squares before the black: runs of equal pixels several times longer than the scene's own.
  expect(runLength(canvas)).toBeGreaterThan(Math.max(8, sharp * 2.5));
  await play(frame, t, end + 0.05);
  await shoot(canvas, 'muerte-fin');
  expect(light(canvas).mean).toBeLessThan(6);
}, 120_000);

/** Where the world sits each drawing while the camera holds still without a shake (fully on the probe, or not zoomed), from `from` to `to` s. */
async function steadyAt(frame: (ticks?: number) => void, from: number, to: number, reduced: boolean): Promise<Set<string>> {
  const world = stage!.app.stage.getChildByLabel('world')!;
  const seen = new Set<string>();
  let t = await play(frame, 0, from);
  while (t < to) {
    t = await play(frame, t, t + 2 / 60);
    const zoom = deathFrame(t, 'solo', reduced).zoom;
    if (zoom >= 1.45 || zoom === 1) seen.add(`${world.position.x},${world.position.y}`);
  }
  return seen;
}

test('el estallido sacude la cámara aunque esté encima de la sonda, y con movimiento reducido no', async () => {
  const { sim, frame } = await scene();
  dieSolo(sim);
  stage!.die('solo');
  expect((await steadyAt(frame, 2.0, 2.45, false)).size).toBeGreaterThan(2);
  stage!.destroy();
  stage = null;
  document.body.innerHTML = '';
  const calm = await scene({ reduced: true });
  dieSolo(calm.sim);
  stage!.die('solo');
  expect((await steadyAt(calm.frame, 0.2, 1.2, true)).size).toBeLessThanOrEqual(1);
}, 60_000);

test('si el mundo acaba mientras se pone al día, la muerte sale donde está la sonda, no donde se dibujó la última vez', async () => {
  const { sim, frame } = await scene();
  const p = sim.probes[0]!;
  // A catch-up: many steps with no drawing in between, and the probe far from where it was last drawn.
  p.x += 150;
  p.px = p.x;
  sim.tick += 60;
  dieSolo(sim);
  stage!.die('solo', sim);
  await play(frame, 0, 1.6);
  const v = stage!.view()!;
  // Fully leaned in, the dying probe sits at the middle of the screen.
  expect(Math.abs((v.w / 2 - v.posX) / v.zoom - p.x)).toBeLessThan(8);
}, 60_000);

test('saltar solo vale desde el destello, y entonces va directo al mosaico', async () => {
  const { sim, frame } = await scene();
  dieSolo(sim);
  const end = stage!.die('solo');
  const t = await play(frame, 0, 1.5);
  expect(stage!.skipDeath()).toBeNull();
  await play(frame, t, 2.3);
  const left = stage!.skipDeath();
  expect(left).not.toBeNull();
  expect(left!).toBeLessThan(end - 2.3);
  expect(left!).toBeCloseTo(4.8 - 3.4, 1);
}, 60_000);

test('con movimiento reducido es más corta, sin mosaico, y también acaba en negro', async () => {
  const { sim, canvas, frame } = await scene({ reduced: true });
  dieSolo(sim);
  const end = stage!.die('solo');
  expect(end).toBeLessThanOrEqual(2.4);
  let t = await play(frame, 0, 1.15);
  // A soft flash: the screen never goes white.
  expect(light(canvas).mean).toBeLessThan(150);
  t = await play(frame, t, 1.9);
  expect(runLength(canvas)).toBeLessThan(5);
  await play(frame, t, end + 0.05);
  expect(light(canvas).mean).toBeLessThan(6);
}, 60_000);

test('en grupo, caer es corto y la sonda se queda en el suelo esperando a que la revivan', async () => {
  const { sim, canvas, frame } = await scene({ coop: true });
  downProbe(sim, sim.probes[0]!);
  stage!.feed(sim.events, sim.tick);
  expect(sim.status).toBe('running');
  const end = stage!.die('fall');
  expect(end).toBeLessThanOrEqual(2.2);
  const t = await play(frame, 0, 0.6);
  await shoot(canvas, 'muerte-grupo-caida');
  await play(frame, t, end + 0.1);
  await shoot(canvas, 'muerte-grupo-suelo');
  const world = stage!.app.stage.getChildByLabel('world')!;
  const probes = world.getChildByLabel('probes')!;
  // My probe drawn down by the stage again (its fallen look), and nothing of the death left over it.
  const mine = probes.children.find((c) => c.visible && Math.abs(c.x - Math.round(sim.probes[0]!.x)) < 1 && Math.abs(c.y - Math.round(sim.probes[0]!.y)) < 1);
  expect(mine).toBeDefined();
  expect((mine as { tint: number }).tint).toBe(0x8890c4);
  expect(stage!.app.stage.getChildByLabel('probeDeath')!.visible).toBe(false);
  expect(light(canvas).mean).toBeGreaterThan(6);
}, 60_000);

// Plan «pulir los detalles» (2026-12-12): what the death still did wrong around it.

test('cuando el color empieza a apagarse, la luz de la tormenta de un Núcleo no da un salto', async () => {
  const { sim, canvas, frame } = await scene();
  const world = stage!.app.stage.getChildByLabel('world')!;
  // A Core near: its storm lights the screen's edges with light that adds up (the sky layer).
  spawnBoss(sim);
  for (let k = 0; k < 40; k++) {
    step(sim, [...sim.probes.map(() => IDLE)]);
    stage!.feed(sim.events, sim.tick);
    frame(3);
  }
  dieSolo(sim);
  stage!.die('solo');
  let before = light(canvas).mean;
  const jumps: number[] = [];
  const steps: number[] = [];
  for (let k = 0; k < 90 && jumps.length === 0; k++) {
    const was = (world.filters ?? []).length > 0;
    frame(1);
    await breathe();
    const mean = light(canvas).mean;
    if (!was && (world.filters ?? []).length > 0) jumps.push(Math.abs(mean - before));
    else steps.push(Math.abs(mean - before));
    before = mean;
  }
  expect(jumps).toHaveLength(1);
  // No bigger than the frames before it change by themselves.
  expect(jumps[0]!).toBeLessThan(Math.max(1.5, 2 * Math.max(...steps)));
}, 60_000);

test('cambiar a movimiento reducido a media muerte no la acorta: aún se puede saltar', async () => {
  const { sim, frame } = await scene();
  dieSolo(sim);
  const end = stage!.die('solo');
  await play(frame, 0, 3.0);
  stage!.setReduced(true);
  frame();
  const left = stage!.skipDeath();
  expect(left).not.toBeNull();
  expect(left!).toBeCloseTo(end - 3.4, 1);
}, 60_000);

test('con fotogramas lentos la muerte acaba a su hora, como el reloj de la pantalla', async () => {
  const { sim, canvas, frame } = await scene();
  dieSolo(sim);
  const end = stage!.die('solo');
  // A quarter of a second a drawing (a slow machine): the screen's timer brings the results at `end` all the same.
  for (let t = 0; t < end + 0.05; t += 0.25) {
    frame(15);
    await breathe();
  }
  expect(light(canvas).mean).toBeLessThan(6);
}, 60_000);

test('en grupo, al caer, las flechas de los compañeros fuera de pantalla se quedan en su sitio', async () => {
  const { sim, frame } = await scene({ coop: true });
  const mate = sim.probes[1]!;
  mate.x = mate.px = sim.probes[0]!.x + 2000;
  frame();
  frame();
  const arrows = stage!.app.stage.getChildByLabel('mateArrows', true)!;
  const was = arrows.getBounds();
  expect(was.width).toBeGreaterThan(0);
  downProbe(sim, sim.probes[0]!);
  stage!.feed(sim.events, sim.tick);
  stage!.die('fall');
  await play(frame, 0, 0.6);
  const now = arrows.getBounds();
  expect(Math.abs(now.x - was.x)).toBeLessThan(2);
  expect(Math.abs(now.y - was.y)).toBeLessThan(2);
  expect(Math.abs(now.width - was.width)).toBeLessThan(2);
}, 60_000);

test('si me reviven a media caída, la caída se acaba y mi sonda vuelve a verse en pie', async () => {
  const { sim, frame } = await scene({ coop: true });
  const me = sim.probes[0]!;
  downProbe(sim, me);
  stage!.feed(sim.events, sim.tick);
  stage!.die('fall');
  await play(frame, 0, 1.0);
  me.alive = true;
  me.life = 'up';
  me.hp = 1e9;
  frame();
  expect(stage!.app.stage.getChildByLabel('probeDeath')!.visible).toBe(false);
  const probes = stage!.app.stage.getChildByLabel('world')!.getChildByLabel('probes')!;
  const mine = probes.children.find((c) => c.visible && Math.abs(c.x - Math.round(me.x)) < 1 && Math.abs(c.y - Math.round(me.y)) < 1);
  expect(mine).toBeDefined();
  expect((mine as { tint: number }).tint).not.toBe(0x8890c4);
  expect(stage!.skipDeath()).toBeNull();
}, 60_000);

test('a los cuatro anchos: la carga y el estallido (capturas)', async () => {
  if (!SHOTS) return;
  for (const size of [
    { w: 1280, h: 720 },
    { w: 1600, h: 900 },
    { w: 1920, h: 1080 },
    { w: 2560, h: 1440 },
  ]) {
    const { sim, canvas, frame } = await scene({ size });
    dieSolo(sim);
    stage!.die('solo');
    const t = await play(frame, 0, 1.9);
    await shoot(canvas, `muerte-carga-${size.w}`);
    await play(frame, t, 2.5);
    await shoot(canvas, `muerte-estallido-${size.w}`);
    stage!.destroy();
    stage = null;
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  }
}, 300_000);

test('si no se pueden preparar los filtros de la muerte, la escena se crea igual', async () => {
  vi.spyOn(RenderTexture, 'create').mockImplementation(() => {
    throw new Error('context lost');
  });
  const { sim, canvas, frame } = await scene();
  vi.mocked(RenderTexture.create).mockRestore();
  dieSolo(sim);
  const end = stage!.die('solo');
  await play(frame, 0, end + 0.05);
  expect(light(canvas).mean).toBeLessThan(6);
}, 60_000);

test('en grupo, la caída con un compañero lejos: su flecha en el borde (capturas)', async () => {
  if (!SHOTS) return;
  for (const size of [
    { w: 1280, h: 720 },
    { w: 1920, h: 1080 },
  ]) {
    const { sim, canvas, frame } = await scene({ coop: true, size });
    const mate = sim.probes[1]!;
    mate.x = mate.px = sim.probes[0]!.x + 2000;
    mate.y = mate.py = sim.probes[0]!.y - 400;
    frame();
    downProbe(sim, sim.probes[0]!);
    stage!.feed(sim.events, sim.tick);
    stage!.die('fall');
    await play(frame, 0, 0.6);
    await shoot(canvas, `caida-flecha-${size.w}`);
    stage!.destroy();
    stage = null;
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  }
}, 300_000);

test('vídeo para el propietario: solitario, caída en grupo, final del grupo y movimiento reducido', async () => {
  if (!VIDEO) return;
  const parts: { name: string; coop?: boolean; reduced?: boolean; variant: DeathVariant }[] = [
    { name: '1-solitario', variant: 'solo' },
    { name: '2-grupo-caida', coop: true, variant: 'fall' },
    { name: '3-grupo-final', coop: true, variant: 'wipe' },
    { name: '4-reducido', reduced: true, variant: 'solo' },
  ];
  for (const part of parts) {
    const { sim, frame } = await scene(part);
    const at = { n: 0 };
    // Half a second of the run before it, as it was.
    await play(frame, 0, 0.5, { name: part.name, at });
    if (part.variant === 'solo') dieSolo(sim);
    else {
      downProbe(sim, sim.probes[0]!);
      if (part.variant === 'wipe') {
        // The fall first, as it plays in a group, then the rest of the group down.
        const fall = stage!.die('fall');
        await play(frame, 0, fall + 0.6, { name: part.name, at });
        downProbe(sim, sim.probes[1]!);
      }
    }
    const end = stage!.die(part.variant);
    await play(frame, 0, end + 0.4, { name: part.name, at });
    stage!.destroy();
    stage = null;
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  }
}, 1_800_000);
