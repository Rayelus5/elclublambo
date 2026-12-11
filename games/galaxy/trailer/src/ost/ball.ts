// STUB (agent A replaces it): the galaxy mirror ball and its specks.
import type { Art } from './art';
import { BALL } from './layout';
import { type Env, P } from './loop';
import { both, disc, type Draw } from './px';

export function drawBall(d: Draw, _e: Env, _art: Art) {
  both(d, (c) => disc(c, BALL.x, BALL.y, BALL.r, P.uvSoft));
}
