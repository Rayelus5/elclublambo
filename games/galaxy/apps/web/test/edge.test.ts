import { describe, expect, test } from 'vitest';
import { createInsetsGlide, edgePoint, NO_INSETS, PIN_LAYOUT, pinLayout } from '../src/arena/stage/edge';

// Pinning a marker to the screen's edge (Nov plan A2): the beacon, the co-op marks and the teammates' arrows share it.
const field = { width: 1280, height: 720, bars: 0 };

test('un punto dentro de la pantalla se queda donde está', () => {
  expect(edgePoint(field, 100, -50, 48)).toEqual({ x: 740, y: 310, angle: 0, inside: true });
});

test('un punto lejos a la derecha queda en el borde derecho, mirando a la derecha', () => {
  const p = edgePoint(field, 5000, 0, 48);
  expect(p.inside).toBe(false);
  expect(p.x).toBeCloseTo(1280 - 48);
  expect(p.y).toBeCloseTo(360);
  expect(p.angle).toBeCloseTo(0);
});

test('un punto arriba a la izquierda se pega al borde más cercano', () => {
  const p = edgePoint(field, -3000, -3000, 48);
  expect(p.inside).toBe(false);
  expect(p.y).toBeCloseTo(48);
  expect(p.x).toBeGreaterThan(48);
  expect(p.angle).toBeCloseTo(-3 * Math.PI / 4);
});

test('con bandas a los lados nunca entra en ellas', () => {
  const p = edgePoint({ width: 3440, height: 1440, bars: 600 }, -9000, 10, 56);
  expect(p.x).toBeCloseTo(600 + 56);
  expect(p.inside).toBe(false);
});

// Beta 1.2: PERKINS's card hangs at the top centre as a box of its own (`notch`); before, it lowered the whole top band.
// Seen from the field's centre it covers most of what is up, so the difference shows on a large screen.
const big = { width: 1920, height: 1080, bars: 0 };
const perkins = { top: 98, right: 0, bottom: 0, left: 0, notch: { x0: 664, x1: 1256, bottom: 230 } };

test('una marca que apunta arriba se queda bajo la tarjeta de PERKINS solo si cae debajo de ella', () => {
  expect(edgePoint(big, 0, -5000, 14, perkins).y).toBeCloseTo(244);
  // Up and well to the left: past his card, on the top band.
  const left = edgePoint(big, -4960, -3040, 14, perkins);
  expect(left.y).toBeCloseTo(112);
  expect(left.x).toBeLessThan(664);
  // Inside the screen, behind his card: off the free field.
  expect(edgePoint(big, 0, -400, 14, perkins).inside).toBe(false);
  expect(edgePoint(big, -700, -400, 14, perkins).inside).toBe(true);
});

test('con márgenes por lado (el HUD), la marca se queda fuera de ellos', () => {
  const insets = { top: 100, right: 0, bottom: 120, left: 230 };
  const up = edgePoint(field, 0, -5000, 10, insets);
  expect(up.y).toBeCloseTo(110);
  const left = edgePoint(field, -5000, 0, 10, insets);
  expect(left.x).toBeCloseTo(240);
  const down = edgePoint(field, 0, 5000, 10, insets);
  expect(down.y).toBeCloseTo(720 - 130);
  // A point behind the HUD (inside the screen but in its band) counts as off the free field.
  expect(edgePoint(field, 0, -300, 10, insets).inside).toBe(false);
});

// World cards and their arrows (plan del lote 1.1, PR2): off the free field, the arrow's tip sits on the edge, aimed
// straight at the target, and its card is pushed back along that line; on screen the card follows the target.
describe('pinLayout', () => {
  const card = { w: 160, h: 44 };
  const at = (key: string, sx: number, sy: number, dist = 900) => ({ key, sx, sy, dist, ...card });
  const none = new Map<string, boolean>();

  test('en pantalla, la tarjeta se queda en su objetivo', () => {
    const [p] = pinLayout(field, [at('a', 700, 300)], none);
    expect(p).toMatchObject({ key: 'a', edge: false, x: 700, y: 300 });
  });

  test('fuera, la punta de la flecha toca el borde y apunta justo al objetivo', () => {
    const [p] = pinLayout(field, [at('a', 3000, 900)], none);
    expect(p!.edge).toBe(true);
    const angle = Math.atan2(900 - 360, 3000 - 640);
    expect(p!.angle).toBeCloseTo(angle);
    // The tip (TIP px ahead of the arrow's centre) is on the free field's right edge, PAD in.
    const tipX = p!.ax + Math.cos(angle) * PIN_LAYOUT.tip * p!.scale;
    expect(tipX).toBeCloseTo(1280 - PIN_LAYOUT.pad, 0);
    // Arrow and target on one line through the field's centre.
    expect(Math.atan2(p!.ay - 360, p!.ax - 640)).toBeCloseTo(angle);
  });

  test('la tarjeta queda detrás de la flecha, hacia dentro, y no la pisa', () => {
    const [p] = pinLayout(field, [at('a', 5000, 360)], none);
    // Straight right: the card's right side is left of the arrow's tail (9 px behind its centre) and its bob (4 px).
    expect(p!.y).toBeCloseTo(360);
    expect(p!.x + card.w / 2).toBeLessThan(p!.ax - 9 - 4);
    // From above: the card sits below the arrow.
    const [q] = pinLayout(field, [at('b', 640, -4000)], none);
    expect(q!.y - card.h / 2).toBeGreaterThan(q!.ay + 9 + 4);
    expect(q!.y - card.h / 2).toBeGreaterThanOrEqual(PIN_LAYOUT.margin);
  });

  test('la flecha crece al acercarte', () => {
    const far = pinLayout(field, [at('a', 3000, 360, 2000)], none)[0]!;
    const near = pinLayout(field, [at('a', 3000, 360, 150)], none)[0]!;
    expect(far.scale).toBe(1);
    expect(near.scale).toBeCloseTo(1 + PIN_LAYOUT.grow);
  });

  test('histéresis de 8 px: cerca del borde no parpadea entre dentro y fuera', () => {
    const edge = (sx: number, was?: boolean) => pinLayout(field, [at('a', sx, 360)], was === undefined ? none : new Map([['a', was]]))[0]!.edge;
    // 12 px from the right side: off by the plain rule (16 px), but it stays as it was.
    expect(edge(1280 - 20)).toBe(false);
    expect(edge(1280 - 12)).toBe(true);
    expect(edge(1280 - 12, false)).toBe(false);
    expect(edge(1280 - 20, true)).toBe(true);
    // Past the band, it changes.
    expect(edge(1280 - 6, false)).toBe(true);
    expect(edge(1280 - 26, true)).toBe(false);
  });

  test('las tarjetas respetan el HUD y nunca se pisan en el borde', () => {
    const insets = { top: 100, right: 0, bottom: 120, left: 230 };
    const ps = pinLayout(field, [at('a', 3000, 300), at('b', 3000, 320), at('c', 3000, 340), at('d', -3000, -3000)], none, insets);
    for (const p of ps) {
      expect(p.edge).toBe(true);
      expect(p.y - card.h / 2).toBeGreaterThanOrEqual(insets.top);
      expect(p.y + card.h / 2).toBeLessThanOrEqual(720 - insets.bottom);
      expect(p.x - card.w / 2).toBeGreaterThanOrEqual(insets.left);
      expect(p.x + card.w / 2).toBeLessThanOrEqual(1280);
    }
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i]!;
        const b = ps[j]!;
        const apart = Math.abs(a.x - b.x) >= card.w - 0.5 || Math.abs(a.y - b.y) >= card.h - 0.5;
        expect(apart, `${a.key} y ${b.key}`).toBe(true);
      }
    }
  });

  test('bajo la tarjeta de PERKINS solo bajan las tarjetas que caen debajo de ella', () => {
    const [up, side] = pinLayout(big, [at('up', 960, -4000), at('side', -4000, -2500)], none, perkins);
    // Straight up: card and arrow below his card.
    expect(up!.edge).toBe(true);
    expect(up!.y - card.h / 2).toBeGreaterThanOrEqual(230);
    expect(up!.ay).toBeGreaterThan(230);
    // Up and well to the left, clear of him: by the top band, as without him.
    expect(side!.edge).toBe(true);
    expect(side!.x + card.w / 2).toBeLessThan(664);
    expect(side!.y - card.h / 2).toBeLessThan(200);
    expect(side!.y - card.h / 2).toBeGreaterThanOrEqual(98);
    // A target behind his card is off the free field; one beside it is on screen.
    expect(pinLayout(big, [at('hid', 960, 150)], none, perkins)[0]!.edge).toBe(true);
    expect(pinLayout(big, [at('free', 300, 150)], none, perkins)[0]!.edge).toBe(false);
  });

  // Beta 1.2: at 2560 and up the cards are drawn a quarter bigger (`k`, the layer's --pin-k): their sizes come in that
  // big and the layout's room, margins and arrow grow with them.
  test('con las tarjetas más grandes (2560), sus márgenes y su flecha crecen con ellas', () => {
    const wide = { width: 2560, height: 1440, bars: 0 };
    const k = 1.25;
    const [p] = pinLayout(wide, [at('a', 9000, 720)], none);
    const [q] = pinLayout(wide, [{ ...at('a', 9000, 720), w: card.w * k, h: card.h * k }], none, NO_INSETS, k);
    // Straight right: everything measured from the right edge, a quarter further.
    expect(2560 - q!.ax).toBeCloseTo((2560 - p!.ax) * k, 1);
    expect(2560 - q!.x).toBeCloseTo((2560 - p!.x) * k, 1);
    expect(q!.scale).toBe(p!.scale);
    // A target as far inside the edge as the margin it needs at 1920 is off screen at 2560 (its margin grew).
    const [r] = pinLayout(wide, [at('b', 2560 - PIN_LAYOUT.onScreen - 2, 720)], none, NO_INSETS, k);
    expect(r!.edge).toBe(true);
  });

  test('con bandas a los lados, la tarjeta no entra en ellas', () => {
    const wide = { width: 3440, height: 1440, bars: 600 };
    const [p] = pinLayout(wide, [at('a', -9000, 720)], none);
    expect(p!.x - card.w / 2).toBeGreaterThanOrEqual(600);
    expect(p!.ax).toBeGreaterThan(600);
  });
});

// PR3 del lote 1.1: PERKINS's channel joins the HUD's top band while it shows, so a panel coming or going moves the
// edge's cards and arrows; they glide there instead of jumping.
test('los márgenes del HUD se deslizan hasta su sitio nuevo, sin saltos', () => {
  const g = createInsetsGlide(100);
  const hud = { top: 98, right: 0, bottom: 88, left: 0 };
  // The first margins are where they are.
  g.set(hud);
  expect(g.at(0)).toEqual(hud);
  // PERKINS's card comes in: the top glides down, a little at a time, and gets there.
  g.set({ ...hud, top: 230 });
  const a = g.at(16).top;
  expect(a).toBeGreaterThan(98);
  expect(a).toBeLessThan(130);
  const b = g.at(100).top;
  expect(b).toBeGreaterThan(a);
  expect(b).toBeLessThan(230);
  expect(g.at(1000)).toEqual({ ...hud, top: 230 });
  // Going back glides too.
  g.set(hud);
  expect(g.at(1016).top).toBeGreaterThan(200);
  expect(g.at(3000)).toEqual(hud);
  // A long gap (a hidden tab) lands on it, never past it.
  g.set({ ...hud, top: 160 });
  expect(g.at(60_000).top).toBe(160);
});

// Beta 1.2: PERKINS's card is a box at the top centre; it comes down from the top band and goes back up into it.
test('la caja de PERKINS baja desde la banda de arriba y vuelve a subir, sin saltos', () => {
  const g = createInsetsGlide(100);
  const hud = { top: 98, right: 0, bottom: 88, left: 0 };
  g.set(hud);
  g.at(0);
  g.set({ ...hud, notch: { x0: 352, x1: 928, bottom: 278 } });
  const a = g.at(16).notch!;
  expect(a.x0).toBe(352);
  expect(a.bottom).toBeGreaterThan(98);
  expect(a.bottom).toBeLessThan(140);
  expect(g.at(1000).notch).toEqual({ x0: 352, x1: 928, bottom: 278 });
  expect(g.at(1000).top).toBe(98);
  g.set(hud);
  expect(g.at(1016).notch!.bottom).toBeGreaterThan(240);
  expect(g.at(3000).notch ?? null).toBeNull();
});
