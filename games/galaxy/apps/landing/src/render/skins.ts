import { SKIN_ART } from '../../../web/src/arena/sprites/probe-art';
import { pixels } from '../../../web/src/arena/sprites/types';
import { encodePng } from './png';

// The probes' skins for the landing (portada v2, PR 2): the season the server writes shows the skins of its shop at
// /skins/<probe>-<line>.png. Each strip is drawn from the game's own art, its frames side by side, so the landing
// shows what the game shows; scripts/prerender.mjs writes them and scripts/finish.mjs serves them.

/** Every skin's animated strip as a PNG named `<probe>-<line>.png`, drawn from the game's own art. */
export function skinStrips(): { file: string; png: Uint8Array }[] {
  return Object.entries(SKIN_ART).map(([id, def]) => {
    const n = def.frames.length;
    const strip = new Uint8Array(def.w * n * def.h * 4);
    for (let f = 0; f < n; f++) {
      const frame = pixels(def, f);
      for (let y = 0; y < def.h; y++) strip.set(frame.subarray(y * def.w * 4, (y + 1) * def.w * 4), (y * def.w * n + f * def.w) * 4);
    }
    return { file: `${id.replace(/^skin-/, '')}.png`, png: encodePng(def.w * n, def.h, strip) };
  });
}
