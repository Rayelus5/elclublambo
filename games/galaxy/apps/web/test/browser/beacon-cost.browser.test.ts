import { createSim, DEFAULT_CONTENT, type Sim, ticks } from '@galaxy/sim';
import { Graphics, Texture } from 'pixi.js';
import { afterEach, expect, test, vi } from 'vitest';
import { type BeaconDrawer, type BeaconFrame, createBeacon } from '../../src/arena/stage/beacon';
import type { Camera } from '../../src/arena/stage/camera';

// Beta 1.2: what the beacon costs a frame, in a real browser (its textures are canvases). Its glows come in steps of
// size and are scaled to the size asked for, so a glow that grows or stretches (the lift-off) builds its steps once;
// its rings that never change are a texture, and its segments are drawn again only when they change, so a frame
// no longer adds some 2,000 texels to a Graphics. Only the drawing's lists are looked at here: beacon.browser.test.ts
// renders it.

const cam: Camera = { zoom: 2, worldW: 640, worldH: 360, bars: 0, x: 0, y: 0 };
let beacon: BeaconDrawer | null = null;
afterEach(() => {
  beacon?.destroy();
  beacon = null;
  vi.restoreAllMocks();
});

function quiet(): Sim {
  const content = structuredClone(DEFAULT_CONTENT);
  for (const s of content.sectors) {
    s.waves = [];
    s.density = { ...s.density, base: 0, perMinute: 0, max: 0 };
    s.layerSeconds = 9999;
  }
  return createSim({ seed: '5', content, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] });
}

/** Opens the beacon 60 units right of the probe, `age` s ago. */
function open(sim: Sim, age: number): void {
  const p = sim.probes[0]!;
  const bc = sim.sector.beacon;
  sim.phase = 'beacon';
  sim.beacon = { x: p.x + 60, y: p.y, t: ticks(bc.seconds) - ticks(age), hold: 0, holdNeeded: ticks(bc.hold), radius: bc.radius };
}

/** Draws `frames` frames at 60 a second from `clock` (s); returns the clock after them. */
function play(sim: Sim, clock: number, frames: number): number {
  let t = clock;
  for (let i = 0; i < frames; i++) {
    t += 1 / 60;
    const f: BeaconFrame = { sim, alpha: 1, cam, clock: t, dt: 1 / 60, live: true, good: 0x45e3a6, danger: 0xff4d6d };
    beacon!.draw(f);
  }
  return t;
}

test('abierta y quieta, la baliza no vuelve a dibujar miles de texels en cada fotograma', () => {
  const sim = quiet();
  beacon = createBeacon(Texture.WHITE, { reduced: false, shake: () => {} });
  open(sim, 5);
  const clock = play(sim, 0, 30);
  const rects = vi.spyOn(Graphics.prototype, 'rect');
  play(sim, clock, 120);
  // The segments turn a texel at a time (a few times a second), the braille cells and the lights change: a few hundred
  // texels a frame at most, never the whole pad.
  expect(rects.mock.calls.length / 120).toBeLessThan(500);
});

test('el brillo que se estira al despegar hace sus texturas una sola vez, no una por fotograma', () => {
  const sim = quiet();
  beacon = createBeacon(Texture.WHITE, { reduced: false, shake: () => {} });
  const canvases = () => made.mock.calls.filter(([tag]) => tag === 'canvas').length;
  const made = vi.spyOn(document, 'createElement');
  let clock = 0;
  for (let run = 0; run < 2; run++) {
    open(sim, 5);
    sim.status = 'running';
    clock = play(sim, clock, 20);
    const before = canvases();
    // Extracted: the column stretches and thins for two seconds, its glows with it, a new size every frame. The first
    // time it builds its sizes' steps (before, about one texture a frame: 134 in these 140); the next time, none.
    sim.status = 'extracted';
    clock = play(sim, clock, 140);
    const built = canvases() - before;
    if (run === 0) expect(built).toBeLessThan(70);
    else expect(built).toBe(0);
    // The next layer's beacon opens somewhere else.
    sim.beacon = null;
    clock = play(sim, clock, 2);
    sim.probes[0]!.x += 400;
  }
});
