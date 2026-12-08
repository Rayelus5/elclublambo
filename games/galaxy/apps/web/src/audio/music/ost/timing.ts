// The OST's clock (lote 1.1, PR13; the composer's guide, sections 4 to 6): every piece has a fixed tempo and starts on
// beat 1 at sample 0, and its loop points are whole bars, so its bars fall on a regular grid from the moment it started
// (looping included). A change of piece waits for the next bar line if it comes within 1.5 s, else for the next beat
// (a slow bar), and never longer than that. Times are the audio clock's, in seconds.

/** The first line of a grid (origin + k·step, k ≥ 0) at or after `now`. */
export function nextGridAt(now: number, origin: number, step: number): number {
  if (step <= 0 || now <= origin) return origin;
  const k = Math.ceil((now - origin) / step - 1e-9);
  return origin + k * step;
}

export interface Grid {
  /** When the piece's position 0 sounded. */
  origin: number;
  bar: number;
  beat: number;
}

/** When a change of piece happens: the next bar line within `maxWait`, else the next beat, else `now + maxWait`. */
export function transitionAt(now: number, grid: Grid | null, maxWait: number): number {
  if (!grid || grid.bar <= 0) return now;
  const bar = nextGridAt(now, grid.origin, grid.bar);
  if (bar - now <= maxWait + 1e-9) return bar;
  const beat = nextGridAt(now, grid.origin, grid.beat);
  if (beat - now <= maxWait + 1e-9) return beat;
  return now + maxWait;
}

/** Where a loop is (seconds into its file) after playing `elapsed` seconds from 0: through to `end`, then from `start`. */
export function loopPosition(elapsed: number, start: number, end: number): number {
  if (elapsed < end || end <= start) return Math.max(0, elapsed);
  return start + ((elapsed - end) % (end - start));
}
