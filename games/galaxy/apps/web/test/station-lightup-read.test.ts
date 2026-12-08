import { afterEach, expect, test, vi } from 'vitest';
import { stripPixels } from '../src/station/RoomLightup';

// The room lighting up reads the working room's pixels to find its lamps. On a canvas on the GPU that read waits for
// every frame the GPU still has queued: with another page drawing (a software GPU in the CI, a busy one on a slow
// computer) it froze the Estación for seconds and the light-up skipped to its end. The strip is read from a canvas kept
// in memory (`willReadFrequently`).

afterEach(() => {
  vi.restoreAllMocks();
});

test('los píxeles de la sala arreglada se leen de un lienzo en memoria', () => {
  const options: unknown[] = [];
  const read = vi.fn(() => ({ data: new Uint8ClampedArray(4 * 128 * 44), width: 128, height: 44 }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, _kind: string, o?: unknown) {
    options.push(o ?? null);
    return { drawImage: () => undefined, getImageData: read } as unknown as CanvasRenderingContext2D;
  } as typeof HTMLCanvasElement.prototype.getContext);
  const strip = { naturalWidth: 128, naturalHeight: 44 } as HTMLImageElement;
  const px = stripPixels(strip);
  expect(options).toEqual([{ willReadFrequently: true }]);
  expect(read).toHaveBeenCalledWith(0, 0, 128, 44);
  expect(px).toEqual({ data: expect.any(Uint8ClampedArray), w: 128, h: 44 });
});

test('sin lienzo no hay píxeles y la sala solo cambia en el destello', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  expect(stripPixels({ naturalWidth: 128, naturalHeight: 44 } as HTMLImageElement)).toBeNull();
});
