import { useCurrentFrame } from 'remotion';
import { BAR, BEAT } from './beats';
import { END_FROST_CAP, FROST_KEYS, RIM_SCALE, SHATTER_FLY, SHATTERS, SHOTS, SKIN_BARS, type Shot } from './edit';
import { Pixels, SQUARE_TOP, useVertical } from './layers';
import { type Bars, CELL, frostField, paintBars, paintCracks, paintFrost, paintShards, pane } from './pixels';

// The frost over the whole picture, on the music: it creeps in spurts on the beats (a quick growth at the start of
// each beat, then still), breathes a little on every downbeat, closes over the frame on the builds and shatters on
// the big downbeats (SHATTERS), the shards flying at the camera.

/** How far the frost has crept in at frame `f`, from FROST_KEYS (a jump where two keys are one frame apart). */
function keyed(f: number): number {
  const k = FROST_KEYS;
  if (f <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (f <= k[i][0]) {
      const [f0, p0] = k[i - 1];
      const [f1, p1] = k[i];
      return p0 + ((p1 - p0) * (f - f0)) / (f1 - f0);
    }
  }
  return k[k.length - 1][1];
}

export function frostAmount(f: number, vertical = false): number {
  const bs = Math.floor(f / BEAT) * BEAT;
  const a = keyed(bs);
  const b = keyed(bs + BEAT - 1);
  const k = Math.min(1, (f - bs) / 12);
  // A beat with a key inside it follows the keys (a build's slam shut on its second half); the rest grow in a spurt.
  const keyedBeat = FROST_KEYS.some(([kf]) => kf > bs && kf < bs + BEAT - 1);
  let p = keyedBeat ? keyed(f) : a + (b - a) * (1 - (1 - k) ** 3);
  // The thin rim breathes out on each downbeat.
  if (p > 0.04 && p < 0.3) p += 0.03 * Math.exp(-(f % BAR) / 14);
  for (const [from, to, s] of RIM_SCALE) if (f >= from && f < to) p *= s;
  // The skin showcases sit in thicker frost: it grows in on their downbeat and goes with the cut to the run.
  for (const s of SKIN_BARS) {
    if (f >= s.from && f < s.to) p += 0.13 * (1 - (1 - Math.min(1, (f - s.from) / 10)) ** 3);
  }
  if (f >= END_FROST_CAP.from) p = Math.min(p, vertical ? END_FROST_CAP.v : END_FROST_CAP.h);
  return p;
}

const shotAt = (f: number): Shot | undefined => SHOTS.find((s) => f >= s.from && f < s.to);

/**
 * The frozen bars over the menus, in cells: each shot's (16:9 over the whole frame, 9:16 inside its menu square),
 * growing in over 8 frames where a run of barred shots starts and changing with the cut.
 */
export function menuBars(f: number, vertical: boolean, rows: number): Bars | null {
  const pick = (s: Shot | undefined) => (vertical ? s?.squareBars : s?.bars);
  const s = shotAt(f);
  const b = pick(s);
  if (!s || !b) return null;
  let start = s.from;
  for (let prev = shotAt(start - 1); pick(prev); prev = shotAt(start - 1)) start = prev!.from;
  const k = 1 - (1 - Math.min(1, (f - start + 1) / 8)) ** 3;
  // The square's edges, to whole cells (its frame covers the odd pixels).
  const from = vertical ? Math.floor(SQUARE_TOP / CELL) : 0;
  const to = vertical ? Math.ceil((SQUARE_TOP + 1080) / CELL) : rows;
  const top = from + (b.top ? Math.round((b.top / CELL) * k) : 0);
  const bottom = to - (b.bottom ? Math.round(((1080 - b.bottom) / CELL) * k) : 0);
  return { top, bottom, from, to, hang: b.flat ? 0 : 1 };
}

const CRACK = 8;
const FLY = 48;

export function Frost() {
  const f = useCurrentFrame();
  const vertical = useVertical();
  return (
    <Pixels
      paint={(buf, cols, rows) => {
        const field = frostField(cols, rows);
        const p = frostAmount(f, vertical);
        paintFrost(buf, field, p);
        const bars = menuBars(f, vertical, rows);
        if (bars) paintBars(buf, field, p, bars);
        for (const [i, s] of SHATTERS.entries()) {
          const fly = SHATTER_FLY[i] ?? FLY;
          if (f >= s - CRACK && f < s) paintCracks(buf, field, pane(field, cols / 2, rows / 2, i + 1), (f - (s - CRACK) + 1) / CRACK);
          // A short fly plays the same burst faster.
          if (f >= s && f < s + fly) paintShards(buf, field, pane(field, cols / 2, rows / 2, i + 1), ((f - s) * FLY) / fly);
        }
      }}
    />
  );
}
