// What client/season.ts works out by itself (portada v2, PR 2), kept apart so the tests can run it without a page.

const pad = (n: number) => String(n).padStart(2, '0');

/** The countdown's four tiles for `leftMs` until the season starts, as the server pads them (00 once it is over). */
export function countdownParts(leftMs: number): { d: string; h: string; m: string; s: string } {
  const left = Math.max(0, leftMs);
  return {
    d: pad(Math.floor(left / 86_400_000)),
    h: pad(Math.floor(left / 3_600_000) % 24),
    m: pad(Math.floor(left / 60_000) % 60),
    s: pad(Math.floor(left / 1000) % 60),
  };
}

/** The frames in a skin's strip: square frames side by side (one until the image has loaded). */
export function stripFrames(width: number, height: number): number {
  return height > 0 ? Math.max(1, Math.round(width / height)) : 1;
}

/** The carousel's next skin, `dir` 1 or -1, wrapping round both ends. */
export function step(i: number, n: number, dir: 1 | -1): number {
  return (i + dir + n) % n;
}
