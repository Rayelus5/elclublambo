// STUB (agent B replaces it): the light-tile dance floor.
import type { Art } from './art';
import { FLOOR, type Footprint, tileQuad } from './layout';
import { type Env, P } from './loop';
import { type Draw, poly } from './px';

export function drawFloor(d: Draw, e: Env, _art: Art, _feet: readonly Footprint[]) {
  for (let row = 0; row < FLOOR.rows.length; row++)
    for (let col = 0; col < FLOOR.cols; col++) poly(d.base, tileQuad(row, col), (row + col + e.beat) % 2 ? P.panel2 : P.uv3);
}
