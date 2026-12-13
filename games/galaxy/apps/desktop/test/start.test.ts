import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// The Windows app's start page (apps/desktop/start; plans «Galaxy Survivor para Windows» and «Pantalla de carga de la
// app de Windows», 2026-12-13): bundled with the shell, it draws the loading screen «Salto», checks that the station
// answers (and tells no connection from a station down), lets the shell update itself (only there, so an update never
// interrupts a run), and hands the window to the game with the time the screen started, so the game's page goes on
// with the same bar. Its scripts run here with the page's own markup and fake shell calls.

const read = (path: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), path), 'utf8');
const SCRIPTS = read('../start/scene.js') + '\n' + read('../start/start.js');
const BODY = new DOMParser().parseFromString(read('../start/index.html'), 'text/html').body.innerHTML;
// With its slash: the server sends /galaxy to /galaxy/ with a 308 that drops the query, and with it `arranque`.
const GAME = 'https://galaxysurvivor.es/galaxy/';
const HEALTH = 'https://galaxysurvivor.es/galaxy/api/health';
const PROBE = 'https://galaxysurvivor.es/galaxy/favicon.svg';
const T0 = 1_765_000_000_000;

type Health = 'ok' | 'down' | 'offline';
type Deps = {
  health: ReturnType<typeof vi.fn<() => Promise<Health>>>;
  checkUpdate: ReturnType<typeof vi.fn>;
  installUpdate: ReturnType<typeof vi.fn>;
  go: ReturnType<typeof vi.fn>;
  wait: (ms: number) => Promise<void>;
  now: () => number;
  version: () => Promise<string>;
};
type Start = {
  start(deps: Deps): Promise<string>;
  health(fetch: (url: string, init: RequestInit) => Promise<Response>): Promise<Health>;
};

function page(): Start {
  document.body.innerHTML = BODY;
  delete (window as unknown as { galaxyStart?: unknown }).galaxyStart;
  new Function(SCRIPTS)();
  return (window as unknown as { galaxyStart: Start }).galaxyStart;
}

function deps(over: Partial<Deps> = {}): Deps {
  return {
    health: vi.fn(async (): Promise<Health> => 'ok'),
    checkUpdate: vi.fn(async () => null),
    installUpdate: vi.fn(async () => undefined),
    go: vi.fn(),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    version: async () => '1.0.2',
    ...over,
  };
}

const scene = () => document.querySelector<HTMLElement>('[data-galaxy-scene]');
const alertBox = () => document.querySelector<HTMLElement>('[role="alert"]')!;
const statusLine = () => document.querySelector<HTMLElement>('[role="status"]')!;
const percent = () => document.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow');
const shown = (el: HTMLElement) => {
  for (let e: HTMLElement | null = el; e; e = e.parentElement) if (e.style.display === 'none') return false;
  return true;
};
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  // Reduced motion: the bar jumps to where it goes, so each check reads it at once.
  window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  scene()?.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('la página de inicio de la app de Windows', () => {
  test('sin la app alrededor no arranca sola', () => {
    page();
    expect(scene()).toBeNull();
  });

  test('pinta la escena con la versión de la app', async () => {
    void page().start(deps({ health: vi.fn(() => new Promise<Health>(() => {})) }));
    await settle();
    expect(scene()).not.toBeNull();
    expect(scene()!.textContent).toContain('Versión 1.0.2');
    expect(statusLine().textContent).toBe('Comprobando la señal');
  });

  test('la barra avanza sola con cada paso, sin pasar de lo que falta', async () => {
    let answer: (h: Health) => void = () => {};
    const d = deps({ health: vi.fn(() => new Promise<Health>((r) => (answer = r))), checkUpdate: vi.fn(() => new Promise(() => {})) });
    void page().start(d);
    await settle();
    await vi.advanceTimersByTimeAsync(3000);
    expect(percent()).toBe('18');
    answer('ok');
    await vi.advanceTimersByTimeAsync(1000);
    expect(percent()).toBe('36');
    expect(statusLine().textContent).toBe('Buscando actualizaciones');
  });

  test('con estación y sin versión nueva, pasa al juego con la hora de arranque', async () => {
    const d = deps();
    void page().start(d);
    await settle();
    await vi.advanceTimersByTimeAsync(10);
    expect(d.go).toHaveBeenCalledWith(`${GAME}?arranque=${T0}`);
    expect(new URL(d.go.mock.calls[0]![0] as string).pathname).toBe('/galaxy/');
  });

  test('tras mucho rato sin conexión, el juego cuenta como mucho un minuto', async () => {
    const d = deps({ health: vi.fn<() => Promise<Health>>().mockResolvedValueOnce('offline').mockResolvedValue('ok') });
    // Every countdown ends in another failure until the player comes back.
    let online = false;
    d.health.mockImplementation(async () => (online ? 'ok' : 'offline'));
    void page().start(d);
    await settle();
    await vi.advanceTimersByTimeAsync(200_000);
    online = true;
    alertBox().querySelector('button')!.click();
    await settle();
    await vi.advanceTimersByTimeAsync(10);
    expect(d.go).toHaveBeenCalledTimes(1);
    const at = Number(new URL(d.go.mock.calls[0]![0] as string).searchParams.get('arranque'));
    expect(Date.now() - at).toBeLessThanOrEqual(60_010);
    expect(Date.now() - at).toBeGreaterThanOrEqual(60_000);
  });

  test('sin red dice «Sin conexión» y vuelve a probar a los 8 s', async () => {
    const d = deps({ health: vi.fn<() => Promise<Health>>().mockResolvedValueOnce('offline').mockResolvedValue('ok') });
    void page().start(d);
    await settle();
    expect(shown(alertBox())).toBe(true);
    expect(alertBox().querySelector('h2')!.textContent).toBe('Sin conexión');
    expect(alertBox().textContent).toContain('Lo volvemos a intentar en 8 s');
    await vi.advanceTimersByTimeAsync(1000);
    expect(alertBox().textContent).toContain('Lo volvemos a intentar en 7 s');
    expect(d.health).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(7000);
    expect(d.health).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10);
    expect(d.go).toHaveBeenCalledTimes(1);
    expect(shown(alertBox())).toBe(false);
  });

  test('con red pero sin estación dice «La estación no responde» y vuelve a probar', async () => {
    const d = deps({ health: vi.fn<() => Promise<Health>>().mockResolvedValueOnce('down').mockResolvedValue('ok') });
    void page().start(d);
    await settle();
    expect(alertBox().querySelector('h2')!.textContent).toBe('La estación no responde');
    await vi.advanceTimersByTimeAsync(8000);
    expect(d.health).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10);
    expect(d.go).toHaveBeenCalledTimes(1);
  });

  test('Reintentar prueba al momento', async () => {
    const d = deps({ health: vi.fn<() => Promise<Health>>().mockResolvedValueOnce('offline').mockReturnValue(new Promise<Health>(() => {})) });
    void page().start(d);
    await settle();
    alertBox().querySelector('button')!.click();
    await settle();
    expect(d.health).toHaveBeenCalledTimes(2);
    expect(alertBox().textContent).toContain('Probando la señal');
    // The old countdown is over: no third try on its own.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(d.health).toHaveBeenCalledTimes(2);
  });

  test('una versión nueva enseña «Actualizando la app» con la descarga en la barra', async () => {
    const d = deps({
      checkUpdate: vi.fn(async () => '1.0.3'),
      installUpdate: vi.fn((onProgress: (done: number, total: number | null) => void) => {
        onProgress(50, 100);
        return new Promise(() => {});
      }),
    });
    void page().start(d);
    await settle();
    await vi.advanceTimersByTimeAsync(10);
    expect(statusLine().textContent).toBe('Actualizando la app');
    expect(scene()!.textContent).toContain('Se abrirá sola al terminar');
    expect(percent()).toBe('50');
    await vi.advanceTimersByTimeAsync(5000);
    expect(percent()).toBe('50');
    expect(d.go).not.toHaveBeenCalled();
  });

  test('si buscar la versión tarda más de 4 s, pasa al juego', async () => {
    const d = deps({ checkUpdate: vi.fn(() => new Promise(() => {})) });
    void page().start(d);
    await settle();
    await vi.advanceTimersByTimeAsync(3900);
    expect(d.go).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(d.go).toHaveBeenCalledWith(`${GAME}?arranque=${T0}`);
  });

  test('si la actualización falla, pasa al juego', async () => {
    const d = deps({ checkUpdate: vi.fn(async () => '1.0.3'), installUpdate: vi.fn(async () => Promise.reject(new Error('red'))) });
    void page().start(d);
    await settle();
    await vi.advanceTimersByTimeAsync(10);
    expect(d.go).toHaveBeenCalledTimes(1);
  });

  test('sin versión de la app, la esquina queda vacía y todo sigue', async () => {
    const d = deps({ version: () => Promise.reject(new Error('ipc')) });
    void page().start(d);
    await settle();
    await vi.advanceTimersByTimeAsync(10);
    expect(scene()!.textContent).not.toContain('Versión');
    expect(d.go).toHaveBeenCalledTimes(1);
  });
});

describe('cómo sabe la app si hay estación', () => {
  const ok = { ok: true, status: 200 } as Response;
  const fail = { ok: false, status: 503 } as Response;
  const opaque = { ok: false, status: 0, type: 'opaque' } as Response;
  const refuse = () => Promise.reject(new TypeError('Failed to fetch'));

  test.each([
    ['la estación responde', [() => Promise.resolve(ok)], 'ok'],
    ['la estación dice que no está bien', [() => Promise.resolve(fail)], 'down'],
    ['la estación no da su respuesta pero hay red', [refuse, () => Promise.resolve(opaque)], 'down'],
    ['no hay red', [refuse, refuse], 'offline'],
  ] as const)('%s', async (_name, answers, expected) => {
    const fetch = vi.fn();
    for (const a of answers) fetch.mockImplementationOnce(a);
    await expect(page().health(fetch)).resolves.toBe(expected);
    expect(fetch.mock.calls[0]).toEqual([HEALTH, { mode: 'cors', cache: 'no-store' }]);
    if (answers.length > 1) expect(fetch.mock.calls[1]).toEqual([PROBE, { mode: 'no-cors', cache: 'no-store' }]);
  });

  test('una estación que no contesta en 8 s cuenta como sin respuesta', async () => {
    const fetch = vi.fn((url: string) => (url === HEALTH ? new Promise<Response>(() => {}) : Promise.resolve(opaque)));
    const answer = page().health(fetch);
    await vi.advanceTimersByTimeAsync(8000);
    await expect(answer).resolves.toBe('down');
  });
});
