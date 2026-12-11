// The draw order. Each layer paints the picture (`base`) and its own lights (`emit`) for one moment of the arc
// (`env`). Nothing here keeps state between frames: frame f always draws the same picture, and f + 1800 too.

import type { Art } from './art';
import { drawBall } from './ball';
import { drawBooth } from './booth';
import { drawConfetti } from './confetti';
import { drawCrowd, footprints } from './crowd';
import { drawFloor } from './floor';
import { BLEED } from './layout';
import { age, BAR, env, P, SECTION_START, VH, VW } from './loop';
import type { Draw } from './px';
import { drawBeams, drawPools, drawRoom } from './room';

export const LAYERS = ['room', 'floor', 'booth', 'crowd', 'beams', 'ball', 'confetti'] as const;
export type Layer = (typeof LAYERS)[number];

const PUNCH = [2, 2, 1, 1, 0, 0];

/** The camera's punch in whole virtual pixels (down): the drop (bar 8), the drop's other bars, and the landing on frame 0. */
export function cameraKick(f: number): number {
  const drop = age(f, SECTION_START.drop * BAR);
  if (drop < PUNCH.length) return PUNCH[drop]!;
  for (const b of [9, 10, 11]) {
    const a = age(f, b * BAR);
    if (a < 4) return a < 2 ? 1 : 0;
  }
  const land = age(f, 0);
  if (land < PUNCH.length) return Math.min(1, PUNCH[land]!);
  return 0;
}

export function drawScene(d: Draw, frame: number, art: Art, only?: readonly string[]) {
  const e = env(frame);
  const has = (l: Layer) => !only || only.length === 0 || only.includes(l);
  for (const c of [d.base, d.emit]) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.imageSmoothingEnabled = false;
  }
  d.base.fillStyle = P.void;
  d.base.fillRect(0, 0, VW, VH);
  d.emit.clearRect(0, 0, VW, VH);
  const k = cameraKick(e.f);
  if (k > BLEED) throw new Error('camera punch past the bleed');
  d.base.translate(0, k);
  d.emit.translate(0, k);
  const feet = footprints(e);
  if (has('room')) drawRoom(d, e, art);
  if (has('floor')) drawFloor(d, e, art, feet);
  if (has('room')) drawPools(d, e, art);
  if (has('booth')) drawBooth(d, e, art);
  if (has('crowd')) drawCrowd(d, e, art);
  if (has('beams')) drawBeams(d, e, art);
  if (has('ball')) drawBall(d, e, art);
  if (has('confetti')) drawConfetti(d, e, art);
  d.base.setTransform(1, 0, 0, 1, 0, 0);
  d.emit.setTransform(1, 0, 0, 1, 0, 0);
}
