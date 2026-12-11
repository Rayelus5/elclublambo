import { renderFromSeed } from '@galaxy/engine';
import { FINISHES, type Finish, type GalaxySummary } from '@galaxy/shared';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { composeInto } from '../../src/galaxy/compose';
import { Inspector } from '../../src/inspector/Inspector';
import type { InspectorFaces, InspectorScene } from '../../src/inspector/inspector-scene';
import { BACK, drawHaze, featherGalaxy, glowGalaxy, inspectorFaces } from '../../src/inspector/textures';
import { copy } from '../../src/copy/es';
import '../../src/styles/app.css';

// The 3D inspector (GDD §8.1) in a real Chromium: three.js arrives only when it opens, the card is drawn with every
// finish, closing gives the WebGL context back, and without WebGL2 the player still sees the flat card. The physical
// card (the owner's request of 2026-11-28): the window is a portal, so at any angle nothing behind it shows outside the
// card; an antimatter galaxy is a light window; the braille relief reads by its shadow with no glare burning it; the
// mythic back reads; and the render loop stops while the card is still. VITE_CARD_SHOTS=1 saves every finish from the
// front, at an angle and from the back at 1920 px, plus an antimatter and a mythic card.
/** The seed's own traits, so the card's words and its palette's haze match the image the engine draws. */
const traitsOf = (seed: string) => renderFromSeed(BigInt(seed), { columns: 48 }).traits as unknown as Record<string, string>;
const galaxy = (finish: Finish, over: Partial<GalaxySummary> = {}): GalaxySummary => ({
  id: `g-${finish}`,
  seed: '424242',
  tier: 'legendary',
  finish,
  traits: traitsOf(over.seed ?? '424242'),
  name: 'Kathra',
  designation: 'GX-ABC123',
  featured: false,
  level: 2,
  createdAt: '2026-11-06T20:00:00Z',
  ...over,
});
/** An antimatter galaxy (its palette is «inverted»: a dark image on light paper). */
const antimatter = (finish: Finish = 'holo'): GalaxySummary => galaxy(finish, { id: 'g-anti', seed: '1077', name: 'Selem' });
const mythic = (finish: Finish = 'prismatic'): GalaxySummary => galaxy(finish, { id: 'g-myth', seed: '9023758', tier: 'mythic', name: 'Nyxandra Velatrix' });

const until = async (check: () => boolean, ms = 60_000) => {
  const start = performance.now();
  while (!check()) {
    if (performance.now() - start > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 50));
  }
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// The browser keeps 250 resource entries by default, and the app's modules (served one by one in tests) already pass
// that: without room, the scene's download would not be recorded and the check below would miss it.
performance.setResourceTimingBufferSize(10_000);
const sceneLoaded = () => performance.getEntriesByType('resource').some((e) => /inspector-scene|\/three\b|three\.js|three_/.test(e.name));

let root: Root | null = null;
function open(g: GalaxySummary, onClose = () => {}) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => root!.render(createElement(Inspector, { galaxy: g, onClose })));
}
function close() {
  flushSync(() => root?.unmount());
  root = null;
}
const state = () => document.querySelector<HTMLElement>('.inspector')?.dataset['state'];

// The scene on a canvas of its own, for the tests that need its pose and where its points land.
let made: { scene: InspectorScene; canvas: HTMLCanvasElement } | null = null;
function drop() {
  made?.scene.dispose();
  made?.canvas.remove();
  made = null;
}
afterEach(() => {
  close();
  drop();
  vi.restoreAllMocks();
});

function solid(color: string, size = 512): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  return c;
}
/** The engine's image of `seed`, composed as the inspector composes it. */
function image(seed: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  composeInto(c, renderFromSeed(BigInt(seed), { columns: 96 }), 512);
  return c;
}
async function scene(g: GalaxySummary, over: Partial<InspectorFaces> = {}, w = 1100, h = 900): Promise<{ scene: InspectorScene; canvas: HTMLCanvasElement }> {
  const { createInspectorScene } = await import('../../src/inspector/inspector-scene');
  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  document.body.append(canvas);
  const inverted = g.traits['palette'] === 'antimatter';
  const art = image(g.seed);
  const text = renderFromSeed(BigInt(g.seed), { columns: 48 }).text;
  const faces: InspectorFaces = { ...inspectorFaces(g, text, { inverted, reduced: false }), galaxy: featherGalaxy(art), glow: inverted ? undefined : glowGalaxy(art), ...over };
  made = { scene: createInspectorScene(canvas, faces), canvas };
  return made;
}

/** The canvas's pixels (its drawing buffer is kept, so they can be read after a render). */
function pixels(gl: HTMLCanvasElement): { data: Uint8ClampedArray; w: number; h: number } {
  const probe = document.createElement('canvas');
  probe.width = gl.width;
  probe.height = gl.height;
  const ctx = probe.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(gl, 0, 0);
  return { data: ctx.getImageData(0, 0, probe.width, probe.height).data, w: probe.width, h: probe.height };
}
const lum = (d: Uint8ClampedArray, p: number) => 0.2126 * d[p]! + 0.7152 * d[p + 1]! + 0.0722 * d[p + 2]!;

type Pt = [number, number];
/** The convex hull of `pts` (monotone chain): the interior is on the left of every edge. */
function hull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Pt[] = [];
  for (const q of p.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
/** How far (px) `x`, `y` lies outside the convex polygon `poly` (≤ 0 inside). */
function outside(poly: Pt[], x: number, y: number): number {
  let worst = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    worst = Math.max(worst, -((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / len);
  }
  return worst;
}
/** The card's outline (5 × 7, corners of 0.35, a bevel 0.02 wide) at both faces and at the bevel's widest, on the canvas. */
function silhouette(s: InspectorScene): Pt[] {
  const pts: Pt[] = [];
  for (const [z, grow] of [
    [0.06, 0],
    [0.04, 0.02],
    [-0.04, 0.02],
    [-0.06, 0],
  ] as const) {
    const r = 0.35 + grow;
    for (const [cx, cy, a0] of [
      [2.15, 3.15, 0],
      [-2.15, 3.15, 90],
      [-2.15, -3.15, 180],
      [2.15, -3.15, 270],
    ] as const) {
      for (let k = 0; k <= 8; k++) {
        const a = ((a0 + (k / 8) * 90) * Math.PI) / 180;
        pts.push(s.project(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z));
      }
    }
  }
  return hull(pts);
}
/** A rectangle of the card (its units, the front at z 0.06 unless told) as a polygon on the canvas. */
function region(s: InspectorScene, box: { x0: number; x1: number; y0: number; y1: number; z?: number }): Pt[] {
  const z = box.z ?? 0.06;
  return hull([s.project(box.x0, box.y0, z), s.project(box.x1, box.y0, z), s.project(box.x1, box.y1, z), s.project(box.x0, box.y1, z)]);
}
/** Calls `fn` for every pixel well inside `poly`. */
function inside(poly: Pt[], w: number, h: number, fn: (x: number, y: number) => void): void {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(h - 1, Math.ceil(Math.max(...ys))); y++) {
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < Math.min(w - 1, Math.ceil(Math.max(...xs))); x++) {
      if (outside(poly, x + 0.5, y + 0.5) < -1) fn(x, y);
    }
  }
}

test('three.js solo se descarga al abrir el inspector', { timeout: 90_000 }, async () => {
  expect(sceneLoaded()).toBe(false);
  open(galaxy('normal'));
  await until(() => state() === 'ready');
  expect(sceneLoaded()).toBe(true);
});

// One test per finish, each with its own time: on CI a software WebGL takes 20–30 s to build each card, so all of them
// in one test ran out of time without anything being wrong.
for (const finish of FINISHES) {
  test(`el lienzo dibuja la carta con el acabado ${finish}`, { timeout: 90_000 }, async () => {
    await page.viewport(1280, 800);
    open(galaxy(finish));
    await until(() => state() === 'ready');
    await wait(250);
    const { data } = pixels(document.querySelector<HTMLCanvasElement>('.inspector canvas')!);
    let lit = 0;
    for (let i = 0; i < data.length; i += 16) if (data[i]! + data[i + 1]! + data[i + 2]! > 120) lit++;
    expect(lit, finish).toBeGreaterThan(data.length / 16 / 20);
    expect(document.querySelector('.inspector')!.getAttribute('data-finish')).toBe(finish);
  });
}

// Beta 1.2, M2: every open made a new WebGL context, compiled its shaders and lit its studio again. Closing keeps the
// renderer a while for the next open (the same canvas, the studio's light made once); letting it go gives the context
// back.
test('cerrar el inspector guarda su renderizador para la próxima vez, y soltarlo libera su contexto WebGL', { timeout: 120_000 }, async () => {
  const { PMREMGenerator } = await import('three');
  const { releaseInspectorCache } = await import('../../src/inspector/inspector-scene');
  releaseInspectorCache();
  const lit = vi.spyOn(PMREMGenerator.prototype, 'fromScene');
  open(galaxy('holo'));
  await until(() => state() === 'ready');
  const canvas = document.querySelector<HTMLCanvasElement>('.inspector canvas')!;
  close();
  expect(canvas.isConnected).toBe(false);
  expect(canvas.getContext('webgl2')?.isContextLost()).toBe(false);
  open(galaxy('prismatic'));
  await until(() => state() === 'ready');
  expect(document.querySelector('.inspector canvas')).toBe(canvas);
  expect(lit).toHaveBeenCalledTimes(1);
  close();
  releaseInspectorCache();
  expect(canvas.getContext('webgl2')?.isContextLost() ?? true).toBe(true);
});

test('sin WebGL2 el inspector enseña la carta plana por las dos caras', { timeout: 60_000 }, async () => {
  const real = HTMLCanvasElement.prototype.getContext;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    return type === 'webgl2' ? null : (real as (...a: unknown[]) => RenderingContext | null).call(this, type, ...rest);
  } as typeof real);
  open(galaxy('prismatic'));
  await until(() => state() === 'flat');
  const inspector = document.querySelector('.inspector')!;
  expect(inspector.querySelectorAll('article')).toHaveLength(2);
  expect(inspector.querySelector('canvas.inspector-gl')).toBeNull();
  // It says why, concretely (the owner's request).
  expect(document.querySelector('.inspector-notice')?.textContent).toContain(copy.inspector.reasons.noWebgl2);
});

const variant = () => document.querySelector<HTMLElement>('.inspector')?.dataset['variant'];

test('con todo en orden sale la vista 3D pro, sin aviso', { timeout: 90_000 }, async () => {
  open(galaxy('normal'));
  await until(() => state() === 'ready');
  expect(variant()).toBe('pro');
  expect(document.querySelector('.inspector-notice')).toBeNull();
});

test('si la vista pro falla, sale la 3D clásica de antes con el aviso y su motivo', { timeout: 90_000 }, async () => {
  // Only the pro view blurs the galaxy for its glow: a canvas that cannot filter breaks it, not the classic one.
  const desc = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'filter')!;
  Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', {
    configurable: true,
    get: desc.get,
    set() {
      throw new Error('canvas filter unsupported');
    },
  });
  try {
    open(galaxy('holo'));
    await until(() => state() === 'ready');
    expect(variant()).toBe('classic');
    expect(document.querySelector('canvas.inspector-gl')).not.toBeNull();
    const notice = document.querySelector('.inspector-notice')!.textContent!;
    expect(notice).toContain(copy.inspector.proUnavailable);
    expect(notice).toContain('canvas filter unsupported');
  } finally {
    Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', desc);
  }
});

test('arrastrar la carta a un lado la gira, y el botón dice qué cara se ve', { timeout: 90_000 }, async () => {
  await page.viewport(1280, 800);
  open(galaxy('holo'));
  await until(() => state() === 'ready');
  const gl = document.querySelector<HTMLCanvasElement>('.inspector canvas')!;
  const button = () => document.querySelector<HTMLButtonElement>('.inspector-actions button[aria-pressed]')!;
  const drag = (from: number, to: number) => {
    const r = gl.getBoundingClientRect();
    const y = r.top + r.height / 2;
    gl.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: r.left + r.width * from, clientY: y, button: 0, buttons: 1, bubbles: true }));
    for (let i = 1; i <= 8; i++) gl.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: r.left + r.width * (from + ((to - from) * i) / 8), clientY: y, buttons: 1, bubbles: true }));
    gl.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, clientX: r.left + r.width * to, clientY: y, button: 0, bubbles: true }));
  };
  expect(button().getAttribute('aria-pressed')).toBe('false');
  drag(0.15, 0.85);
  await until(() => button().getAttribute('aria-pressed') === 'true', 5_000);
  expect(button().textContent).toContain('Ver el anverso');
  drag(0.85, 0.15);
  await until(() => button().getAttribute('aria-pressed') === 'false', 5_000);
  // A small drag settles back on the face it started from.
  drag(0.5, 0.6);
  await wait(300);
  expect(button().getAttribute('aria-pressed')).toBe('false');
});

test('la galaxia de la ventana se desvanece hacia los bordes: no se ve su cuadrado', async () => {
  const square = document.createElement('canvas');
  square.width = square.height = 256;
  const ctx = square.getContext('2d')!;
  ctx.fillStyle = '#334466';
  ctx.fillRect(0, 0, 256, 256);
  const soft = featherGalaxy(square);
  const px = (x: number, y: number) => soft.getContext('2d')!.getImageData(x, y, 1, 1).data;
  expect(px(128, 128)[3]).toBe(255);
  for (const [x, y] of [[0, 0], [255, 0], [0, 255], [255, 255], [128, 1], [1, 128]] as const) expect(px(x, y)[3], `${x},${y}`).toBe(0);
});

test('girada a 60° o a media vuelta, nada de lo que hay tras la ventana asoma fuera de la carta', { timeout: 90_000 }, async () => {
  // The window's layers in colours nothing else on a rare (blue) card has: the galaxy and its glow red, the haze and
  // the stars green. Outside the card's silhouette, not one red or green pixel may show.
  const red = solid('#ff0000');
  const g = galaxy('holo', { tier: 'rare' });
  const { scene: s, canvas } = await scene(g, { galaxy: red, glow: red, tones: ['#00ff00'], haze: drawHaze(g.seed, ['#00ff00'], false) });
  const portal = (d: Uint8ClampedArray, p: number) => {
    const [r, gg, b] = [d[p]!, d[p + 1]!, d[p + 2]!];
    return (r > 110 && r > 2 * gg && r > 2 * b) || (gg > 110 && gg > 2 * r && gg > 2 * b);
  };
  const deg = Math.PI / 180;
  for (const [yaw, pitch] of [
    [60 * deg, 0],
    [-60 * deg, 12 * deg],
    [80 * deg, 0],
    [100 * deg, -8 * deg],
    [35 * deg, 34 * deg],
  ] as const) {
    s.hold(yaw, pitch);
    const { data, w, h } = pixels(canvas);
    const card = silhouette(s);
    let leaks = 0;
    let shown = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = 4 * (y * w + x);
        if (!portal(data, p)) continue;
        if (outside(card, x + 0.5, y + 0.5) > 2) leaks++;
        else shown++;
      }
    }
    expect(leaks, `a ${Math.round(yaw / deg)}° y ${Math.round(pitch / deg)}°`).toBe(0);
    if (Math.abs(yaw) <= 60 * deg) expect(shown, 'la ventana se ve').toBeGreaterThan(2000);
  }
});

test('la ventana de una galaxia de Antimateria es papel claro, no un fondo negro', { timeout: 90_000 }, async () => {
  const { scene: s, canvas } = await scene(antimatter());
  s.hold(0, 0);
  const { data, w, h } = pixels(canvas);
  // The window (a 4.5 square, its centre 1.0 above the card's), clear of its inner walls; and its outer band, where
  // the galaxy fades out and the old window turned to black space.
  const win = region(s, { x0: -2.1, x1: 2.1, y0: -1.1, y1: 3.1 });
  const core = region(s, { x0: -1.5, x1: 1.5, y0: -0.5, y1: 2.5 });
  let n = 0;
  let sum = 0;
  let band = 0;
  let bandLight = 0;
  inside(win, w, h, (x, y) => {
    const l = lum(data, 4 * (y * w + x));
    n++;
    sum += l;
    if (outside(core, x + 0.5, y + 0.5) <= 0) return;
    band++;
    if (l > 170) bandLight++;
  });
  expect(n).toBeGreaterThan(10_000);
  expect(band).toBeGreaterThan(3_000);
  expect(bandLight / band, 'el borde de la ventana es papel claro').toBeGreaterThan(0.9);
  expect(sum / n, 'luminosidad media').toBeGreaterThan(160);
});

/**
 * A strip of the frame: how much neighbouring pixels differ (raised dots make edges) and how much of it is burnt
 * white; the plate's middle brightness (its light text needs a dark plate); and how much of the window is burnt white.
 */
function strip(s: InspectorScene, canvas: HTMLCanvasElement): { energy: number; burnt: number; n: number; plate: number; window: number } {
  const { data, w, h } = pixels(canvas);
  // The frame between the card's left edge and the window (x −2.5 to −2.25), down the window's height.
  const band = region(s, { x0: -2.46, x1: -2.29, y0: -1.1, y1: 3.1 });
  let n = 0;
  let energy = 0;
  let burnt = 0;
  inside(band, w, h, (x, y) => {
    const p = 4 * (y * w + x);
    const l = lum(data, p);
    energy += Math.abs(l - lum(data, p + 4)) + Math.abs(l - lum(data, p + 4 * w));
    if (l >= 250) burnt++;
    n++;
  });
  const plate: number[] = [];
  inside(region(s, { x0: -2.1, x1: 2.1, y0: -3.2, y1: -1.6 }), w, h, (x, y) => plate.push(lum(data, 4 * (y * w + x))));
  plate.sort((a, b) => a - b);
  let seen = 0;
  let white = 0;
  inside(region(s, { x0: -2.1, x1: 2.1, y0: -1.1, y1: 3.1 }), w, h, (x, y) => {
    seen++;
    if (lum(data, 4 * (y * w + x)) >= 250) white++;
  });
  return { energy: energy / Math.max(n, 1), burnt: burnt / Math.max(n, 1), n, plate: plate[Math.floor(plate.length / 2)] ?? 0, window: white / Math.max(seen, 1) };
}

// Two scenes, each settling after the pointer: on a shared CI runner's software WebGL that takes a while.
test('con el relieve braille los puntos se leen por su sombra y ningún brillo los quema', { timeout: 180_000 }, async () => {
  const look = async (finish: Finish) => {
    const { scene: s, canvas } = await scene(galaxy(finish));
    // Leaning all the way towards the studio's key light (up and to the left), where its reflection crosses the card:
    // the old glare burnt the dots there.
    const r = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * 0.12, clientY: r.top + r.height * 0.1 }));
    await until(() => !s.running, 60_000);
    const out = strip(s, canvas);
    drop();
    return out;
  };
  const braille = await look('braille');
  const plain = await look('normal');
  expect(braille.n).toBeGreaterThan(400);
  expect(braille.energy, 'los puntos dan contraste').toBeGreaterThan(Math.max(6, plain.energy * 2));
  expect(braille.burnt, 'sin brillo que queme').toBeLessThan(0.02);
  // Nor does the light's reflection wash the plate out or burn the galaxy away.
  for (const look of [braille, plain]) {
    expect(look.plate, 'la placa sigue oscura bajo el reflejo').toBeLessThan(75);
    expect(look.window, 'la ventana no se quema').toBeLessThan(0.1);
  }
});

test('la mítica de espaldas se lee: el nombre en tinta clara sobre su vacío', { timeout: 90_000 }, async () => {
  const { scene: s, canvas } = await scene(mythic());
  s.hold(Math.PI, 0);
  const { data, w, h } = pixels(canvas);
  // The back's name, in the texture's pixels (1000 × 1400), seen from behind: its x mirrored in the card's axes.
  const at = (px: number, py: number): [number, number] => [-(px / 1000 - 0.5) * 5, (0.5 - py / 1400) * 7];
  const [x0, y0] = at(BACK.name.x, BACK.name.y - 56);
  const [x1, y1] = at(BACK.name.x + 330, BACK.name.y + 4);
  const name = region(s, { x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: Math.min(y0, y1), y1: Math.max(y0, y1), z: -0.06 });
  const ls: number[] = [];
  inside(name, w, h, (x, y) => ls.push(lum(data, 4 * (y * w + x))));
  ls.sort((a, b) => a - b);
  expect(ls.length).toBeGreaterThan(1500);
  expect(ls[Math.floor(ls.length * 0.97)]!, 'tinta clara').toBeGreaterThan(170);
  expect(ls[Math.floor(ls.length * 0.2)]!, 'fondo oscuro').toBeLessThan(70);
});

test('el bucle de dibujo se para con la carta quieta y vuelve con el puntero', { timeout: 150_000 }, async () => {
  // A small canvas: only whether it draws matters here, and software WebGL draws it faster.
  const { scene: s, canvas } = await scene(galaxy('holo'), {}, 560, 460);
  await until(() => !s.running, 60_000);
  const raf = vi.spyOn(window, 'requestAnimationFrame');
  await wait(700);
  expect(raf, 'quieta no pide fotogramas').not.toHaveBeenCalled();
  const r = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * 0.7, clientY: r.top + r.height * 0.4 }));
  expect(s.running).toBe(true);
  // Over a holo card it keeps asking for frames, one after another: in the CI each took over 150 ms (at most 2 in
  // 300 ms, measured), so it waits for the third.
  await expect.poll(() => raf.mock.calls.length, { message: 'se mueve', timeout: 10_000, interval: 50 }).toBeGreaterThan(2);
  canvas.dispatchEvent(new PointerEvent('pointerleave', { clientX: r.left - 10, clientY: r.top }));
  await until(() => !s.running, 60_000);
});

test.skipIf(!import.meta.env['VITE_CARD_SHOTS'])('capturas a 1920: cada acabado de frente, en ángulo y de espaldas, más Antimateria y una mítica', { timeout: 600_000 }, async () => {
  await page.viewport(1920, 1080);
  const cases: [string, GalaxySummary][] = [...FINISHES.map((f): [string, GalaxySummary] => [f, galaxy(f)]), ['antimateria', antimatter()], ['mitica', mythic()], ['mitica-braille', mythic('braille')]];
  for (const [label, g] of cases) {
    open(g);
    await until(() => state() === 'ready');
    const gl = document.querySelector<HTMLCanvasElement>('.inspector canvas')!;
    const el = document.querySelector('.inspector')!;
    await wait(2500);
    await page.screenshot({ path: `__shots__/inspector-${label}-frente.png`, element: el });
    // Held mid-drag: turned part of the way to its side, tilted by the pointer.
    const r = gl.getBoundingClientRect();
    const at = (x: number, y: number) => ({ clientX: r.left + r.width * x, clientY: r.top + r.height * y });
    gl.dispatchEvent(new PointerEvent('pointermove', at(0.5, 0.3)));
    gl.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 9, ...at(0.5, 0.3), button: 0, buttons: 1, bubbles: true }));
    gl.dispatchEvent(new PointerEvent('pointermove', { pointerId: 9, ...at(0.62, 0.3), buttons: 1, bubbles: true }));
    await wait(1200);
    await page.screenshot({ path: `__shots__/inspector-${label}-angulo.png`, element: el });
    gl.dispatchEvent(new PointerEvent('pointerup', { pointerId: 9, ...at(0.62, 0.3), button: 0, bubbles: true }));
    // Leaning towards the studio's key light (up and to the left): its reflection crosses the varnish.
    gl.dispatchEvent(new PointerEvent('pointermove', at(0.12, 0.1)));
    await wait(1800);
    await page.screenshot({ path: `__shots__/inspector-${label}-luz.png`, element: el });
    gl.dispatchEvent(new PointerEvent('pointerleave', at(-0.1, 0)));
    (document.querySelector('.inspector-actions button[aria-pressed]') as HTMLButtonElement).click();
    await wait(2500);
    await page.screenshot({ path: `__shots__/inspector-${label}-reverso.png`, element: el });
    close();
  }
});
