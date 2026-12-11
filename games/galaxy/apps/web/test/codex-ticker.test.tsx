import { render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { SPRITES } from '../src/arena/sprites';

// The Códice's animation clock (1.1, C1; review of PR #315): a requestAnimationFrame stamp can be earlier than the
// moment the clock started (the frame began before the first drawing subscribed), and a drawing that leaves the page
// must stop being called. A negative time once asked a sprite for frame -1 and broke the page in Chromium.

let frames: FrameRequestCallback[] = [];
const flush = (now: number) => {
  const run = frames;
  frames = [];
  for (const cb of run) cb(now);
};

beforeEach(() => {
  vi.resetModules();
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.spyOn(performance, 'now').mockReturnValue(1000);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const animated = Object.entries(SPRITES).find(([, d]) => d.frames.length > 1 && d.fps > 0)![0];

test('el reloj del Códice nunca da un tiempo negativo aunque el fotograma empezara antes', async () => {
  const { onTick } = await import('../src/codex/ui/ticker');
  const seen: number[] = [];
  const stop = onTick((t) => seen.push(t));
  flush(990);
  flush(1016);
  stop();
  expect(seen).toHaveLength(2);
  for (const t of seen) expect(t).toBeGreaterThanOrEqual(0);
});

test('un dibujo pide siempre un fotograma que existe, también con un tiempo raro', async () => {
  const { frameAt } = await import('../src/codex/ui/draw');
  const n = SPRITES[animated]!.frames.length;
  for (const t of [-0.01, -3.7, Number.NaN, Number.POSITIVE_INFINITY, 0, 0.5, 123.456]) {
    const f = frameAt(animated, t);
    expect(Number.isInteger(f), `t=${t}`).toBe(true);
    expect(f, `t=${t}`).toBeGreaterThanOrEqual(0);
    expect(f, `t=${t}`).toBeLessThan(n);
  }
});

test('un sprite animado de una tarjeta no rompe con un fotograma que empezó antes, y deja de dibujarse al desmontarlo', async () => {
  // The card is on screen: the observer says so at once.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private cb: IntersectionObserverCallback) {}
      observe() {
        this.cb([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
      }
      disconnect() {}
    },
  );
  // Every frame the card asks for, recorded on its way to the real drawing.
  const asked = vi.fn();
  vi.doMock('../src/arena/sprites', async (original) => {
    const real = await original<typeof import('../src/arena/sprites')>();
    return {
      ...real,
      spriteDataUrl: (id: string, scale?: number, frame?: number) => {
        asked(id, scale, frame);
        return real.spriteDataUrl(id, scale, frame);
      },
    };
  });
  const { Art } = await import('../src/codex/ui/Art');
  const view = render(<Art art={{ kind: 'sprite', sprite: animated }} locked={false} scale={2} tone="red" />);
  expect(frames.length).toBeGreaterThan(0);
  expect(() => flush(990)).not.toThrow();
  expect(() => flush(1400)).not.toThrow();
  for (const [, , frame] of asked.mock.calls) {
    expect(frame ?? 0).toBeGreaterThanOrEqual(0);
    expect(frame ?? 0).toBeLessThan(SPRITES[animated]!.frames.length);
  }
  view.unmount();
  asked.mockClear();
  flush(2000);
  flush(2600);
  expect(asked).not.toHaveBeenCalled();
}, 30_000);
