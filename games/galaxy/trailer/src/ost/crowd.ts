// STUB (agent C replaces it): the dancers, the conga, the soloist and the two Núcleos.
import type { Art, SpriteId } from './art';
import { type Footprint, GUESTS } from './layout';
import { type Env, hop } from './loop';
import { blitFeet, type Draw } from './px';

const PROBES: SpriteId[] = ['probe-lumen', 'probe-bastion', 'probe-spark', 'probe-sentinel', 'probe-anchor', 'probe-prism', 'probe-comet', 'probe-echo'];

export function footprints(_e: Env): Footprint[] {
  return [];
}

export function drawCrowd(d: Draw, e: Env, art: Art) {
  blitFeet(d.base, art, 'boss-el-coro-abisal', e.beat, GUESTS[0].x, GUESTS[0].feet);
  blitFeet(d.base, art, 'boss-la-onda-portadora', e.beat, GUESTS[1].x, GUESTS[1].feet);
  PROBES.forEach((id, i) => blitFeet(d.base, art, id, Math.floor(e.f / 7.5), 24 + i * 24, 190 - Math.round(6 * hop(e.f, 30, i * 4))));
}
