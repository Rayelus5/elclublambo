// Blue/green deploys (scaling step 4b): a socket the server closes with «reconnect now» (RECONNECT_NOW) opens again
// after a short random wait, so a whole color's players never knock at the new one in the same millisecond. A second
// «reconnect now» soon after is no handover (a stop that is not a deploy): that one waits like after any drop, so
// nobody loops against a process that keeps sending people away.

/** The longest random wait before a moved socket opens again. */
export const MOVED_SPREAD_MS = 2_000;
/** A second move within this long counts as a plain drop. */
export const MOVED_AGAIN_MS = 15_000;

/** How long a moved socket waits before it opens again, or null when it should wait like after any drop. */
export function movedWait(lastMovedAt: number | null, now: number): number | null {
  if (lastMovedAt !== null && now - lastMovedAt < MOVED_AGAIN_MS) return null;
  return Math.floor(Math.random() * MOVED_SPREAD_MS);
}
