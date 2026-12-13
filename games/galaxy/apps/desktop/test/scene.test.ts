import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PROBE_ART } from '../../web/src/arena/sprites/probe-art';

// The Windows app's loading screen «Salto» (plan «Pantalla de carga de la app de Windows», 2026-12-13): one plain
// script, apps/desktop/start/scene.js, drawn by the app's start page and, over the game, by its bridge. It runs here as
// the app runs it: wrapped in a function, so it leaves nothing global behind.

const SOURCE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../start/scene.js'), 'utf8');

type View = 'loading' | 'updating' | 'offline' | 'down';
interface Scene {
  readonly root: HTMLElement;
  progress(p: number): void;
  view(v: View): void;
  countdown(s: number | null): void;
  finish(): Promise<void>;
  remove(): void;
}
interface SceneApi {
  pace(ms: number, stage: 0 | 1 | 2 | 3): number;
  mount(host: Element, opts: { version: string; fonts: { bungee: string; fredoka: string }; still: boolean; from?: number; onRetry(): void }): Scene;
  LUMEN: { palette: Record<string, string>; frames: string[][] };
}

const load = () => new Function(`${SOURCE}\nreturn galaxyScene;`)() as SceneApi;

/** Visible unless it or one of its parents is hidden. */
function shown(el: Element | null): boolean {
  for (let e = el as HTMLElement | null; e; e = e.parentElement) if (e.style.display === 'none') return false;
  return el !== null;
}

let scene: Scene | null = null;
const onRetry = vi.fn();

function mount(still = true) {
  scene = load().mount(document.body, { version: '1.0.2', fonts: { bungee: 'fonts/bungee-latin.woff2', fredoka: 'fonts/fredoka-latin.woff2' }, still, onRetry });
  return scene;
}

beforeEach(() => {
  // jsdom has no 2D canvas: the scene draws nothing and the rest goes on.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  scene?.remove();
  scene = null;
  onRetry.mockReset();
  vi.restoreAllMocks();
});

describe('la escena de carga de la app de Windows', () => {
  test('no deja nada global', () => {
    load();
    expect((globalThis as { galaxyScene?: unknown }).galaxyScene).toBeUndefined();
  });

  test('la curva llega a 1 a los 5 s y cada etapa tiene su tope', () => {
    const { pace } = load();
    expect(pace(0, 3)).toBe(0);
    expect(pace(800, 3)).toBeCloseTo(0.2, 5);
    expect(pace(1500, 3)).toBeCloseTo(0.38, 5);
    expect(pace(4400, 3)).toBeCloseTo(0.93, 5);
    expect(pace(5000, 3)).toBe(1);
    expect(pace(60_000, 3)).toBe(1);
    expect(pace(60_000, 0)).toBe(0.18);
    expect(pace(60_000, 1)).toBe(0.36);
    expect(pace(60_000, 2)).toBe(0.92);
    for (const stage of [0, 1, 2, 3] as const) {
      let last = 0;
      for (let ms = 0; ms <= 8000; ms += 50) {
        const p = pace(ms, stage);
        expect(p, `${stage} ${ms}`).toBeGreaterThanOrEqual(last);
        last = p;
      }
    }
  });

  test('pinta el logo, la barra y la versión', () => {
    const s = mount();
    expect(s.root.hasAttribute('data-galaxy-scene')).toBe(true);
    expect(s.root.querySelector('h1')!.textContent).toBe('GalaxySurvivor');
    const bar = s.root.querySelector('[role="progressbar"]')!;
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
    expect(bar.getAttribute('aria-label')).toBe('Carga de la app');
    expect(s.root.textContent).toContain('Versión 1.0.2');
  });

  test('sin versión conocida no pinta la línea de la versión', () => {
    scene = load().mount(document.body, { version: '', fonts: { bungee: 'b.woff2', fredoka: 'f.woff2' }, still: true, onRetry });
    expect(scene.root.textContent).not.toContain('Versión');
  });

  test('la línea de estado sigue a la barra', () => {
    const s = mount();
    const status = s.root.querySelector('[role="status"]')!;
    const bar = s.root.querySelector('[role="progressbar"]')!;
    expect(status.textContent).toBe('Comprobando la señal');
    s.progress(0.25);
    expect(status.textContent).toBe('Buscando actualizaciones');
    s.progress(0.5);
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    expect(s.root.textContent).toContain('50 %');
    expect(status.textContent).toBe('Cargando la estación');
    s.progress(0.95);
    expect(status.textContent).toBe('Abriendo la estación');
  });

  test('sin conexión y sin estación avisan con Reintentar', () => {
    const s = mount();
    expect(shown(s.root.querySelector('[role="alert"]'))).toBe(false);
    s.view('offline');
    const alert = s.root.querySelector('[role="alert"]')!;
    expect(shown(alert)).toBe(true);
    expect(shown(s.root.querySelector('[role="status"]'))).toBe(false);
    expect(alert.querySelector('h2')!.textContent).toBe('Sin conexión');
    expect(alert.textContent).toContain('Tu sonda ha perdido la señal con la estación. Comprueba tu conexión a internet');
    alert.querySelector('button')!.click();
    expect(onRetry).toHaveBeenCalledTimes(1);
    s.view('down');
    expect(alert.querySelector('h2')!.textContent).toBe('La estación no responde');
    expect(alert.textContent).toContain('Nuestro servidor no contesta ahora mismo. Suele volver en unos minutos');
    s.view('loading');
    expect(shown(alert)).toBe(false);
    expect(shown(s.root.querySelector('[role="status"]'))).toBe(true);
  });

  test('sin conexión nada más empezar, la barra parada enseña su tramo rojo', () => {
    const s = mount();
    s.view('offline');
    expect(s.root.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('12');
    s.view('loading');
    s.progress(0.5);
    s.view('down');
    expect(s.root.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('50');
  });

  test('actualizando lo dice', () => {
    const s = mount();
    s.view('updating');
    expect(s.root.querySelector('[role="status"]')!.textContent).toBe('Actualizando la app');
    const all = [...s.root.querySelectorAll('p')].filter((p) => shown(p)).map((p) => p.textContent);
    expect(all).toContain('Se abrirá sola al terminar');
    s.view('loading');
    expect([...s.root.querySelectorAll('p')].filter((p) => shown(p)).map((p) => p.textContent)).not.toContain('Se abrirá sola al terminar');
  });

  test('la cuenta atrás', () => {
    const s = mount();
    s.view('offline');
    s.countdown(8);
    expect(s.root.textContent).toContain('Lo volvemos a intentar en 8 s');
    s.countdown(null);
    expect(s.root.textContent).toContain('Probando la señal');
  });

  test('con movimiento reducido termina al momento y se va', async () => {
    const s = mount();
    await s.finish();
    expect(document.body.contains(s.root)).toBe(true);
    s.remove();
    expect(document.body.contains(s.root)).toBe(false);
    scene = null;
  });

  test('con movimiento, el final llena la barra y se funde', async () => {
    vi.useFakeTimers();
    const s = mount(false);
    let done = false;
    void s.finish().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(done).toBe(true);
    expect(s.root.querySelector('[role="progressbar"]')!.getAttribute('aria-valuenow')).toBe('100');
    expect(s.root.style.opacity).toBe('0');
    vi.useRealTimers();
  });

  test('no crea estilos que la CSP del juego bloquearía', () => {
    const before = document.querySelectorAll('style').length;
    const s = mount(false);
    s.view('offline');
    expect(s.root.querySelectorAll('style')).toHaveLength(0);
    expect(document.querySelectorAll('style')).toHaveLength(before);
  });

  test('la sonda es la Lumen del juego', () => {
    const art = PROBE_ART['probe-lumen']!;
    expect(load().LUMEN).toEqual({ palette: art.palette, frames: art.frames });
  });
});
