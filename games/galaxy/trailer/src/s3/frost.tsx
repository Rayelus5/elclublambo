import { useCurrentFrame } from 'remotion';
import { BAR, BEAT } from './beats';
import { FROST_KEYS, RIM_SCALE, SHATTERS, SKIN_BARS, WORDS } from './edit';
import { Pixels, useVertical } from './layers';
import { type Band, frostField, paintCracks, paintFrost, paintShards, pane } from './pixels';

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

export function frostAmount(f: number): number {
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
  return p;
}

/** The band behind words over a menu (16:9): it grows in on the words' downbeat, in a spurt, and goes with the cut. */
export function frostBand(f: number, vertical: boolean): Band | null {
  if (vertical) return null;
  const w = WORDS.find((x) => x.band && f >= x.from && f < x.to);
  if (!w?.band) return null;
  const k = Math.min(1, (f - w.from) / 10);
  return { side: w.band, k: 1 - (1 - k) ** 3 };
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
        const p = frostAmount(f);
        paintFrost(buf, field, p, frostBand(f, vertical));
        for (const [i, s] of SHATTERS.entries()) {
          if (f >= s - CRACK && f < s) paintCracks(buf, field, pane(field, cols / 2, rows / 2, i + 1), (f - (s - CRACK) + 1) / CRACK);
          if (f >= s && f < s + FLY) paintShards(buf, field, pane(field, cols / 2, rows / 2, i + 1), f - s);
        }
      }}
    />
  );
}
