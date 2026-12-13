import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// The Windows app's bridge (apps/desktop/src-tauri/bridge.js; plan «Galaxy Survivor para Windows»): the shell injects
// it into every page it loads, and only on the game's own host, in the top frame, it leaves `window.galaxyDesktop` for
// the game (apps/web/src/pwa/desktop.ts). It runs here against a fake window and a fake Tauri, as the shell would run
// it: with its version written in.

// The shell injects the loading screen's scene and the bridge as one script (src/lib.rs), its version written in.
const read = (path: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), path), 'utf8');
const SOURCE = `${read('../start/scene.js')}\n${read('../src-tauri/bridge.js')}`.replaceAll('__VERSION__', '1.2.3');
const START = 'http://tauri.localhost/index.html';
const NOW = 1_765_000_000_000;
const EVENT = 'galaxy-desktop-fullscreen';

type FakeWindow = {
  top: unknown;
  location: { host: string; pathname: string; search: string; hash: string; replace: ReturnType<typeof vi.fn> };
  history: { state: unknown; replaceState: ReturnType<typeof vi.fn> };
  matchMedia: (q: string) => { matches: boolean };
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
    quit(): Promise<void>;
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
    close: vi.fn(async () => undefined),
  };
  return { core: { invoke: vi.fn(async () => undefined) }, window: { getCurrentWindow: () => current }, current };
}

/** A window of its own (a fresh document takes its events), on a host, maybe in a frame. */
function fakeWindow(host = 'galaxysurvivor.es', framed = false, search = ''): FakeWindow {
  const doc = document.implementation.createHTMLDocument('juego');
  const win: FakeWindow = {
    top: null,
    location: { host, pathname: '/galaxy', search, hash: '', replace: vi.fn() },
    history: { state: null, replaceState: vi.fn() },
    // Reduced motion: the screen ends at once, so each check reads the moment it goes.
    matchMedia: (q: string) => ({ matches: q.includes('reduce') }),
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

  test('quit cierra la ventana de la app', async () => {
    const win = fakeWindow();
    inject(win);
    await win.galaxyDesktop!.quit();
    expect(win.__TAURI__!.current.close).toHaveBeenCalledTimes(1);
  });

  test('quit sin Tauri o con un fallo responde sin romper', async () => {
    const win = fakeWindow();
    inject(win);
    win.__TAURI__!.current.close.mockRejectedValueOnce(new Error('not allowed'));
    await expect(win.galaxyDesktop!.quit()).resolves.toBeUndefined();
    delete win.__TAURI__;
    await expect(win.galaxyDesktop!.quit()).resolves.toBeUndefined();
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

// The loading screen (plan «Pantalla de carga de la app de Windows», 2026-12-13): the start page sends the window to
// the game with the time its screen started; the same screen goes on over the game until the game says it is ready
// and 5 s have passed since the start, then it fades into the game.
describe('la pantalla de carga encima del juego', () => {
  const sceneOf = (win: FakeWindow) => win.document.querySelector<HTMLElement>('[data-galaxy-scene]');
  const ready = (win: FakeWindow) => win.dispatchEvent(new Event('galaxy-ready'));
  const loaded = (win: FakeWindow, game = true) => {
    if (game) win.document.body.innerHTML = '<div id="root"></div>';
    win.document.dispatchEvent(new Event('DOMContentLoaded'));
  };
  const shown = (el: HTMLElement | null) => {
    for (let e = el; e; e = e.parentElement) if (e.style.display === 'none') return false;
    return el !== null;
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test('sin arranque no pinta nada', () => {
    const win = fakeWindow();
    inject(win);
    expect(sceneOf(win)).toBeNull();
    expect(win.history.replaceState).not.toHaveBeenCalled();
  });

  test('fuera del juego no pinta nada aunque traiga arranque', () => {
    const win = fakeWindow('hooks.stripe.com', false, `?arranque=${NOW - 2000}`);
    inject(win);
    expect(sceneOf(win)).toBeNull();
  });

  test('con arranque quita el parámetro y pinta la escena', () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 2000}&x=1`);
    win.location.hash = '#a';
    inject(win);
    expect(win.history.replaceState).toHaveBeenCalledWith(null, '', '/galaxy?x=1#a');
    expect(sceneOf(win)).not.toBeNull();
    expect(sceneOf(win)!.querySelector('[role="status"]')!.textContent).toBe('Cargando la estación');
    expect(sceneOf(win)!.textContent).toContain('Versión 1.2.3');
  });

  test('si el documento aún no tiene elementos, la pinta en cuanto aparece el primero', async () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 2000}`);
    const empty = document.implementation.createHTMLDocument('juego');
    empty.removeChild(empty.documentElement);
    win.document = empty;
    inject(win);
    expect(empty.querySelector('[data-galaxy-scene]')).toBeNull();
    empty.appendChild(empty.createElement('html'));
    await Promise.resolve();
    expect(empty.querySelector('[data-galaxy-scene]')).not.toBeNull();
  });

  test('espera al aviso del juego y a los 5 s del arranque', async () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 2000}`);
    inject(win);
    loaded(win);
    ready(win);
    await vi.advanceTimersByTimeAsync(2900);
    expect(sceneOf(win)).not.toBeNull();
    expect(sceneOf(win)!.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).not.toBe('100');
    await vi.advanceTimersByTimeAsync(200);
    expect(sceneOf(win)).toBeNull();
  });

  test('sin el aviso del juego no se va a los 5 s', async () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 2000}`);
    inject(win);
    loaded(win);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sceneOf(win)).not.toBeNull();
    expect(sceneOf(win)!.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('92');
  });

  test('si el juego avisa pasados los 5 s, se va enseguida', async () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 6000}`);
    inject(win);
    loaded(win);
    ready(win);
    await vi.advanceTimersByTimeAsync(100);
    expect(sceneOf(win)).toBeNull();
  });

  test('si lo cargado no es el juego, la estación no responde y Reintentar vuelve al inicio', async () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 2000}`);
    inject(win);
    loaded(win, false);
    const alert = sceneOf(win)!.querySelector<HTMLElement>('[role="alert"]')!;
    expect(shown(alert)).toBe(true);
    expect(alert.querySelector('h2')!.textContent).toBe('La estación no responde');
    alert.querySelector('button')!.click();
    expect(win.location.replace).toHaveBeenCalledWith(START);
  });

  test('y si nadie pulsa, vuelve al inicio a los 8 s', async () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 2000}`);
    inject(win);
    loaded(win, false);
    expect(sceneOf(win)!.textContent).toContain('Lo volvemos a intentar en 8 s');
    await vi.advanceTimersByTimeAsync(7900);
    expect(win.location.replace).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(win.location.replace).toHaveBeenCalledWith(START);
  });

  test('si el juego no avisa en 20 s pero está pintado, se funde igual', async () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 2000}`);
    inject(win);
    loaded(win);
    win.document.getElementById('root')!.append(win.document.createElement('main'));
    await vi.advanceTimersByTimeAsync(19_900);
    expect(sceneOf(win)).not.toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(sceneOf(win)).toBeNull();
  });

  test('si a los 20 s no hay nada pintado, la estación no responde', async () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 2000}`);
    inject(win);
    loaded(win);
    await vi.advanceTimersByTimeAsync(20_100);
    expect(shown(sceneOf(win)!.querySelector<HTMLElement>('[role="alert"]'))).toBe(true);
  });

  test('con una conexión lenta, espera a que el juego termine de llegar', async () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 2000}`);
    inject(win);
    // The game's code is still coming (its page has not finished loading): not a station down.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(shown(sceneOf(win)!.querySelector<HTMLElement>('[role="alert"]'))).toBe(false);
    loaded(win);
    ready(win);
    await vi.advanceTimersByTimeAsync(100);
    expect(sceneOf(win)).toBeNull();
    expect(win.location.replace).not.toHaveBeenCalled();
  });

  test('si la página del juego no termina de llegar en 2 min, la estación no responde', async () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 2000}`);
    inject(win);
    await vi.advanceTimersByTimeAsync(119_000);
    expect(shown(sceneOf(win)!.querySelector<HTMLElement>('[role="alert"]'))).toBe(false);
    await vi.advanceTimersByTimeAsync(2000);
    expect(shown(sceneOf(win)!.querySelector<HTMLElement>('[role="alert"]'))).toBe(true);
  });

  test('si el juego avisa durante la cuenta atrás, entra igual', async () => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${NOW - 2000}`);
    inject(win);
    loaded(win);
    await vi.advanceTimersByTimeAsync(20_100);
    const alert = sceneOf(win)!.querySelector<HTMLElement>('[role="alert"]')!;
    expect(shown(alert)).toBe(true);
    ready(win);
    await vi.advanceTimersByTimeAsync(100);
    expect(sceneOf(win)).toBeNull();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(win.location.replace).not.toHaveBeenCalled();
  });

  test.each([['abc'], [String(NOW + 60_000)], [String(NOW - 600_000)]])('un arranque sin sentido (%s) cuenta desde ahora', async (raw) => {
    const win = fakeWindow('galaxysurvivor.es', false, `?arranque=${raw}`);
    inject(win);
    expect(win.history.replaceState).toHaveBeenCalledWith(null, '', '/galaxy');
    loaded(win);
    ready(win);
    await vi.advanceTimersByTimeAsync(4900);
    expect(sceneOf(win)).not.toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(sceneOf(win)).toBeNull();
  });
});
