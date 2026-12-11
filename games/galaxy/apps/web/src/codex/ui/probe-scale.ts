import { PROBE_ART, SKIN_ART } from '../../arena/sprites/probe-art';
import type { SpriteDef } from '../../arena/sprites/types';

// One scale for every probe in the Códice (beta 1.2, P1): every probe drawing is 24×24, but what is drawn inside differs
// (Chispa 18×18, Cometa 21×12). Fitting each drawing to its box on its own gave those two twice the size of the rest,
// so the cards, the rows, the silhouettes, the skins block and the hero all take one whole scale for every probe and
// skin: the largest at which the biggest of them fits. A bigger probe drawn tomorrow shrinks them all with it instead
// of overflowing its box. The Taller and the hangar draw the whole canvas at one scale, so they already agree.

type Box = { w: number; h: number };

/** The box a drawing's pixels cover across all its frames (art px; its whole canvas when it has none). */
export function visibleBox(def: SpriteDef): Box {
  let x0 = def.w;
  let y0 = def.h;
  let x1 = -1;
  let y1 = -1;
  for (const frame of def.frames)
    frame.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] === '.') continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    });
  return x1 < 0 ? { w: def.w, h: def.h } : { w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

let every: Box | null = null;

/** The widest and the tallest of `defs`' visible boxes (art px); by default every probe's drawing and every skin. */
export function probeBox(defs?: readonly SpriteDef[]): Box {
  if (!defs && every) return every;
  const list = defs ?? [...Object.values(PROBE_ART), ...Object.values(SKIN_ART)];
  const box = list.reduce((b, d) => {
    const v = visibleBox(d);
    return { w: Math.max(b.w, v.w), h: Math.max(b.h, v.h) };
  }, { w: 1, h: 1 });
  if (!defs) every = box;
  return box;
}

/** The one whole scale (at least 1) at which every probe and skin fits `maxW`×`maxH`: the biggest drawing's (`box`). */
export function probeScale(maxW: number, maxH: number, box: Box = probeBox()): number {
  return Math.max(1, Math.floor(Math.min(maxW / box.w, maxH / box.h)));
}
