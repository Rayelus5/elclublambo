import { expect, test } from 'vitest';
import { hudInsets } from '../src/coop/hud-insets';

// Where the HUD covers the arena (Nov plan A2 review): the teammates' arrows stay out of those bands.
const r = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom }) as DOMRect;

test('el panel de arriba, la lista del equipo, el kit y las cartas dan sus márgenes', () => {
  const canvas = r(0, 0, 1280, 720);
  expect(hudInsets(canvas, { top: r(20, 22, 1260, 90), team: r(20, 88, 210, 300), kit: r(20, 640, 400, 700), cards: null })).toEqual({ top: 98, right: 0, bottom: 88, left: 218 });
  // The cards' strip, while it is open, covers more of the bottom than the kit.
  expect(hudInsets(canvas, { top: null, team: null, kit: r(20, 640, 400, 700), cards: r(260, 480, 1020, 700) }).bottom).toBe(248);
});

// Plan del lote 1.1, PR2: the world cards keep out of the HUD too, and a Núcleo's bar hangs below the top row.
test('la barra del Núcleo baja el margen de arriba', () => {
  const canvas = r(0, 0, 1280, 720);
  expect(hudInsets(canvas, { top: r(20, 22, 1260, 90), team: null, kit: null, cards: null, boss: r(350, 86, 930, 150) }).top).toBe(158);
  expect(hudInsets(canvas, { top: r(20, 22, 1260, 90), team: null, kit: null, cards: null, boss: null }).top).toBe(98);
});

test('sin HUD no hay márgenes', () => {
  expect(hudInsets(r(0, 0, 1280, 720), { top: null, team: null, kit: null, cards: null })).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
});

// PR3 del lote 1.1: what hangs at the top centre (PERKINS's card while it shows, the Static's warning and the bar of
// who you watch under it) is part of the HUD too. Beta 1.2: as a box of its own at the top centre (its sides and its
// foot, 8 px of air around), not the whole top band: only what really sits under it makes room.
test('la tarjeta de PERKINS y lo que cuelga debajo son una caja en el centro de arriba, no toda la banda', () => {
  const canvas = r(0, 0, 1280, 720);
  const top = r(20, 22, 1260, 90);
  const one = hudInsets(canvas, { top, team: null, kit: null, cards: null, middle: [r(360, 0, 920, 210), null, null] });
  expect(one.top).toBe(98);
  expect(one.notch).toEqual({ x0: 352, x1: 928, bottom: 218 });
  // The Static's warning under his card: the box reaches it.
  expect(hudInsets(canvas, { top, team: null, kit: null, cards: null, middle: [r(360, 0, 920, 210), r(510, 222, 770, 254), null] }).notch).toEqual({ x0: 352, x1: 928, bottom: 262 });
  // Under the Núcleo's bar: the band is the bar's, the box goes lower.
  const boss = hudInsets(canvas, { top, team: null, kit: null, cards: null, boss: r(350, 86, 930, 150), middle: [r(360, 0, 920, 270)] });
  expect(boss.top).toBe(158);
  expect(boss.notch).toEqual({ x0: 352, x1: 928, bottom: 278 });
  // Nothing hanging: no box.
  expect(hudInsets(canvas, { top, team: null, kit: null, cards: null, middle: [null, null, null] })).toEqual({ top: 98, right: 0, bottom: 0, left: 0 });
});
