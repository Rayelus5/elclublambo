import { botInput, botPick, createSim, DEFAULT_CONTENT, type Sim, step } from '@galaxy/sim';
import { page } from 'vitest/browser';
import type { Stage } from '../../src/arena/stage/stage';

// What the arena's browser tests share (arena.browser.test.ts and arena-poderes.browser.test.ts, split in beta 1.2, M2 so
// CI's shards share the slow software WebGL): a played run, a canvas on the page, and reading its pixels.

/** A run played by the bot for `ticks`, and a feed of its last events for a stage. */
export function played(ticks: number): { sim: Sim; feed: (s: Stage) => void } {
  const sim = createSim({ seed: '20261107', content: DEFAULT_CONTENT, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] });
  const tail: { ev: Sim['events']; tick: number }[] = [];
  while (sim.tick < ticks && (sim.status === 'running' || sim.status === 'choosing')) {
    const p = sim.probes[0]!;
    if (sim.status === 'choosing') step(sim, [{ mx: 0, my: 0, aim: -1, pick: botPick(p.offer!) }]);
    else step(sim, [botInput(sim, 0, 99)]);
    if (sim.tick > ticks - 20) tail.push({ ev: [...sim.events], tick: sim.tick });
  }
  return { sim, feed: (s) => tail.forEach(({ ev, tick }) => s.feed(ev, tick)) };
}

/** A canvas of `width` × `height` on a page of that size. */
export async function mount(width: number, height: number): Promise<HTMLCanvasElement> {
  await page.viewport(width, height);
  document.body.style.margin = '0';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.display = 'block';
  document.body.appendChild(canvas);
  return canvas;
}

/** How many different colours a sample of the canvas has (a real scene has many, a flat one a few). */
export function distinctColours(canvas: HTMLCanvasElement): number {
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0);
  const data = ctx.getImageData(0, 0, copy.width, copy.height).data;
  const seen = new Set<number>();
  for (let i = 0; i < data.length; i += 4 * 97) seen.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
  return seen.size;
}

/** The canvas's pixels (RGBA), copied through a 2D canvas. */
export function pixels(canvas: HTMLCanvasElement): Uint8ClampedArray {
  const copy = document.createElement('canvas');
  copy.width = canvas.width;
  copy.height = canvas.height;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0);
  return ctx.getImageData(0, 0, copy.width, copy.height).data;
}

/** The share of pixels (one in 7) that changed visibly between two frames, in the first `bytes` (default: all). */
export function changed(a: Uint8ClampedArray, b: Uint8ClampedArray, bytes = a.length): number {
  let n = 0;
  let seen = 0;
  for (let i = 0; i < bytes; i += 4 * 7) {
    seen++;
    if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 12) n++;
  }
  return n / seen;
}
