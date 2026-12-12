import 'pixi.js/unsafe-eval';
import { Application, Sprite, Texture } from 'pixi.js';
import { afterEach, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { createMosaicFilter } from '../../src/arena/stage/mosaic-filter';

// The death's pixel mosaic (probe-death.ts) in a real WebGL (plan «pulir los detalles», 2026-12-12): a square that
// crosses the right or bottom edge of what is filtered took its colour from past it. When the filter's texture is
// bigger than that (Pixi pools them by screen size: a window made smaller), it read blank pixels, so the last squares
// came out dark on a bright screen. Its middle is clamped inside what the filter was given.

let app: Application | null = null;
afterEach(() => {
  app?.destroy(true, { children: true });
  app = null;
  document.body.innerHTML = '';
});

test('el mosaico no oscurece los cuadros que cruzan el borde derecho o el de abajo de lo que filtra', async () => {
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  app = new Application();
  await app.init({ canvas, width: 640, height: 360, preference: 'webgl', background: 0x000000, antialias: false, preserveDrawingBuffer: true, autoDensity: false, resolution: 1 });
  const white = new Sprite(Texture.WHITE);
  // Smaller than the screen: the filter's texture (screen-sized) is bigger than what it filters.
  white.width = 580;
  white.height = 340;
  app.stage.addChild(white);
  const mosaic = createMosaicFilter();
  // 580 and 340 leave 20 and 4 px of a 56 px square: the last column's and row's middles (588, 364) fall past it.
  mosaic.block = 56;
  app.stage.filters = [mosaic.filter];
  app.render();
  if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: '__shots__/mosaico-borde.png', element: canvas });
  const copy = document.createElement('canvas');
  copy.width = 640;
  copy.height = 360;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0);
  const at = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[0]!;
  expect(at(290, 170)).toBeGreaterThan(240);
  expect(at(579, 170)).toBeGreaterThan(240);
  expect(at(290, 339)).toBeGreaterThan(240);
  expect(at(579, 339)).toBeGreaterThan(240);
  mosaic.destroy();
});
