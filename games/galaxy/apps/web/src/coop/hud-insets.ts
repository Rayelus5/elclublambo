import type { Insets } from '../arena/stage/edge';

// The bands of the arena the HUD covers (Nov plan A2 review): the top bar, the Núcleo's bar under it, the team list on
// the left, the kit at the bottom and, while open, the cards' strip. Measured from the DOM a few times a second and
// handed to the stage and to the world cards (plan del lote 1.1, PR2), so neither the teammates' arrows nor the cards
// at the edge hide under a panel. 8 px of air around each. What hangs at the top centre (PR3 del lote 1.1: PERKINS's
// card while it shows, and the Static's warning and the bar of who you watch under it) is a box of its own there
// (beta 1.2; before, it lowered the whole top band): only the cards and arrows under it make room (gliding there,
// stage/edge.ts).
const AIR = 8;

type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

export function hudInsets(canvas: Box, hud: { top: Box | null; team: Box | null; kit: Box | null; cards: Box | null; boss?: Box | null; middle?: readonly (Box | null)[] }): Insets {
  const below = (b: Box | null | undefined) => (b ? Math.max(0, b.bottom - canvas.top) + AIR : 0);
  const above = (b: Box | null) => (b ? Math.max(0, canvas.bottom - b.top) + AIR : 0);
  const insets: Insets = {
    top: Math.max(below(hud.top), below(hud.boss)),
    right: 0,
    bottom: Math.max(above(hud.kit), above(hud.cards)),
    left: hud.team ? Math.max(0, hud.team.right - canvas.left) + AIR : 0,
  };
  const hanging = (hud.middle ?? []).filter((b): b is Box => !!b);
  if (hanging.length > 0) {
    insets.notch = {
      x0: Math.min(...hanging.map((b) => b.left)) - canvas.left - AIR,
      x1: Math.max(...hanging.map((b) => b.right)) - canvas.left + AIR,
      bottom: Math.max(...hanging.map(below)),
    };
  }
  return insets;
}

/** The HUD's panels inside an arena's box, measured now (the HUD's ten readings a second, never every frame). */
export function measureHud(box: HTMLElement, canvas: HTMLElement): Insets {
  const at = (sel: string) => box.querySelector(sel)?.getBoundingClientRect() ?? null;
  return hudInsets(canvas.getBoundingClientRect(), { top: at('.hud-top'), team: at('.coop-team'), kit: at('.hud-kit'), cards: at('.coop-cards'), boss: at('.hud-boss'), middle: [at('.rn-wrap.rn-on'), at('.hud-static'), at('.coop-spectate')] });
}
