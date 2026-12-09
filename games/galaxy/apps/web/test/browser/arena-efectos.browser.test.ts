import { AREA, botInput, botPick, createSim, DEFAULT_CONTENT, IDLE, SHOT, type Sim, spawnEnemy, step } from '@galaxy/sim';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { createStage, type Stage } from '../../src/arena/stage/stage';
import { distinctColours, mount, pixels } from './arena-boot';

// The arena's powers in a real browser (WebGL via SwiftShader), apart from arena.browser.test.ts since beta 1.2, M2 (it
// took six minutes on one CI shard): a mythic's singularity, a relic's anomaly, the beams' ends and the chain's hops.
// Vitest shards by the hash of each file's path: this name keeps it on the shard of arena.browser.test.ts, the
// inspector and the hangar, WebGL pages like it, where the two halves run side by side. Beside lighter pages its
// software WebGL starved them (trades timed out its clicks, pins took six minutes).
// With VITE_ARENA_SHOTS=1 it saves screenshots for review.

let stage: Stage | null = null;
afterEach(() => {
  stage?.destroy();
  stage = null;
  document.body.innerHTML = '';
});

// Plan «rareza Mítica» M2: a mythic's own power in the arena. The singularity is a dark core with an iridescent ring
// (the mythic's four tones) and motes spiralling in, drawn under the probes; it collapses in a burst. With reduced
// motion: no motes, a soft ring that stays still, and the burst only fades.
const IRIS_RGB: [number, number, number][] = [
  [0xff, 0x4f, 0xd8],
  [0x6f, 0xe3, 0xff],
  [0xff, 0xc9, 0x4a],
  [0xb3, 0x9d, 0xff],
];
const MYTHIC = {
  id: 'm',
  seed: '1',
  tier: 5,
  level: 1,
  traits: { galaxy_type: 'elliptical', size: 'medium', core: 'bright', star_density: 'normal', palette: 'monochrome', background: 'deep_void', phenomenon: 'none', inclination: 'face_on' },
};

/** A probe with a mythic and a group of fauna to its right: one step opens the singularity on it. */
function withSingularity(): { sim: Sim; hole: number } {
  const sim = createSim({ seed: '20261113', content: DEFAULT_CONTENT, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [MYTHIC] }] });
  step(sim, [IDLE]);
  const p = sim.probes[0]!;
  const mite = DEFAULT_CONTENT.enemies.find((e) => e.id === 'mite')!;
  for (const [dx, dy] of [
    [110, -30],
    [130, 10],
    [95, 35],
    [150, -15],
    [120, 45],
  ] as const)
    spawnEnemy(sim, mite, p.x + dx, p.y + dy);
  step(sim, [IDLE]);
  let hole = -1;
  for (let i = 0; i < sim.areas.top; i++) if (sim.areas.alive[i] && sim.areas.kind[i] === AREA.singularity) hole = i;
  expect(hole).toBeGreaterThanOrEqual(0);
  // The fauna gone (its sprites animate), so only the singularity moves on screen; then most of a second on, open wide.
  for (let i = 0; i < sim.enemies.top; i++) if (sim.enemies.alive[i]) sim.enemies.kill(i);
  for (let t = 0; t < 50; t++) step(sim, [IDLE]);
  expect(sim.areas.alive[hole]).toBe(1);
  return { sim, hole };
}

function visibleParticles(s: Stage): number {
  const layer = s.app.stage.getChildByLabel('world')!.getChildByLabel('particles')!;
  return layer.children.filter((c) => c.visible).length;
}

/**
 * Whether a pixel in one of the mythic's tones (at any brightness from 45 %: a soft ring is one) lies within `half`
 * screen pixels of (cx, cy).
 */
function hasIris(canvas: HTMLCanvasElement, cx: number, cy: number, half: number): boolean {
  const data = pixels(canvas);
  for (let y = Math.max(0, cy - half); y < Math.min(canvas.height, cy + half); y++) {
    for (let x = Math.max(0, cx - half); x < Math.min(canvas.width, cx + half); x++) {
      const i = (y * canvas.width + x) * 4;
      const px = [data[i]!, data[i + 1]!, data[i + 2]!];
      for (const tone of IRIS_RGB) {
        const k = (px[0]! * tone[0] + px[1]! * tone[1] + px[2]! * tone[2]) / (tone[0] ** 2 + tone[1] ** 2 + tone[2] ** 2);
        if (k < 0.45 || k > 1.1) continue;
        if (px.every((v, c) => Math.abs(v - tone[c]! * k) < 28)) return true;
      }
    }
  }
  return false;
}

for (const reduced of [false, true]) {
  test(`la singularidad de una mítica: núcleo oscuro con anillo iridiscente bajo tu sonda${reduced ? ', y con movimiento reducido sin motas y quieta' : ' y motas que caen en espiral'}`, async () => {
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      const { sim, hole } = withSingularity();
      const p = sim.probes[0]!;
      const canvas = await mount(1280, 720);
      stage = await createStage(canvas, DEFAULT_CONTENT, { reduced, vision: 0, probe: 0, seed: '20261113', preserve: true });
      stage.resize(1280, 720);
      /** `n` frames of 1/60 s; with `play`, the run advances a tick in each (the motes only fall while it does). */
      const frames = (n: number, play = false) => {
        for (let k = 0; k < n; k++) {
          if (play) step(sim, [IDLE]);
          now += 1000 / 60;
          stage!.render(sim, 1);
        }
      };
      frames(30, !reduced);
      const world = stage.app.stage.getChildByLabel('world')!;
      // Drawn on the abilities' layers, which lie under the probes (only the foes' bullets go over them).
      const areas = world.getChildByLabel('areas')!.getLocalBounds();
      const hx = sim.areas.x[hole]!;
      const hy = sim.areas.y[hole]!;
      expect(areas.x).toBeLessThanOrEqual(hx);
      expect(areas.x + areas.width).toBeGreaterThanOrEqual(hx);
      expect(areas.y).toBeLessThanOrEqual(hy);
      expect(areas.y + areas.height).toBeGreaterThanOrEqual(hy);
      expect(world.getChildIndex(world.getChildByLabel('probes')!)).toBeGreaterThan(world.getChildIndex(world.getChildByLabel('areas')!));
      // On screen (the camera on the probe, ×2): its ring in the mythic's tones.
      const sx = Math.round(640 + (hx - p.x) * 2);
      const sy = Math.round(360 + (hy - p.y) * 2);
      expect(hasIris(canvas, sx, sy, 40)).toBe(true);
      if (reduced) {
        expect(visibleParticles(stage)).toBe(0);
        // The singularity stays still: the same pixels round it, frame after frame.
        const around = (data: Uint8ClampedArray) => {
          const out: number[] = [];
          for (let y = sy - 60; y < sy + 60; y++) for (let x = sx - 60; x < sx + 60; x++) out.push(data[(y * 1280 + x) * 4]!, data[(y * 1280 + x) * 4 + 1]!, data[(y * 1280 + x) * 4 + 2]!);
          return out;
        };
        const still = around(pixels(canvas));
        frames(10);
        expect(around(pixels(canvas))).toEqual(still);
      } else {
        expect(visibleParticles(stage)).toBeGreaterThan(10);
      }
      if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/arena-singularidad${reduced ? '-reducida' : ''}.png`, element: canvas });
      // Paused (a card to choose): no new motes, and the ones falling are gone within a second (review of PR #180).
      sim.status = 'choosing';
      frames(60);
      expect(visibleParticles(stage)).toBe(0);
      sim.status = 'running';
      // The collapse: a burst in its tones (with reduced motion, only a short fade where it was).
      const before = visibleParticles(stage);
      for (let t = 0; t < 200 && !sim.events.some((e) => e.t === 'singularity' && e.what === 'collapse'); t++) step(sim, [IDLE]);
      stage.feed(sim.events, sim.tick);
      frames(3);
      expect(hasIris(canvas, sx, sy, 160)).toBe(true);
      if (reduced) expect(visibleParticles(stage)).toBe(0);
      else expect(visibleParticles(stage)).toBeGreaterThan(before / 4);
      if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/arena-singularidad-colapso${reduced ? '-reducida' : ''}.png`, element: canvas });
    } finally {
      clock.mockRestore();
    }
  }, 90_000);
}

// The review's captures (plan «rareza Mítica» M2): a run with two mythics and a swarm coming in, mid-pull, at 1280 and
// 1920. Only the last seconds before the capture are drawn (the software WebGL of CI is slow at 1920).
for (const [w, h] of [
  [1280, 720],
  [1920, 1080],
] as const) {
  test(`una partida con míticas a ${w}: la singularidad tirando de la fauna`, async () => {
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      const spiral = { ...MYTHIC, id: 'n', traits: { ...MYTHIC.traits, galaxy_type: 'spiral', arms: '3', palette: 'solar_gold' } };
      const sim = createSim({ seed: '2026111302', content: DEFAULT_CONTENT, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [MYTHIC, spiral] }] });
      const p = sim.probes[0]!;
      p.hp = 1e9;
      const canvas = await mount(w, h);
      stage = await createStage(canvas, DEFAULT_CONTENT, { reduced: false, vision: 0, probe: 0, seed: '2026111302', preserve: true });
      stage.resize(w, h);
      const play = () => {
        if (sim.status === 'choosing') step(sim, [{ mx: 0, my: 0, aim: -1, pick: botPick(p.offer!) }]);
        else step(sim, [botInput(sim, 0, 99)]);
        stage!.feed(sim.events, sim.tick);
      };
      while (sim.tick < 30 * 60) play();
      // A swarm off to the right, sturdy enough to be pulled in before it dies.
      const mite = DEFAULT_CONTENT.enemies.find((e) => e.id === 'mite')!;
      for (let k = 0; k < 28; k++) {
        const e = spawnEnemy(sim, mite, p.x + 110 + (k % 7) * 16, p.y - 50 + Math.floor(k / 7) * 26);
        sim.enemies.hp[e] = sim.enemies.maxHp[e] = 600;
      }
      let opened = -1;
      let shot = false;
      for (let t = 0; t < 30 * 60 && !shot; t++) {
        play();
        const open = sim.events.find((e) => e.t === 'singularity' && e.what === 'open');
        if (open && open.t === 'singularity' && Math.abs(open.x - p.x) < 260 && Math.abs(open.y - p.y) < 140) opened = sim.tick;
        if (opened > 0 && sim.tick >= opened + 30) {
          now += 1000 / 60;
          stage.render(sim, 1);
        }
        if (opened > 0 && sim.tick === opened + 75) {
          expect(visibleParticles(stage)).toBeGreaterThan(10);
          expect(distinctColours(canvas)).toBeGreaterThan(12);
          if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/arena-singularidad-partida-${w}.png`, element: canvas });
          shot = true;
        }
      }
      expect(shot).toBe(true);
    } finally {
      clock.mockRestore();
    }
  }, 180_000);
}

// A relic's anomaly (the owner: «parece más un bug del juego que algo intencionado»): it now glitches on purpose. Thrown
// aside, the probe leaves red and cyan copies, a broken line of static and a tear behind, glides (the camera with it,
// never a jump) and tunes in; a freeze closes a ring of static; a strike throws broken bolts. With reduced motion: still
// outlines, no glide.
const ANOMALY = { ...MYTHIC, id: 'a', tier: 2, traits: { ...MYTHIC.traits, phenomenon: 'anomaly' } };
const OUTCOME = { blink: 0, freeze: 1, strike: 2 } as const;

function withAnomaly(what: keyof typeof OUTCOME): { sim: Sim; event: Extract<Sim['events'][number], { t: 'anomaly' }> } {
  const sim = createSim({ seed: '20261113', content: DEFAULT_CONTENT, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [ANOMALY] }] });
  const p = sim.probes[0]!;
  const mite = DEFAULT_CONTENT.enemies.find((e) => e.id === 'mite')!;
  for (const [dx, dy] of [
    [40, 10],
    [90, -60],
    [-70, 80],
    [120, 70],
  ] as const) {
    const e = spawnEnemy(sim, mite, p.x + dx, p.y + dy);
    sim.enemies.hp[e] = sim.enemies.maxHp[e] = 5000;
  }
  let k = 0;
  sim.rng.relic.int = (n: number) => (k++ === 0 ? OUTCOME[what] : n - 1);
  step(sim, [IDLE]);
  const event = sim.events.find((e) => e.t === 'anomaly');
  expect(event?.t).toBe('anomaly');
  return { sim, event: event as Extract<Sim['events'][number], { t: 'anomaly' }> };
}

for (const reduced of [false, true]) {
  test(`la anomalía se ve como un fallo a propósito: salto, congelación y descarga${reduced ? ', quietos con movimiento reducido' : ''}`, async () => {
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      for (const what of ['blink', 'freeze', 'strike'] as const) {
        const { sim, event } = withAnomaly(what);
        document.body.innerHTML = '';
        const canvas = await mount(1280, 720);
        stage?.destroy();
        stage = await createStage(canvas, DEFAULT_CONTENT, { reduced, vision: 0, probe: 0, seed: '20261113', preserve: true });
        stage.resize(1280, 720);
        const world = stage.app.stage.getChildByLabel('world')!;
        const layer = world.getChildByLabel('anomaly')!;
        expect(world.getChildIndex(world.getChildByLabel('probes')!)).toBeGreaterThan(world.getChildIndex(layer));
        const frames = (n: number) => {
          for (let f = 0; f < n; f++) {
            now += 1000 / 60;
            stage!.render(sim, 1);
          }
        };
        stage.feed(sim.events, sim.tick);
        frames(1);
        if (what === 'blink') {
          // The camera glides with the probe: on the first frame it is still on its way (at once with reduced motion).
          const cam = stage.camera()!;
          if (reduced) expect(cam.x).toBeCloseTo(event.tx, 0);
          else expect(Math.abs(cam.x - event.tx)).toBeGreaterThan(5);
        }
        frames(4);
        const box = layer.getLocalBounds();
        expect(box.width).toBeGreaterThan(4);
        if (what === 'strike') expect(box.width).toBeGreaterThan(30);
        if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/arena-anomalia-${what}${reduced ? '-reducida' : ''}.png`, element: canvas });
        // Over within half a second: nothing left of it.
        frames(30);
        expect(layer.getLocalBounds().width).toBe(0);
        expect(stage.camera()!.x).toBeCloseTo(sim.probes[0]!.x, 0);
      }
    } finally {
      clock.mockRestore();
    }
  }, 90_000);
}

// «Rayos que se ven» (2026-11-28, the owner: «el final de dicho láser … que no se sienta algo tan sólido»; «los poderes
// que hacen saltar entre enemigos … que se note que realmente funciona»). A quiet field (nothing spawns, nothing moves),
// so what is measured is the weapon alone.
function quietContent() {
  const c = structuredClone(DEFAULT_CONTENT);
  for (const s of c.sectors) {
    s.spawns = s.spawns.map((sp) => ({ ...sp, from: 1_000_000 }));
    s.waves = [];
    s.density = { ...s.density, base: 0, perMinute: 0, max: 0 };
  }
  for (const e of c.enemies) e.speed = 0;
  c.props = { ...c.props, perChunk: 0 };
  c.satellites = { ...c.satellites, chances: [] };
  c.events = { ...c.events, slots: [] };
  return c;
}

/** The mean light (r + g + b) of a (2·r+1)² window of the canvas around a screen point. */
function lightAt(px: Uint8ClampedArray, width: number, x: number, y: number, r = 2): number {
  let sum = 0;
  let n = 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const i = ((Math.round(y) + dy) * width + Math.round(x) + dx) * 4;
      sum += px[i]! + px[i + 1]! + px[i + 2]!;
      n++;
    }
  }
  return sum / n;
}

/** Where a world point is on the screen (the stage's camera, no shake). */
function onScreen(stage: Stage, height: number, x: number, y: number): { x: number; y: number } {
  const c = stage.camera()!;
  return { x: Math.round(c.bars + (c.worldW * c.zoom) / 2) + (x - c.x) * c.zoom, y: Math.round(height / 2) + (y - c.y) * c.zoom };
}

const STEP = (Math.PI * 2) / 4096;

for (const [weapon, kind] of [
  ['beam', SHOT.beam],
  ['lighthouse', SHOT.photon],
] as const) {
  for (const [w, h] of [
    [1280, 720],
    [1920, 1080],
  ] as const) {
    test(`el láser de ${weapon} pierde intensidad a lo largo de su punta, sin un final sólido (${w})`, async () => {
      let now = 0;
      const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
      try {
        const content = quietContent();
        const sim = createSim({ seed: '5', content, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] });
        const p = sim.probes[0]!;
        p.hp = 1e9;
        p.weapons = [{ id: weapon, level: 5, t: 0 }];
        const e = spawnEnemy(sim, content.enemies.find((x) => x.id === 'mite')!, 22, 0);
        sim.enemies.hp[e] = sim.enemies.maxHp[e] = 1e9;
        const canvas = await mount(w, h);
        stage = await createStage(canvas, content, { reduced: false, vision: 0, probe: 0, seed: '5', preserve: true });
        stage.resize(w, h);
        let ray = -1;
        let lit = 0;
        for (let t = 0; t < 240 && lit < 20; t++) {
          step(sim, [IDLE]);
          stage.feed(sim.events, sim.tick);
          now += 1000 / 60;
          stage.render(sim, 1);
          ray = -1;
          for (let i = 0; i < sim.shots.top; i++) if (sim.shots.alive[i] && sim.shots.kind[i] === kind) ray = i;
          // Long enough lit (it lights up over 80 ms), and far from its end (it dims over its last ticks).
          lit = ray >= 0 && (kind === SHOT.photon || sim.shots.ttl[ray]! > 20) ? lit + 1 : 0;
        }
        expect(ray).toBeGreaterThanOrEqual(0);
        const s = sim.shots;
        const a = (kind === SHOT.photon ? s.reach[ray]! : s.angle[ray]!) * STEP;
        const reach = kind === SHOT.photon ? Math.hypot(s.tx[ray]! - s.x[ray]!, s.ty[ray]! - s.y[ray]!) : s.reach[ray]!;
        const px = pixels(canvas);
        const along = (f: number) => {
          const at = onScreen(stage!, h, s.x[ray]! + Math.cos(a) * reach * f, s.y[ray]! + Math.sin(a) * reach * f);
          return lightAt(px, w, at.x, at.y);
        };
        const body = (along(0.45) + along(0.55)) / 2;
        const tip = along(0.97);
        const past = along(1.04);
        expect(body).toBeGreaterThan(120);
        expect(along(0.86)).toBeLessThan(body);
        expect(tip).toBeLessThan(body * 0.55);
        expect(past).toBeLessThan(body * 0.3);
        if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/rayo-${weapon}-${w}.png`, element: canvas });
      } finally {
        clock.mockRestore();
      }
    }, 90_000);
  }
}

for (const reduced of [false, true]) {
  test(`los saltos entre enemigos se ven: un rayo en cada salto y una chispa en cada enemigo${reduced ? ', rectos con movimiento reducido' : ''}`, async () => {
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      const content = quietContent();
      const sim = createSim({ seed: '9', content, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] });
      const p = sim.probes[0]!;
      p.hp = 1e9;
      // Arco voltaico bounces; Tormenta iónica bounces and chains (and shocks); Rayo de iones burns its line and chains.
      p.weapons = [
        { id: 'arc', level: 5, t: 0 },
        { id: 'ion-storm', level: 1, t: 0 },
        { id: 'ion-ray', level: 1, t: 0 },
      ];
      const mite = content.enemies.find((x) => x.id === 'mite')!;
      for (let k = 0; k < 14; k++) {
        const e = spawnEnemy(sim, mite, 40 + (k % 5) * 26, -60 + Math.floor(k / 5) * 52 + (k % 2) * 12);
        sim.enemies.hp[e] = sim.enemies.maxHp[e] = 1e9;
      }
      const canvas = await mount(1280, 720);
      stage = await createStage(canvas, content, { reduced, vision: 0, probe: 0, seed: '9', preserve: true });
      stage.resize(1280, 720);
      const world = stage.app.stage.getChildByLabel('world')!;
      const zaps = world.getChildByLabel('zaps')!;
      const sparks = world.getChildByLabel('sparks')!;
      const frame = () => {
        now += 1000 / 60;
        stage!.render(sim, 1);
      };
      let jumps = 0;
      for (let t = 0; t < 300 && jumps < 6; t++) {
        step(sim, [IDLE]);
        stage.feed(sim.events, sim.tick);
        jumps += sim.events.filter((e) => e.t === 'hit' && e.fx !== undefined).length;
        frame();
      }
      expect(jumps).toBeGreaterThan(0);
      expect(zaps.getLocalBounds().width).toBeGreaterThan(10);
      expect(sparks.children.filter((c) => c.visible).length).toBeGreaterThan(0);
      // A Cortocircuito set off on an enemy, jumping to two more, in the chain's cyan (the stage only reads events).
      const A = { x: p.x - 70, y: p.y - 60 };
      const B = { x: p.x - 20, y: p.y - 90 };
      const C = { x: p.x - 110, y: p.y - 20 };
      const jump = (to: { x: number; y: number }) => ({ t: 'hit' as const, x: to.x, y: to.y, amount: 12, crit: false, element: null, fx: A.x, fy: A.y, fe: 'chain' as const });
      stage.feed([{ t: 'reaction', id: 'short-circuit', x: A.x, y: A.y }, jump(B), jump(C)]);
      // A jump in one tick grows from where it jumped (ZAP_GROW): a few frames and it has reached its enemies.
      for (let f = 0; f < 7; f++) frame();
      const px = pixels(canvas);
      // Somewhere across the middle of each bolt (it bends up to 5 units off the line), a cyan pixel.
      const zoom = stage.camera()!.zoom;
      for (const to of [B, C]) {
        const mid = onScreen(stage, 720, (A.x + to.x) / 2, (A.y + to.y) / 2);
        let cyan = false;
        for (let dy = -6 * zoom; dy <= 6 * zoom && !cyan; dy++) {
          for (let dx = -6 * zoom; dx <= 6 * zoom && !cyan; dx++) {
            const i = ((Math.round(mid.y) + dy) * 1280 + Math.round(mid.x) + dx) * 4;
            if (px[i + 2]! > 170 && px[i + 1]! > 150 && px[i]! < px[i + 1]! - 40) cyan = true;
          }
        }
        expect(cyan).toBe(true);
      }
      if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/saltos${reduced ? '-reducido' : ''}.png`, element: canvas });
      // Gone within two thirds of a second (the bolts stay ~0.4 s, the struck enemies electrified ~0.5 s), nothing left
      // (the arcs in flight removed: they fly tethered).
      for (let i = 0; i < sim.shots.top; i++) if (sim.shots.alive[i]) sim.shots.kill(i);
      for (let f = 0; f < 42; f++) frame();
      expect(zaps.getLocalBounds().width).toBe(0);
      expect(sparks.children.filter((c) => c.visible)).toHaveLength(0);
    } finally {
      clock.mockRestore();
    }
  }, 90_000);
}
