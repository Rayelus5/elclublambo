// STUB (agent B replaces it): the DJ booth with PERKINS.
import type { Art } from './art';
import { BOOTH, PERKINS } from './layout';
import { type Env, P } from './loop';
import { blit, type Draw, rect } from './px';

export function drawBooth(d: Draw, _e: Env, art: Art) {
  blit(d.base, art, 'perkins', 0, PERKINS.x, PERKINS.y);
  rect(d.base, BOOTH.x0, BOOTH.top, BOOTH.x1 - BOOTH.x0, BOOTH.bottom - BOOTH.top, P.steel);
}
