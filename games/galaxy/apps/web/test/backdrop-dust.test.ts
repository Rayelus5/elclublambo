import { afterEach, expect, test, vi } from 'vitest';
import { dustImage } from '../src/scene/GalaxyBackdrop';

// The access backdrop's dust is painted pixel by pixel and read back as an image (`toDataURL`): nothing shows its
// canvas. On the GPU that read waits for every frame the GPU still has queued, and on a software one (the CI, a computer
// without acceleration) it froze the page while another one drew. It is painted in memory (`willReadFrequently`).

afterEach(() => {
  vi.restoreAllMocks();
});

test('el polvo del fondo se pinta en un lienzo en memoria, que se lee sin esperar a la GPU', () => {
  const options: unknown[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, _kind: string, o?: unknown) {
    options.push(o ?? null);
    return {
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(4 * w * h), width: w, height: h }),
      putImageData: () => undefined,
    } as unknown as CanvasRenderingContext2D;
  } as typeof HTMLCanvasElement.prototype.getContext);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,');
  expect(dustImage()).toBe('url(data:image/png;base64,)');
  expect(options).toEqual([{ willReadFrequently: true }]);
});

test('sin lienzo no hay polvo', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  expect(dustImage()).toBe('none');
});
