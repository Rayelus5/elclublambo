import { BIOMES } from '@galaxy/sim';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { SCENE_SPEC } from '../src/hangar/lobby-scene/art';

// The lobby's per-sector key art (2026-11-28): painted in Aseprite (art/lobby/paint-<bioma>.lua) and exported as
// PNG strips. The panoramas are 960×360 (wider than the 640-wide view, for the parallax and for ultra-wide screens);
// each animated strip has the frames its scene spec plays.

// Vitest runs from games/galaxy (jsdom's import.meta.url is not a file URL).
const dir = (biome: string) => join(process.cwd(), 'apps/web/src/hangar/lobby-art', biome);
/** Width and height from the PNG header. */
const size = (biome: string, name: string) => {
  const b = readFileSync(join(dir(biome), `${name}.png`));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

test('cada bioma con arte tiene su cielo y sus capas de 960×360, y cada tira los fotogramas que anima su escena', () => {
  let painted = 0;
  for (const biome of BIOMES) {
    if (!existsSync(join(dir(biome), 'sky.png'))) continue;
    painted++;
    expect(size(biome, 'sky'), `${biome} sky`).toEqual([960, 360]);
    if (existsSync(join(dir(biome), 'pillars.png'))) expect(size(biome, 'pillars'), `${biome} pillars`).toEqual([960, 360]);
    const spec = SCENE_SPEC[biome];
    for (const [name, frames] of [
      ['landmark', spec.landmark?.frames],
      ['flash', spec.flash?.frames],
      ['rocks', spec.rocks?.frames],
    ] as const) {
      if (!frames) continue;
      const [w = 0, h = 0] = size(biome, name);
      expect(w % frames, `${biome} ${name}: ${w} px en ${frames} fotogramas`).toBe(0);
      expect(h, `${biome} ${name}`).toBeGreaterThan(8);
    }
  }
  // The Nebulosa Exterior is the first sector painted.
  expect(painted).toBeGreaterThanOrEqual(1);
});
