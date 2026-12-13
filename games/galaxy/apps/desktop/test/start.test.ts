import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// The Windows app's start page (apps/desktop/start; plan «Galaxy Survivor para Windows»): bundled with the shell, it
// checks that galaxysurvivor.es answers, lets the shell update itself (only there, so an update never interrupts a
// run), and hands the window to the game. Without a connection it says so and keeps trying. Its script runs here with
// the page's own markup and fake shell calls.

const read = (path: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), path), 'utf8');
const SCRIPT = read('../start/start.js');
const BODY = new DOMParser().parseFromString(read('../start/index.html'), 'text/html').body.innerHTML;
const GAME = 'https://galaxysurvivor.es/galaxy';

type Deps = {
  probe: ReturnType<typeof vi.fn>;
  checkUpdate: ReturnType<typeof vi.fn>;
  installUpdate: ReturnType<typeof vi.fn>;
  go: ReturnType<typeof vi.fn>;
  wait: (ms: number) => Promise<void>;
};
type Start = { start(deps: Deps): Promise<string>; run(deps: Deps): Promise<string> };

function page(): Start {
  document.body.innerHTML = BODY;
  delete (window as unknown as { galaxyStart?: unknown }).galaxyStart;
  new Function(SCRIPT)();
  return (window as unknown as { galaxyStart: Start }).galaxyStart;
}

function deps(over: Partial<Deps> = {}): Deps {
  return {
    probe: vi.fn(async () => true),
    checkUpdate: vi.fn(async () => null),
    installUpdate: vi.fn(async () => undefined),
    go: vi.fn(),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    ...over,
  };
}

const view = () => document.body.dataset.view;
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
  delete document.body.dataset.view;
});

describe('la página de inicio de la app de Windows', () => {
  test('sin la app alrededor no arranca sola', () => {
    page();
    expect(view()).toBeUndefined();
  });

  test('con conexión y sin versión nueva, abre el juego', async () => {
    const d = deps();
    expect(await page().start(d)).toBe('game');
    expect(d.go).toHaveBeenCalledWith(GAME);
    expect(d.installUpdate).not.toHaveBeenCalled();
  });

  test('sin conexión dice «Sin conexión» y lo vuelve a intentar sola', async () => {
    const d = deps({ probe: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true) });
    expect(await page().start(d)).toBe('offline');
    expect(view()).toBe('offline');
    expect(document.querySelector('[data-view-of="offline"] h1')?.textContent).toBe('Sin conexión');
    expect(d.go).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    await settle();
    expect(d.go).toHaveBeenCalledWith(GAME);
  });

  test('«Reintentar» lo intenta al momento, sin esperar a la vuelta sola', async () => {
    const d = deps({ probe: vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true) });
    await page().start(d);
    document.querySelector<HTMLButtonElement>('#retry')!.click();
    await settle();
    expect(d.go).toHaveBeenCalledTimes(1);
    // The automatic try that was waiting does nothing more.
    await vi.advanceTimersByTimeAsync(10_000);
    await settle();
    expect(d.go).toHaveBeenCalledTimes(1);
  });

  test('con versión nueva enseña la actualización con su progreso y la instala', async () => {
    let progress: (downloaded: number, total: number | null) => void = () => {};
    const d = deps({
      checkUpdate: vi.fn(async () => '1.0.1'),
      installUpdate: vi.fn((onProgress: typeof progress) => {
        progress = onProgress;
        return new Promise(() => {});
      }),
    });
    void page().start(d);
    await settle();
    expect(view()).toBe('updating');
    expect(document.querySelector('[data-view-of="updating"] h1')?.textContent).toBe('Actualizando la app');
    progress(50, 200);
    expect(document.querySelector<HTMLProgressElement>('#progress')!.value).toBeCloseTo(0.25);
    expect(d.go).not.toHaveBeenCalled();
  });

  test('si la actualización falla, juega con la versión que tiene', async () => {
    const d = deps({ checkUpdate: vi.fn(async () => '1.0.1'), installUpdate: vi.fn(async () => Promise.reject(new Error('net'))) });
    expect(await page().start(d)).toBe('game');
    expect(d.go).toHaveBeenCalledWith(GAME);
  });

  test('si preguntar por la versión nueva se cuelga, a los 4 s abre el juego', async () => {
    const d = deps({ checkUpdate: vi.fn(() => new Promise(() => {})) });
    const done = page().start(d);
    await vi.advanceTimersByTimeAsync(3_900);
    expect(d.go).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(await done).toBe('game');
    expect(d.go).toHaveBeenCalledWith(GAME);
  });

  test('un error al preguntar por la versión nueva tampoco la para', async () => {
    const d = deps({ checkUpdate: vi.fn(async () => Promise.reject(new Error('sin clave'))) });
    expect(await page().start(d)).toBe('game');
  });
});
