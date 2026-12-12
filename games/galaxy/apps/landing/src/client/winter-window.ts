// The landing's winter (portada v2, PR 1; the owner, 2026-12-12: «nieve y escarcha, que sea sutil y no moleste
// mucho», only between December and January): snow and frost from 1 December to 31 January, by the visitor's own
// calendar. Pure, so the tests import it; client/main.ts sets html.winter with it.

export const WINTER = { from: { month: 12, day: 1 }, to: { month: 1, day: 31 } } as const;

/** Month and day as one number (1 December = 1201) to compare dates in a year. */
const md = (month: number, day: number) => month * 100 + day;

/** Whether the visitor's local date is inside the winter window, which crosses the new year. */
export function isWinter(now: Date): boolean {
  const today = md(now.getMonth() + 1, now.getDate());
  return today >= md(WINTER.from.month, WINTER.from.day) || today <= md(WINTER.to.month, WINTER.to.day);
}
