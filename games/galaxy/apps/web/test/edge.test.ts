import { describe, expect, test } from 'vitest';
import { createInsetsGlide, edgePoint, PIN_LAYOUT, pinLayout } from '../src/arena/stage/edge';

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
