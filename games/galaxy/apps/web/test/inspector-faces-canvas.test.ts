import type { PulledGalaxy } from '@galaxy/shared';
import { afterEach, expect, test, vi } from 'vitest';
import { drawBrailleNormal, drawBrailleRelief } from '../src/cards/braille-dots';
import { inspectorFaces } from '../src/inspector/textures';

// The 3D inspector's faces (front, chips, relief, back, mask, haze) are drawn once on 2D canvases and handed to WebGL
// as textures: nothing shows them on screen. On a canvas on the GPU every one of those drawings went through the GPU,
// and a software one (the CI, a computer without acceleration) took over a second to open a card while it froze the
// other pages. They are drawn in memory (`willReadFrequently`); the braille relief's own layers follow the canvas they
// are drawn on, so a face in memory never reads back from the GPU and a card on screen keeps its GPU.

/** Every 2D context asked for, with its options. */
const asked: unknown[] = [];

/** A 2D context that accepts any drawing (jsdom has no canvas) and says the options it was created with. */
function fakeContext(options: unknown): CanvasRenderingContext2D {
  const state: Record<PropertyKey, unknown> = {};
  const gradient = { addColorStop: () => undefined };
  return new Proxy(state, {
    get(t, key) {
      if (key in t) return t[key];
      if (key === 'getContextAttributes') return () => ({ alpha: true, willReadFrequently: false, ...(options as object) });
      if (key === 'measureText') return (s: string) => ({ width: s.length * 10, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 2 });
      if (key === 'createImageData' || key === 'getImageData') {
        return (...a: number[]) => {
          const [w, h] = a.length >= 4 ? [a[2]!, a[3]!] : [a[0]!, a[1]!];
          return { data: new Uint8ClampedArray(4 * w * h), width: w, height: h };
        };
      }
      if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createConicGradient') return () => gradient;
      if (key === 'createPattern') return () => ({ setTransform: () => undefined });
      if (key === 'filter') return 'none';
      if (key === 'canvas') return undefined;
      return () => undefined;
    },
    set(t, key, v) {
      t[key] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function spyCanvas(): void {
  // A canvas that blurs, so the relief's glow layer is drawn too.
  const Context = function () {} as unknown as { prototype: Record<string, unknown> };
  Context.prototype['filter'] = 'none';
  vi.stubGlobal('CanvasRenderingContext2D', Context);
  vi.stubGlobal('Path2D', class {
    moveTo() {}
    arc() {}
    rect() {}
    roundRect() {}
    closePath() {}
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, _kind: string, options?: unknown) {
    asked.push(options ?? null);
    return fakeContext(options ?? {});
  } as typeof HTMLCanvasElement.prototype.getContext);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  asked.length = 0;
});

const galaxy = (finish: PulledGalaxy['finish']): PulledGalaxy & { level: number } => ({
  id: 'g1',
  seed: '424242',
  tier: 'legendary',
  finish,
  traits: { palette: 'ember' },
  name: 'Kathra',
  designation: 'GX-ABC123',
  featured: false,
  level: 2,
});

test('las caras del inspector 3D se dibujan en lienzos en memoria, también el relieve braille', () => {
  spyCanvas();
  // A text with raised dots, so the back's relief draws its glow layer too.
  const text = ['⣿⠁⠂⠄', '⢀⠈⠐⠠'].join('\n');
  for (const finish of ['normal', 'braille', 'corrupt'] as const) inspectorFaces(galaxy(finish), text, { inverted: false, reduced: false });
  inspectorFaces(galaxy('holo'), text, { inverted: true, reduced: true });
  expect(asked.length).toBeGreaterThan(0);
  for (const options of asked) expect(options).toEqual({ willReadFrequently: true });
});

test('las capas del relieve braille siguen al lienzo en que se dibujan: una carta en pantalla sigue en la GPU', () => {
  spyCanvas();
  const box = { x: 0, y: 0, w: 300, h: 300 };
  const onScreen = document.createElement('canvas').getContext('2d')!;
  drawBrailleRelief(onScreen, '⣿⠁⠂\n⢀⠈⠐', box, { colors: ['#ffc94a', '#6fb7ff'], glow: 0.6 });
  drawBrailleNormal(onScreen, '⣿⠁⠂\n⢀⠈⠐', box);
  expect(asked.length).toBeGreaterThan(1);
  for (const options of asked) expect(options).toBeNull();
});
