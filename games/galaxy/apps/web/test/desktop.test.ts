import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DESKTOP_FULLSCREEN_EVENT, desktopApp, guardClose } from '../src/pwa/desktop';
import { enterFullscreen, exitFullscreen, fullscreenAvailable, useFullscreen } from '../src/pwa/fullscreen';

// The Windows app (plan «Galaxy Survivor para Windows», 2026-12-13): its shell puts `window.galaxyDesktop` on the
// game's host, and the game uses it for full screen (the app window's own) and to ask before closing during a run.

type Bridge = {
  version: string;
  fullscreen: ReturnType<typeof vi.fn>;
  setFullscreen: ReturnType<typeof vi.fn>;
  guard: ReturnType<typeof vi.fn>;
};

/** The shell's bridge as bridge.js leaves it: full screen it starts in, and its change event. */
function fakeApp(on = true): Bridge {
  let state = on;
  const app: Bridge = {
    version: '1.0.0',
    fullscreen: vi.fn(async () => state),
    setFullscreen: vi.fn(async (next: boolean) => {
      state = next;
      window.dispatchEvent(new CustomEvent(DESKTOP_FULLSCREEN_EVENT, { detail: next }));
      return next;
    }),
    guard: vi.fn(),
  };
  (window as unknown as { galaxyDesktop?: unknown }).galaxyDesktop = app;
  return app;
}

afterEach(() => {
  delete (window as unknown as { galaxyDesktop?: unknown }).galaxyDesktop;
  vi.restoreAllMocks();
});

describe('la app de Windows', () => {
  test('en el navegador no hay app', () => {
    expect(desktopApp()).toBeNull();
    guardClose(true);
  });

  test('dentro de la app el juego la reconoce', () => {
    const app = fakeApp();
    expect(desktopApp()).toBe(app);
  });

  test('un objeto que no es el puente no cuenta como app', () => {
    (window as unknown as { galaxyDesktop?: unknown }).galaxyDesktop = { version: '1.0.0' };
    expect(desktopApp()).toBeNull();
  });

  test('avisa a la app de que hay una incursión en marcha, y si el puente falla no pasa nada', () => {
    const app = fakeApp();
    guardClose(true);
    guardClose(false);
    expect(app.guard.mock.calls).toEqual([[true], [false]]);
    app.guard.mockImplementation(() => {
      throw new Error('gone');
    });
    expect(() => guardClose(true)).not.toThrow();
  });
});

describe('pantalla completa dentro de la app', () => {
  test('siempre se puede, aunque no haya Fullscreen API', () => {
    expect(fullscreenAvailable()).toBe(false);
    fakeApp();
    expect(fullscreenAvailable()).toBe(true);
  });

  test('entrar y salir mueven la ventana de la app, no la página', async () => {
    const app = fakeApp(false);
    const request = vi.fn();
    Object.defineProperty(document.documentElement, 'requestFullscreen', { value: request, configurable: true });
    await enterFullscreen();
    expect(app.setFullscreen).toHaveBeenLastCalledWith(true);
    await exitFullscreen();
    expect(app.setFullscreen).toHaveBeenLastCalledWith(false);
    expect(request).not.toHaveBeenCalled();
    delete (document.documentElement as unknown as Record<string, unknown>)['requestFullscreen'];
  });

  test('el estado sigue a la ventana: el de partida, F11 y el interruptor', async () => {
    const app = fakeApp(true);
    const { result } = renderHook(() => useFullscreen());
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toBe(true);
    // F11 in the shell: bridge.js says so with its event.
    act(() => {
      window.dispatchEvent(new CustomEvent(DESKTOP_FULLSCREEN_EVENT, { detail: false }));
    });
    expect(result.current).toBe(false);
    await act(async () => {
      await enterFullscreen();
    });
    expect(app.setFullscreen).toHaveBeenLastCalledWith(true);
    expect(result.current).toBe(true);
  });
});
