import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ME_KEY } from '../src/auth/useMe';
import { DESKTOP_FULLSCREEN_EVENT, DESKTOP_READY_EVENT, announceReady, desktopApp, guardClose } from '../src/pwa/desktop';
import { ReadySignal } from '../src/pwa/ReadySignal';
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

// The app's loading screen (plan «Pantalla de carga de la app de Windows», 2026-12-13) stays over the game until it
// hears that the game's first real screen (the title or the sign-in, never the session's wait) is painted.

/** A window of its own with the app's bridge and frames that run only when the test says. */
function appWindow() {
  const frames: FrameRequestCallback[] = [];
  const win = Object.assign(new EventTarget(), {
    galaxyDesktop: fakeBridgeShape(),
    requestAnimationFrame: (cb: FrameRequestCallback) => frames.push(cb),
  }) as unknown as Window;
  const heard = vi.fn();
  win.addEventListener(DESKTOP_READY_EVENT, heard);
  const frame = () => frames.splice(0).forEach((cb) => cb(0));
  return { win, heard, frame };
}

function fakeBridgeShape() {
  return { version: '1.0.2', fullscreen: async () => true, setFullscreen: async (on: boolean) => on, guard: () => undefined };
}

const twoFrames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

describe('el aviso de listo para la app de Windows', () => {
  test('el aviso se llama galaxy-ready', () => {
    expect(DESKTOP_READY_EVENT).toBe('galaxy-ready');
  });

  test('fuera de la app no avisa de nada', async () => {
    const heard = vi.fn();
    window.addEventListener(DESKTOP_READY_EVENT, heard);
    announceReady();
    await twoFrames();
    await twoFrames();
    window.removeEventListener(DESKTOP_READY_EVENT, heard);
    expect(heard).not.toHaveBeenCalled();
  });

  test('en la app avisa una sola vez y ya pintado', () => {
    const { win, heard, frame } = appWindow();
    announceReady(win);
    announceReady(win);
    expect(heard).not.toHaveBeenCalled();
    frame();
    expect(heard).not.toHaveBeenCalled();
    frame();
    frame();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  test('la primera pantalla avisa al dejar la espera de la sesión', async () => {
    fakeApp();
    const heard = vi.fn();
    window.addEventListener(DESKTOP_READY_EVENT, heard);
    const client = new QueryClient();
    client.setQueryData(ME_KEY, null);
    render(createElement(QueryClientProvider, { client }, createElement(ReadySignal)));
    await twoFrames();
    await twoFrames();
    window.removeEventListener(DESKTOP_READY_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
