import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';

// The Windows app's bridge (apps/desktop/src-tauri/bridge.js; plan «Galaxy Survivor para Windows»): the shell injects
// it into every page it loads, and only on the game's own host, in the top frame, it leaves `window.galaxyDesktop` for
// the game (apps/web/src/pwa/desktop.ts). It runs here against a fake window and a fake Tauri, as the shell would run
// it: with its version written in.

const SOURCE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src-tauri/bridge.js'), 'utf8').replaceAll('__VERSION__', '1.2.3');
const EVENT = 'galaxy-desktop-fullscreen';

type FakeWindow = {
  top: unknown;
  location: { host: string };
  document: Document;
  CustomEvent: typeof CustomEvent;
  addEventListener: Document['addEventListener'];
  removeEventListener: Document['removeEventListener'];
  dispatchEvent: Document['dispatchEvent'];
  galaxyDesktop?: {
    version: string;
    fullscreen(): Promise<boolean>;
    setFullscreen(on: boolean): Promise<boolean>;
    guard(on: boolean): void;
  };
  __TAURI__?: ReturnType<typeof fakeTauri>;
};

/** What the page sees of Tauri with `withGlobalTauri`: its window's full screen and `invoke`. */
function fakeTauri(start = true) {
  let on = start;
  const current = {
    isFullscreen: vi.fn(async () => on),
    setFullscreen: vi.fn(async (next: boolean) => {
      on = next;
    }),
  };
  return { core: { invoke: vi.fn(async () => undefined) }, window: { getCurrentWindow: () => current }, current };
}

/** A window of its own (a fresh document takes its events), on a host, maybe in a frame. */
function fakeWindow(host = 'galaxysurvivor.es', framed = false): FakeWindow {
  const doc = document.implementation.createHTMLDocument('juego');
  const win: FakeWindow = {
    top: null,
    location: { host },
    document: doc,
    CustomEvent,
    addEventListener: doc.addEventListener.bind(doc),
    removeEventListener: doc.removeEventListener.bind(doc),
    dispatchEvent: doc.dispatchEvent.bind(doc),
    __TAURI__: fakeTauri(),
  };
  win.top = framed ? {} : win;
  return win;
}

function inject(win: FakeWindow) {
  new Function('window', SOURCE)(win);
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('el puente de la app de Windows', () => {
  test('en el juego deja el puente con la versión de la app', () => {
    const win = fakeWindow();
    inject(win);
    expect(win.galaxyDesktop?.version).toBe('1.2.3');
    expect(Object.isFrozen(win.galaxyDesktop)).toBe(true);
  });

  test('en otra web, o dentro de un marco, no deja nada', () => {
    const other = fakeWindow('hooks.stripe.com');
    inject(other);
    expect(other.galaxyDesktop).toBeUndefined();
    const framed = fakeWindow('galaxysurvivor.es', true);
    inject(framed);
    expect(framed.galaxyDesktop).toBeUndefined();
  });

  test('no se pone dos veces', () => {
    const win = fakeWindow();
    inject(win);
    const first = win.galaxyDesktop;
    inject(win);
    expect(win.galaxyDesktop).toBe(first);
  });

  test('lee y cambia la pantalla completa de la ventana, y avisa con su evento', async () => {
    const win = fakeWindow();
    inject(win);
    const heard: unknown[] = [];
    win.addEventListener(EVENT, (e) => heard.push((e as CustomEvent).detail));
    expect(await win.galaxyDesktop!.fullscreen()).toBe(true);
    expect(await win.galaxyDesktop!.setFullscreen(false)).toBe(false);
    expect(win.__TAURI__!.current.setFullscreen).toHaveBeenLastCalledWith(false);
    expect(heard).toEqual([false]);
  });

  test('F11 cambia la pantalla completa, y el juego no la ve', async () => {
    const win = fakeWindow();
    inject(win);
    const heard: unknown[] = [];
    win.addEventListener(EVENT, (e) => heard.push((e as CustomEvent).detail));
    const game = vi.fn();
    win.document.body.addEventListener('keydown', game);
    const press = new KeyboardEvent('keydown', { key: 'F11', code: 'F11', bubbles: true, cancelable: true });
    win.document.body.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    expect(game).not.toHaveBeenCalled();
    await flush();
    expect(win.__TAURI__!.current.setFullscreen).toHaveBeenLastCalledWith(false);
    expect(heard).toEqual([false]);
    // Held down, it does not flicker.
    win.document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F11', code: 'F11', bubbles: true, cancelable: true, repeat: true }));
    await flush();
    expect(win.__TAURI__!.current.setFullscreen).toHaveBeenCalledTimes(1);
  });

  test('las demás teclas llegan al juego como siempre', () => {
    const win = fakeWindow();
    inject(win);
    const press = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
    win.document.body.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(false);
  });

  test('si la ventana cambia de tamaño, avisa del estado de la pantalla completa', async () => {
    const win = fakeWindow();
    inject(win);
    const heard: unknown[] = [];
    win.addEventListener(EVENT, (e) => heard.push((e as CustomEvent).detail));
    win.dispatchEvent(new Event('resize'));
    await flush();
    expect(heard).toEqual([true]);
  });

  test('guard le dice a la app si hay una incursión en marcha, y un fallo no sale de ahí', async () => {
    const win = fakeWindow();
    inject(win);
    win.galaxyDesktop!.guard(true);
    win.galaxyDesktop!.guard(false);
    expect(win.__TAURI__!.core.invoke.mock.calls).toEqual([
      ['set_guard', { on: true }],
      ['set_guard', { on: false }],
    ]);
    win.__TAURI__!.core.invoke.mockRejectedValueOnce(new Error('denied'));
    expect(() => win.galaxyDesktop!.guard(true)).not.toThrow();
    delete win.__TAURI__;
    expect(() => win.galaxyDesktop!.guard(true)).not.toThrow();
    await flush();
  });

  test('el menú del clic derecho de WebView2 no sale, salvo en los campos de texto', () => {
    const win = fakeWindow();
    inject(win);
    const onCanvas = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    win.document.body.dispatchEvent(onCanvas);
    expect(onCanvas.defaultPrevented).toBe(true);
    const input = win.document.createElement('input');
    win.document.body.append(input);
    const onInput = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    input.dispatchEvent(onInput);
    expect(onInput.defaultPrevented).toBe(false);
  });
});
