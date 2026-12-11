// The DJ booth: PERKINS behind a station-steel desk, wearing Nova headphones, with two turntables and a small mixer
// on the desk top, a scope and a Solar LED strip on its front. Only his head (with the headphones) bobs; the desk
// stays still. His face, his arms and the lights follow the arc: idle in the groove, singing in the build, happy
// with his hands up in the drop, thinking at the start of the breakdown.
//
//   y 70-95    PERKINS's head (sprite `perkins`), bobbing 1 px per beat, 2 px on bar downbeats
//   y 96       the desk top's back edge (it hides his stand)
//   y 97-104   the desk top: left deck, mixer, right deck
//   y 105-106  the front rim and its shadow
//   y 107-112  the front panel: vents, the scope
//   y 114-115  the Solar LED strip, chasing on eighths
//   y 117-119  the kick plate

import type { Art } from './art';
import { BOOTH, PERKINS } from './layout';
import { BAR, BEAT, EIGHTH, type Env, kick, lerp, mix, mod, P, rand, wave } from './loop';
import { blit, type Ctx, type Draw, rect } from './px';

const X0 = BOOTH.x0;
const X1 = BOOTH.x1 - 1;
const W = X1 - X0 + 1;
const TOP = BOOTH.top;
/** The booth's mirror line: x and MIRROR - x are symmetric (PERKINS's head is centred on it). */
const MIRROR = X0 + X1;
const DECK_L = 85;
const DECK_R = MIRROR - DECK_L;

const eighthOf = (f: number) => Math.floor(f / EIGHTH);

// ---------------------------------------------------------------------------------------------------------------
// PERKINS: face frame and head-bob.

/** Beats with a blink (frame 1), in the calm parts. */
const BLINKS = [6, 13, 53, 57];

/** 0 idle, 1 blink, 2-4 talking, 5 thinking, 6 happy, 7 antenna off. */
function faceFrame(e: Env): number {
  const inB = e.f % BEAT;
  const n = eighthOf(e.f);
  if (BLINKS.includes(e.beat) && inB >= 18 && inB < 25) return 1;
  switch (e.section) {
    case 'groove':
      // The antenna light blinks on the beats.
      return inB < EIGHTH ? 0 : 7;
    case 'build':
      return [2, 3, 4, 3][n % 4]!;
    case 'drop':
      // Happy, with a shout on the last eighth before every downbeat.
      return e.beatInBar === 3 && inB >= EIGHTH ? 3 : 6;
    case 'breakdown':
      if (e.bar === 12) return 5;
      if (e.bar === 13) return e.beatInBar % 2 === 0 && inB < EIGHTH ? 0 : 7;
      // The riser back into the groove: on the beats, then on every eighth.
      return e.beatInBar < 2 ? (inB < EIGHTH ? 0 : 7) : inB % EIGHTH < 8 ? 0 : 7;
  }
}

/** Pixels down: 1 on every beat, 2 on bar downbeats; half time in the calm of the breakdown. */
function headBob(e: Env): number {
  const inB = e.f % BEAT;
  if (e.section === 'breakdown' && e.bar < 14 && e.beatInBar % 2) return 0;
  if (e.beatInBar === 0) return inB < 8 ? 2 : inB < 16 ? 1 : 0;
  return inB < 12 ? 1 : 0;
}

// The headphones over the head, left half in head pixels (columns -3..15, rows 2..19); the right half mirrors it.
// o outline, h Nova, m Nova 2, d Nova 3 (the cushion against the head).
const PHONES_ROW0 = 2;
const PHONES_COL0 = -3;
const PHONES = [
  '.........oooooooooo',
  '........ohhhhhhhhhh',
  '.......ohmmmmmmmmmm',
  '......ohmm.........',
  '.....ohm...........',
  '....ohm............',
  '...ohm.............',
  '...ohm.............',
  '.oooo..............',
  'ohmmdo.............',
  'ohmmdo.............',
  'ohmmdo.............',
  'ohmmdo.............',
  'ohmmdo.............',
  'ohmmdo.............',
  'ohmmdo.............',
  'ohmmdo.............',
  '.oooo..............',
];
const PHONE_TONE: Record<string, string> = { o: P.lip, h: P.nova, m: P.nova2, d: P.nova3 };

function headphones(c: Ctx, hx: number, hy: number) {
  PHONES.forEach((line, r) => {
    for (let i = 0; i < line.length; i++) {
      const tone = PHONE_TONE[line[i]!];
      if (!tone) continue;
      const col = PHONES_COL0 + i;
      const y = hy + PHONES_ROW0 + r;
      rect(c, hx + col, y, 1, 1, tone);
      rect(c, hx + 31 - col, y, 1, 1, tone);
    }
  });
}

function drawHead(d: Draw, e: Env, art: Art) {
  const hx = PERKINS.x;
  const hy = PERKINS.y + headBob(e);
  const face = faceFrame(e);
  blit(d.base, art, 'perkins', face, hx, hy);
  // The screen's glow and the antenna's light.
  rect(d.emit, hx + 6, hy + 10, 20, 12, P.terminal2, 0.2);
  if (face !== 1 && face !== 7) rect(d.emit, hx + 22, hy, 3, 2, P.nova, 0.9);
  headphones(d.base, hx, hy);
}

// ---------------------------------------------------------------------------------------------------------------
// The desk.

/** The LED strip's cells: 2 px lit, 1 px gap, 23 of them, cell 11 in the middle. */
const LEDS = 23;
const LED_X0 = X0 + 2;

function ledLevel(e: Env, i: number): number {
  const out = Math.abs(i - (LEDS - 1) / 2);
  const n = eighthOf(e.f);
  if (e.dropHit > 0.05) return 1;
  switch (e.section) {
    case 'groove':
      return mod(out - n, 4) === 0 ? 1 : 0;
    case 'build': {
      // The riser fills the gaps in.
      const lit = 1 + Math.floor(3 * e.riser);
      return mod(out - n, 4) < lit ? 1 : 0;
    }
    case 'drop':
      return mod(i + n, 2) === 0 ? 1 : 0.35 + 0.4 * kick(e.f, BEAT, 8);
    case 'breakdown':
      if (e.bar === 14) return mod(out - n, 4) < 1 + Math.floor(3 * e.riser) ? 1 : 0;
      return mod(out - e.beat, 6) === 0 ? 0.7 : 0;
  }
}

function desk(d: Draw, e: Env) {
  const b = d.base;
  // Back edge, top, rim, front, kick plate.
  rect(b, X0 + 1, TOP, W - 2, 1, P.lip);
  rect(b, X0, TOP + 1, W, 8, P.steel);
  rect(b, X0, TOP + 9, W, 1, P.steel3);
  rect(b, X0, TOP + 10, W, 1, P.lip);
  rect(b, X0, TOP + 11, W, 6, P.panel2);
  rect(b, X0, TOP + 17, W, 4, P.lip);
  rect(b, X0, TOP + 21, W, 2, P.steel);
  rect(b, X0, TOP + 23, W, 1, P.lip);
  rect(b, X0, TOP + 1, 1, 23, P.lip);
  rect(b, X1, TOP + 1, 1, 23, P.lip);
  // The rim's light catches the corners.
  rect(b, X0 + 1, TOP + 21, 1, 2, P.steel2);
  rect(b, X1 - 1, TOP + 21, 1, 2, P.steel2);

  // Front panel: two seams, vents on the sides, the scope in the middle.
  const seamL = DECK_L + 12;
  const seamR = MIRROR - seamL;
  rect(b, seamL, TOP + 11, 1, 6, P.lip);
  rect(b, seamR, TOP + 11, 1, 6, P.lip);
  for (const x of [X0 + 5, seamR + 5]) {
    for (const dy of [12, 14]) {
      rect(b, x, TOP + dy, 15, 1, P.lip);
      rect(b, x, TOP + dy + 1, 15, 1, P.steel);
    }
  }
  scope(d, e, seamL + 3, TOP + 11);

  // The LED strip.
  let sum = 0;
  for (let i = 0; i < LEDS; i++) {
    const x = LED_X0 + i * 3;
    const v = ledLevel(e, i);
    sum += v;
    rect(b, x, TOP + 18, 2, 1, mix(mix(P.solar3, P.lip, 0.55), P.solar, v));
    rect(b, x, TOP + 19, 2, 1, mix(mix(P.solar3, P.lip, 0.7), P.solar2, v));
    if (v > 0) rect(d.emit, x, TOP + 18, 2, 2, P.solar, v);
  }
  // Its glow spills onto the floor in front of the booth.
  rect(d.emit, X0 + 2, TOP + 24, W - 4, 2, P.solar2, (0.3 * sum) / LEDS);
}

/** A small green scope in the front panel, its trace swelling on the beats. */
function scope(d: Draw, e: Env, x0: number, y0: number) {
  const w = 16;
  rect(d.base, x0, y0, w, 6, P.lip);
  rect(d.base, x0 + 1, y0 + 1, w - 2, 4, P.night);
  const amp = 0.4 + 1.2 * e.energy * kick(e.f, BEAT, 12);
  for (let i = 1; i < w - 1; i++) {
    const y = Math.round(y0 + 2.5 + amp * wave(e.f, BEAT, i * 2.5));
    rect(d.base, x0 + i, y, 1, 1, P.terminal);
    rect(d.emit, x0 + i, y, 1, 1, P.terminal, 0.6);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The decks and the mixer on the desk top.

/** Where the record's two glints sit, clockwise seen from above, one step per eighth. */
const GLINT: readonly (readonly [number, number])[] = [
  [-3, -1],
  [2, -1],
  [4, 0],
  [2, 1],
  [-3, 1],
  [-5, 0],
];
const PLATTER = [4, 6, 7, 6, 4];

function deck(d: Draw, e: Env, cx: number, side: -1 | 1, spin: number, label: string) {
  const b = d.base;
  const y0 = TOP + 1;
  // The plate.
  rect(b, cx - 11, y0, 23, 1, P.steel3);
  rect(b, cx - 11, y0 + 1, 23, 6, P.steel2);
  rect(b, cx - 11, y0 + 7, 23, 1, P.lip);
  rect(b, cx - 11, y0, 1, 8, P.lip);
  rect(b, cx + 11, y0, 1, 8, P.lip);
  // The record: an outlined disc with a lit front rim.
  const cy = y0 + 4;
  PLATTER.forEach((hw, k) => {
    const y = cy - 2 + k;
    rect(b, cx - hw, y, hw * 2 + 1, 1, k === 0 ? P.lip : k === PLATTER.length - 1 ? P.steel3 : P.outline);
    if (k > 0 && k < PLATTER.length - 1) {
      rect(b, cx - hw, y, 1, 1, P.lip);
      rect(b, cx + hw, y, 1, 1, P.lip);
    }
  });
  for (const g of [spin, spin + 3]) {
    const [gx, gy] = GLINT[mod(g, GLINT.length)]!;
    rect(b, cx + gx, cy + gy, 2, 1, P.steel2);
  }
  rect(b, cx - 1, cy, 3, 1, label);
  rect(b, cx, cy, 1, 1, P.ink);
  // The tonearm on the outer side, the pitch slider on the inner side.
  const ox = cx + side * 9;
  rect(b, ox - (side > 0 ? 0 : 1), y0 + 1, 2, 2, P.steel4);
  rect(b, ox - (side > 0 ? 0 : 1), y0 + 2, 2, 1, P.steel);
  for (let k = 0; k < 3; k++) rect(b, ox - side * (k + 1), y0 + 3 + k, 1, 1, P.steel4);
  const px = cx - side * 9;
  rect(b, px, y0 + 2, 1, 4, P.lip);
  rect(b, px, y0 + 3 + (Math.floor(e.f / BAR) % 2), 1, 1, P.steel4);
  // The play light, on the beats.
  const lit = kick(e.f, BEAT, 10);
  rect(b, ox, y0 + 6, 1, 1, mix(P.terminal3, P.terminal, lit));
  rect(d.emit, ox, y0 + 6, 1, 1, P.terminal, lit);
}

function mixer(d: Draw, e: Env) {
  const b = d.base;
  const x0 = DECK_L + 14;
  const x1 = MIRROR - x0;
  const y0 = TOP + 1;
  rect(b, x0, y0, x1 - x0 + 1, 1, P.steel3);
  rect(b, x0, y0 + 1, x1 - x0 + 1, 6, P.panel);
  rect(b, x0, y0 + 7, x1 - x0 + 1, 1, P.lip);
  rect(b, x0, y0, 1, 8, P.lip);
  rect(b, x1, y0, 1, 8, P.lip);
  // Knobs, two rows a side, blinking on the beats.
  const knobs = [x0 + 2, x0 + 4, x0 + 6, x1 - 6, x1 - 4, x1 - 2];
  knobs.forEach((x, k) => {
    for (const row of [0, 1]) {
      const on = rand(e.beat * 12 + k * 2 + row, 7) < 0.25 + 0.35 * e.energy;
      const tone = on ? e.pair[(k + row) % 2]! : P.steel2;
      rect(b, x, y0 + 1 + row * 2, 1, 1, tone);
      if (on) rect(d.emit, x, y0 + 1 + row * 2, 1, 1, tone, 0.8 * (0.4 + 0.6 * kick(e.f, BEAT, 10)));
    }
  });
  // Two VU columns in the middle.
  const mid = (x0 + x1 - 1) / 2;
  const vu = [P.terminal, P.terminal, P.solar, P.solar2, P.nova];
  for (const [ch, x] of [mid, mid + 1].entries()) {
    const level = Math.round(5 * e.energy * (0.35 + 0.65 * kick(e.f, BEAT, ch ? 9 : 13)));
    for (let k = 0; k < 5; k++) {
      const on = k < level;
      rect(b, x, y0 + 5 - k, 1, 1, on ? vu[k]! : P.outline);
      if (on) rect(d.emit, x, y0 + 5 - k, 1, 1, vu[k]!, 0.7);
    }
  }
  // The crossfader, thrown across on bar lines.
  rect(b, x0 + 2, y0 + 6, x1 - x0 - 3, 1, P.lip);
  const throwX = Math.floor(e.f / BAR) % 2 ? x1 - 4 : x0 + 3;
  rect(b, throwX, y0 + 6, 2, 1, P.steel4);
}

// ---------------------------------------------------------------------------------------------------------------
// The arms: from under the head, over the desk's back edge, to the decks, an ear cup or up in the air.

type XY = readonly [number, number];
interface Arm {
  el: XY;
  h: XY;
}
type LeftPose = 'deck' | 'ear' | 'up';
type RightPose = 'deck' | 'mix' | 'up';

const SHOULDER: XY = [96, TOP - 1];
const ARM_L: Record<LeftPose, Arm> = {
  deck: { el: [89, 92], h: [86, 99] },
  ear: { el: [84, 94], h: [88, 86] },
  up: { el: [85, 91], h: [83, 79] },
};
/** Arm points are the top-left of a 2 x 2 brush, so their mirror is one pixel further in. */
const mirror = ([x, y]: XY): XY => [MIRROR - 1 - x, y];
const ARM_R: Record<RightPose, Arm> = {
  deck: { el: mirror(ARM_L.deck.el), h: mirror(ARM_L.deck.h) },
  mix: { el: [123, 94], h: [114, 100] },
  up: { el: mirror(ARM_L.up.el), h: mirror(ARM_L.up.h) },
};

/** The poses change on bar lines and on the drop's beats, never at random. */
function poseAt(f: number): [LeftPose, RightPose] {
  const g = mod(f, 15 * BAR);
  const bar = Math.floor(g / BAR);
  const bib = Math.floor(g / BEAT) % 4;
  if (bar === 2) return ['ear', 'deck'];
  if (bar === 4 || bar === 5 || bar === 12) return ['ear', 'mix'];
  if (bar === 7 && bib === 3) return ['up', 'up'];
  if (bar === 8 && bib < 2) return ['up', 'up'];
  if (bar >= 9 && bar <= 11 && bib === 0) return ['up', 'up'];
  return ['deck', 'deck'];
}
const poseKey = (f: number) => poseAt(f).join('-');

function posePoints(f: number): { l: Arm; r: Arm } {
  const [l, r] = poseAt(f);
  return { l: ARM_L[l], r: ARM_R[r] };
}

const lerpXY = (a: XY, b: XY, t: number): XY => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const lerpArm = (a: Arm, b: Arm, t: number): Arm => ({ el: lerpXY(a.el, b.el, t), h: lerpXY(a.h, b.h, t) });

/** The pose at f, easing over 4 frames out of the previous one. */
function arms(f: number): { l: Arm; r: Arm } {
  const now = posePoints(f);
  const key = poseKey(f);
  for (let k = 1; k <= 3; k++) {
    if (poseKey(f - k) === key) continue;
    const prev = posePoints(f - k);
    const t = k / 4;
    return { l: lerpArm(prev.l, now.l, t), r: lerpArm(prev.r, now.r, t) };
  }
  return now;
}

/** The scratch: a hand on a record moves 1-2 px on the eighths (on the beats in the calm). */
function scratch(e: Env, side: -1 | 1): number {
  const odd = eighthOf(e.f) % 2 === 1;
  switch (e.section) {
    case 'groove':
      return side < 0 ? (odd ? -1 : 0) : e.bar === 3 && e.beatInBar === 3 && odd ? 1 : 0;
    case 'build':
      return odd ? side * 2 : 0;
    case 'drop':
      return odd ? side * 2 : 0;
    case 'breakdown':
      if (e.bar === 13) return side < 0 && e.beat % 2 ? -1 : 0;
      return odd ? side * (e.beatInBar < 2 ? 1 : 2) : 0;
  }
}

function armStroke(c: Ctx, pts: readonly XY[], brush: readonly XY[], tone: string) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[i + 1]!;
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
    for (let s = 0; s <= n; s++) {
      const x = Math.round(lerp(ax, bx, s / n));
      const y = Math.round(lerp(ay, by, s / n));
      for (const [ox, oy] of brush) rect(c, x + ox, y + oy, 1, 1, tone);
    }
  }
}

const CORE: readonly XY[] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];
const RING: readonly XY[] = [
  [-1, 0],
  [-1, 1],
  [2, 0],
  [2, 1],
  [0, -1],
  [1, -1],
  [0, 2],
  [1, 2],
];
// A hand: a round steel mitt, 6 x 5, centred on the arm's 2 x 2 brush.
const HAND = ['.oooo.', 'ohhhmo', 'ohmmmo', 'ommmmo', '.oooo.'];
const HAND_TONE: Record<string, string> = { o: P.lip, h: P.steel4, m: P.steel3 };

function hand(c: Ctx, x: number, y: number) {
  HAND.forEach((line, r) => {
    for (let i = 0; i < line.length; i++) {
      const tone = HAND_TONE[line[i]!];
      if (tone) rect(c, x - 2 + i, y - 2 + r, 1, 1, tone);
    }
  });
}

function drawArms(d: Draw, e: Env) {
  const bob = headBob(e);
  const pose = arms(e.f);
  const [lp, rp] = poseAt(e.f);
  const up = (e.f % BEAT) < 8 ? -1 : 0;
  const place = (a: Arm, p: string, side: -1 | 1, shoulder: XY): XY[] => {
    let [hx, hy] = a.h;
    if (p === 'deck') hx += scratch(e, side);
    if (p === 'ear') hy += bob;
    if (p === 'up') hy += up;
    return [shoulder, [Math.round(a.el[0]), Math.round(a.el[1])], [Math.round(hx), Math.round(hy)]];
  };
  const left = place(pose.l, lp, -1, SHOULDER);
  const right = place(pose.r, rp, 1, mirror(SHOULDER));
  for (const pts of [left, right]) armStroke(d.base, pts, RING, P.lip);
  for (const pts of [left, right]) armStroke(d.base, pts, CORE, P.steel3);
  for (const pts of [left, right]) armStroke(d.base, pts, [[0, 0]], P.steel4);
  for (const pts of [left, right]) {
    const [hx, hy] = pts[2]!;
    hand(d.base, hx, hy);
  }
}

export function drawBooth(d: Draw, e: Env, art: Art) {
  drawHead(d, e, art);
  desk(d, e);
  const spin = eighthOf(e.f);
  // The left record is scratched back and forth; the right one keeps spinning.
  const [lp] = poseAt(e.f);
  const back = lp === 'deck' && scratch(e, -1) !== 0 ? -1 : 0;
  deck(d, e, DECK_L, -1, spin + back * 2, P.solar);
  deck(d, e, DECK_R, 1, spin + 3, P.uvSoft);
  mixer(d, e);
  drawArms(d, e);
}
