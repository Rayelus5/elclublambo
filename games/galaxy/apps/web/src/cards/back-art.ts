import type { Tier } from '@galaxy/shared';
import { drawBrailleRelief, type Box, type ReliefGrid, type ReliefStyle } from './braille-dots';

// The look of a card's back relief (GDD §8.1, DESIGN_SYSTEM §7 «Carta de galaxia»), shared by the DOM back (CardBack)
// and the 3D inspector's back (inspector/textures.ts drawBack), so both are the same card: a recessed square of paper
// with the galaxy's 48-column braille embossed on it in its tier's colour. Dark paper for every palette but the
// antimatter's, whose galaxy is a dark image on light paper (palettes.yaml, mode «inverted»): its back is light paper
// with the dots in dark ink, as the front shows it.

/** The mythic's four turning tones (app.css `--color-iris-*`), swept around its relief like its frame. */
export const IRIS = ['#ff4fd8', '#6fe3ff', '#ffc94a', '#b39dff'] as const;

/** The margin of paper around the dots, as a fraction of the window's side: the dots stay clear of its round corners. */
export const RELIEF_INSET = 0.055;

/** Everything a back's relief needs to be painted. */
export interface BackLook {
  relief: ReliefStyle;
  /** The paper: its centre and its edge (a radial gradient, lit from above). */
  paper: readonly [string, string];
  /** A faint light of this colour behind the galaxy, on dark paper. */
  halo: string | null;
  inverted: boolean;
}

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `a` mixed with `b` by `t` (0 = a), as `#rrggbb`. */
export function mixHex(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x.map((c, i) => Math.round(c + (y[i]! - c) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** `#rrggbb` from a CSS colour token (`#rgb`, `#rrggbb` or `rgb()`), or null when it is something else. */
export function hexOf(value: string): string | null {
  const v = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(v)) return `#${[...v.slice(1)].map((c) => c + c).join('')}`.toLowerCase();
  const m = v.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  return m ? `#${m.slice(1, 4).map((c) => Number(c).toString(16).padStart(2, '0')).join('')}` : null;
}

/** The antimatter palette's ink (palettes.yaml, its darkest stops), mixed into the tier's colour for the dots. */
const ANTIMATTER_INK = '#1e1338';

/** The look of `tier`'s back (its colour `tc` from the tokens), on light paper when the galaxy's palette is inverted. */
export function backLook(tier: Tier, tc: string, inverted: boolean, iris: readonly string[] = IRIS): BackLook {
  const colors = tier === 'mythic' ? [...iris] : [tc];
  if (inverted) {
    return {
      relief: { colors: colors.map((c) => mixHex(c, ANTIMATTER_INK, 0.84)), inverted: true },
      paper: ['#f6f3ec', '#d8d0c0'],
      halo: null,
      inverted: true,
    };
  }
  return {
    relief: { colors, inverted: false },
    paper: tier === 'mythic' ? ['#221a3c', '#06050c'] : [mixHex('#1c1f48', tc, 0.1), '#05061a'],
    halo: tier === 'mythic' ? '#ff4fd8' : tc,
    inverted: false,
  };
}

/** The box the dots fill inside a square window of side `size` at (`x`, `y`). */
export function reliefBox(x: number, y: number, size: number): Box {
  const inset = size * RELIEF_INSET;
  return { x: x + inset, y: y + inset, w: size - 2 * inset, h: size - 2 * inset };
}

/**
 * The paper of the window: a radial gradient lit from above with, on dark paper, a faint halo of the tier's colour
 * behind the galaxy, over the whole square (the caller clips its corners).
 */
export function paintPaper(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, look: BackLook): void {
  const g = ctx.createRadialGradient(x + size / 2, y + size * 0.4, size * 0.04, x + size / 2, y + size / 2, size * 0.74);
  g.addColorStop(0, look.paper[0]);
  g.addColorStop(1, look.paper[1]);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, size, size);
  if (!look.halo) return;
  const halo = ctx.createRadialGradient(x + size / 2, y + size / 2, 0, x + size / 2, y + size / 2, size * 0.42);
  halo.addColorStop(0, `${look.halo}24`);
  halo.addColorStop(0.55, `${look.halo}0d`);
  halo.addColorStop(1, `${look.halo}00`);
  ctx.fillStyle = halo;
  ctx.fillRect(x, y, size, size);
}

/** The whole relief window: its paper and the galaxy's braille embossed on it. Returns the dots' grid. */
export function drawReliefWindow(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, lines: string | readonly string[], look: BackLook): ReliefGrid {
  paintPaper(ctx, x, y, size, look);
  return drawBrailleRelief(ctx, lines, reliefBox(x, y, size), look.relief);
}
