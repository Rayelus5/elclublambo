import { afterEach, expect, test, vi } from 'vitest';
import { rasterize, SPRITES, spriteDataUrl, spriteSilhouetteUrl } from '../src/arena/sprites';

// A sprite turned into an image URL (the world cards' glyph, the hangar, the Códice's silhouettes) is drawn on a canvas
// that is only read back. Reading a canvas on the GPU waits for every frame the GPU still has queued: with the arena
// drawing, the beacon's card froze the page for seconds on a software GPU (the CI, lote 1.1). Those canvases stay in
// memory (`willReadFrequently`); the ones drawn again on screen (the Códice's frames) stay as they were.

const contexts: unknown[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  contexts.length = 0;
});

function spyCanvas(): void {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, _kind: string, options?: unknown) {
    contexts.push(options ?? null);
    return null;
  } as typeof HTMLCanvasElement.prototype.getContext);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,');
}

test('un sprite que se vuelve imagen se dibuja en un lienzo en memoria, que se lee sin esperar a la GPU', () => {
  spyCanvas();
  const id = Object.keys(SPRITES)[0]!;
  spriteDataUrl(id, 7, 0);
  spriteSilhouetteUrl(id, 7, 0);
  expect(contexts.length).toBeGreaterThan(0);
  for (const options of contexts) expect(options).toEqual({ willReadFrequently: true });
});

test('un sprite que se vuelve a dibujar en pantalla no cambia de lienzo', () => {
  spyCanvas();
  rasterize(SPRITES[Object.keys(SPRITES)[0]!]!, 0, 2);
  expect(contexts.length).toBeGreaterThan(0);
  for (const options of contexts) expect(options).toEqual({ willReadFrequently: false });
});
