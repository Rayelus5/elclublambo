import { DEFAULT_CONTENT } from '@galaxy/sim';
import { expect, test } from 'vitest';
import { bossAnchor, bossScale, opaqueBox } from '../src/arena/stage/boss-scale';
import { SPRITES, type SpriteDef } from '../src/arena/sprites';

// Plan del lote 1.1, PR4: a Núcleo is drawn at the size of its body. Its sprite is 40 px but its body is r = 30, so it
// hit you from outside its drawing. Now the drawing's opaque box fills the body (2r), in whole screen pixels at the
// zoom it is seen at, anchored on the box's centre. Only the drawing changes: the simulation is untouched.

const def = (frames: string[][]): SpriteDef => ({ w: frames[0]![0]!.length, h: frames[0]!.length, frames, palette: { a: '#ffffff' }, fps: 2, anchor: [0.5, 0.5] });

test('los 18 Núcleos llenan su cuerpo: su dibujo mide 2r a menos de un píxel de arte con zoom 2, 3 y 4', () => {
  expect(DEFAULT_CONTENT.bosses).toHaveLength(18);
  for (const boss of DEFAULT_CONTENT.bosses) {
    const box = opaqueBox(SPRITES[boss.sprite]!);
    for (const zoom of [2, 3, 4]) {
      const k = bossScale(box, boss.radius, zoom);
      const drawn = Math.max(box.w, box.h) * k;
      expect(Math.abs(drawn - 2 * boss.radius), `${boss.id} con zoom ${zoom}`).toBeLessThanOrEqual(1);
      // Its widest side spans a whole number of screen pixels, even, so its centre sits on the pixel grid.
      const px = drawn * zoom;
      expect(Math.abs(px - Math.round(px)), `${boss.id} con zoom ${zoom}`).toBeLessThan(1e-6);
      expect(Math.round(px) % 2, `${boss.id} con zoom ${zoom}`).toBe(0);
    }
  }
});

test('un Núcleo más grande en el contenido se dibuja más grande', () => {
  const box = opaqueBox(SPRITES['hive']!);
  expect(bossScale(box, 45, 3)).toBeGreaterThan(bossScale(box, 30, 3));
  expect(Math.max(box.w, box.h) * bossScale(box, 45, 3)).toBeCloseTo(90, 0);
});

test('un radio con decimales o un zoom a medio camino siguen cayendo en píxeles de pantalla enteros', () => {
  const box = opaqueBox(SPRITES['anvil']!);
  for (const [radius, zoom] of [
    [30.4, 3],
    [31.7, 2],
    [30, 2.5],
  ] as const) {
    const px = Math.max(box.w, box.h) * bossScale(box, radius, zoom) * zoom;
    expect(Math.abs(px - Math.round(px)), `r ${radius}, zoom ${zoom}`).toBeLessThan(1e-6);
    expect(Math.round(px) % 2).toBe(0);
    expect(Math.abs(px / zoom - 2 * radius)).toBeLessThanOrEqual(1);
  }
});

test('la caja opaca junta todos sus fotogramas, para que el dibujo no cambie de tamaño al animarse', () => {
  const box = opaqueBox(def([
    ['....', '.a..', '....', '....'],
    ['....', '....', '..aa', '..a.'],
  ]));
  expect(box).toEqual({ x: 1, y: 1, w: 3, h: 3 });
});

test('un dibujo vacío cuenta con todo su lienzo', () => {
  expect(opaqueBox(def([['...', '...']]))).toEqual({ x: 0, y: 0, w: 3, h: 2 });
});

test('el ancla cae en el centro de la caja opaca, no en el del lienzo', () => {
  const d = def([['......', '......', '..aaaa', '..aaaa']]);
  const box = opaqueBox(d);
  const a = bossAnchor(d, box);
  expect(a.x * d.w).toBe(box.x + box.w / 2);
  expect(a.y * d.h).toBe(box.y + box.h / 2);
  // A drawing whose box is the whole canvas keeps its centre.
  const full = SPRITES['hive']!;
  expect(bossAnchor(full, opaqueBox(full))).toEqual({ x: 0.5, y: 0.5 });
});
