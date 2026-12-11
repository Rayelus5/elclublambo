// Confetti, drawn over everything: two cannons at the floor's front corners fire the game's loot on the drop (frame
// 960) — spinning coins, twinkling dust and a few signal tickets — and a small puff of dust teases them on bar 3's fill.
//
// Each particle flies a closed-form arc with air drag from its launch (`age`), so any frame draws it on its own:
//   v(t) = vt + (v0 - vt) e^(-kt)   ->   p(t) = p0 + vt t + (v0 - vt)(1 - e^(-kt)) / k
// Everything has fallen out of the bottom of the picture well before bar 12 (frame 1440); outside the bursts there
// are no particles at all.

import type { Art, SpriteId } from './art';
import { age, BAR, BEAT, type Env, EIGHTH, P, rand, VH, VW, wave } from './loop';
import { blit, both, type Draw, disc } from './px';

type Bit = 'coin' | 'dust' | 'ticket';

interface Shot {
  /** Launch frame. */
  at: number;
  side: -1 | 1;
  bit: Bit;
  vx: number;
  vy: number;
  /** Drag and terminal fall speed. */
  k: number;
  vt: number;
  /** Flutter: sideways sway in px, and its phase. */
  sway: number;
  swayOff: number;
  /** Spin or twinkle: frames per step, and a start step. */
  rate: number;
  step: number;
}

const DROP = 8 * BAR;
const FILL = 4 * BAR - BEAT;
/** The cannons' mouths, just outside the front corners. */
const MOUTH = { left: { x: -5, y: VH + 2 }, right: { x: VW + 5, y: VH + 2 } } as const;

const SPRITE: Record<Bit, SpriteId> = { coin: 'obj-coin', dust: 'obj-dust', ticket: 'obj-signal-ticket' };
const SIZE: Record<Bit, number> = { coin: 7, dust: 5, ticket: 7 };

function shot(i: number, at: number, bit: Bit, power: number): Shot {
  const r = (salt: number) => rand(i, salt + at);
  const side = i % 2 ? -1 : 1;
  const heavy = bit === 'coin';
  const k = heavy ? 0.04 + 0.01 * r(1) : 0.075 + 0.02 * r(1);
  const vt = heavy ? 2.2 + 0.6 * r(2) : bit === 'dust' ? 0.8 + 0.4 * r(2) : 0.7 + 0.3 * r(2);
  // Up and inwards: the higher ones land further in.
  const vy = -power * (heavy ? 9.5 + 2.2 * r(3) : 11.5 + 3 * r(3));
  // Each side keeps to its own ~85 px, so the booth's column (and PERKINS's face) stays clear.
  const vx = side * power * (heavy ? 1.2 + 2.4 * r(4) : 1.5 + 3.5 * r(4));
  return {
    at: at + Math.floor(r(5) * 9),
    side,
    bit,
    vx,
    vy,
    k,
    vt,
    sway: heavy ? 0 : 2 + 3 * r(6),
    swayOff: Math.floor(r(7) * 60),
    rate: heavy ? 3 + Math.floor(r(8) * 3) : 5 + Math.floor(r(8) * 4),
    step: Math.floor(r(9) * 4),
  };
}

// 26 coins, 20 dust, 6 tickets on the drop; 12 dust on the fill.
const SHOTS: readonly Shot[] = [
  ...Array.from({ length: 52 }, (_, i) => shot(i, DROP, i < 26 ? 'coin' : i < 46 ? 'dust' : 'ticket', 1)),
  ...Array.from({ length: 12 }, (_, i) => shot(100 + i, FILL, 'dust', 0.62)),
];

/** Where a shot is `t` frames after its launch. */
function flight(s: Shot, t: number) {
  const m = s.side === 1 ? MOUTH.left : MOUTH.right;
  const e = 1 - Math.exp(-s.k * t);
  return {
    x: m.x + (s.vx * e) / s.k,
    y: m.y + s.vt * t + ((s.vy - s.vt) * e) / s.k,
  };
}

/** The longest any shot stays in the picture (frames); each burst is drawn only that long after it fires. */
const LIFE = 360;

export interface Piece {
  id: SpriteId;
  frame: number;
  x: number;
  y: number;
  flip: boolean;
  glow: number;
}

/** Every piece of confetti in the picture at this moment (top-left corners, whole pixels). */
export function particles(e: Env): Piece[] {
  const f = e.f;
  const out: Piece[] = [];
  for (const s of SHOTS) {
    const t = age(f, s.at);
    if (t >= LIFE) continue;
    const p = flight(s, t);
    const size = SIZE[s.bit];
    const x = Math.round(p.x + (s.sway ? s.sway * wave(f, 60, s.swayOff) * Math.min(1, t / 40) : 0) - size / 2);
    const y = Math.round(p.y - size / 2);
    if (y > VH + 2 || x < -size || x > VW) continue;
    const step = (s.step + Math.floor(t / s.rate)) % 4;
    // Coins spin (face, edge, the other face, edge); dust twinkles; tickets turn on the eighths.
    if (s.bit === 'coin') out.push({ id: SPRITE.coin, frame: step % 2, x, y, flip: step >= 2, glow: 0.35 });
    else if (s.bit === 'dust') out.push({ id: SPRITE.dust, frame: step % 2, x, y, flip: false, glow: 0.8 });
    else out.push({ id: SPRITE.ticket, frame: step % 2, x, y, flip: Math.floor(t / EIGHTH) % 2 === 1, glow: 0.6 });
  }
  return out;
}

export function drawConfetti(d: Draw, e: Env, art: Art) {
  const f = e.f;
  // The cannons' muzzle flash.
  for (const [start, puff] of [
    [DROP, 10],
    [FILL, 6],
  ] as const) {
    const a = age(f, start);
    if (a >= 6) continue;
    const r = puff * (1 - a / 8);
    const alpha = 0.9 * (1 - a / 6);
    both(d, (c) => {
      disc(c, MOUTH.left.x + 2, MOUTH.left.y, r, P.ink, alpha);
      disc(c, MOUTH.right.x - 2, MOUTH.right.y, r, P.ink, alpha);
    });
  }
  for (const b of particles(e)) both(d, (c) => blit(c, art, b.id, b.frame, b.x, b.y, { flip: b.flip }), b.glow);
}
