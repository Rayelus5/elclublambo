// STUB (agent A replaces it): the back wall, the window onto space, the truss, the EQ wall, the pools and the beams.
import type { Art } from './art';
import { EQ, WINDOW } from './layout';
import { type Env, P } from './loop';
import { type Draw, rect } from './px';

export function drawRoom(d: Draw, _e: Env, _art: Art) {
  rect(d.base, -4, -4, 224, 120, P.panel);
  rect(d.base, WINDOW.x0, WINDOW.y0, WINDOW.x1 - WINDOW.x0, WINDOW.y1 - WINDOW.y0, P.void);
  rect(d.base, 8, EQ.y0, 200, EQ.y1 - EQ.y0, P.night);
  rect(d.base, -4, 0, 224, 5, P.steel);
}
export function drawPools(_d: Draw, _e: Env, _art: Art) {}
export function drawBeams(_d: Draw, _e: Env, _art: Art) {}
