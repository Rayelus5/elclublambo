// No bouncing (lote 1.1, PR13): a new context plays only once it has been asked for `delay` seconds in a row, so walking
// through a screen on the way to another (or back) never starts a piece. The first one plays at once.

export function createSettler(delay: number) {
  let want: string | null = null;
  let since = 0;
  let settled: string | null = null;
  return {
    /** The context asked for now (the same one again keeps its wait). */
    offer(key: string, now: number) {
      if (key === want) return;
      want = key;
      since = now;
      if (settled === null) settled = key;
    },
    /** The context that holds: the last one asked for `delay` seconds, else the one before. */
    settled(now: number): string | null {
      if (want !== null && now - since >= delay - 1e-9) settled = want;
      return settled;
    },
    /** Forgets the wait (a stop): the next one plays at once. */
    reset() {
      want = null;
      settled = null;
    },
  };
}
