// The sums of the landing's sky (portada v2, PR 1), pure so the tests import them; client/sky.ts draws with them.

/** One sky pixel is this many screen pixels: the sky is drawn small and scaled up pixelated, like the game. */
export const SKY_PX = 3;
/** The snow is drawn at half the screen's pixels. */
export const SNOW_PX = 2;

/** Stars for a sky canvas of w × h sky pixels: one every 70. */
export const starCount = (w: number, h: number) => Math.round((w * h) / 70);

/** Snowflakes for a screen of w × h CSS pixels: few, and fewer for the same area on a phone. */
export const flakeCount = (w: number, h: number) => Math.round((w * h) / (w < 700 ? 30_000 : 22_000));

/**
 * A point snapped to the braille grid, the way the game writes its galaxies: cells 5 wide and 9 tall, each with two
 * columns and four rows of dots, every 2 pixels, and a gap between cells.
 */
export function braille(x: number, y: number): [number, number] {
  const cx = Math.floor(x / 5);
  const cy = Math.floor(y / 9);
  const dx = Math.min(1, Math.max(0, Math.round((x - cx * 5) / 2)));
  const dy = Math.min(3, Math.max(0, Math.round((y - cy * 9) / 2)));
  return [cx * 5 + dx * 2, cy * 9 + dy * 2];
}
