import type { CodexProgress, ProbeCard } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { SKIN_ART, spriteDef } from '../src/arena/sprites';
import { CodexScreen } from '../src/codex/CodexScreen';
import { Art } from '../src/codex/ui/Art';
import { paintArsenalHero } from '../src/codex/ui/hero-arsenal';
import { probeBox, probeScale, visibleBox } from '../src/codex/ui/probe-scale';
import { copy } from '../src/copy/es';
import { jsonResponse, mockApi, renderAt } from './render';

// The Códice's probes at one scale (beta 1.2, P1): every probe drawing is 24×24, but what is drawn inside differs (Chispa
// 18×18, Cometa 21×12). Fitting each one to its box on its own gave those two twice the size of the rest, so every
// probe and every skin now shares one whole scale, the one the biggest of them fits at: on the cards, the rows, the
// silhouettes, the skins block and the hero. The images' URLs carry their scale here, so the tests can read it back.

vi.mock('../src/arena/sprites', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/arena/sprites')>();
  return {
    ...real,
    spriteDataUrl: (id: string, scale = 3, frame = 0) => `data:sprite;${id};${scale};${frame}`,
    spriteSilhouetteUrl: (id: string, scale = 3, frame = 0) => `data:silhouette;${id};${scale};${frame}`,
  };
});

const t = copy.codex;
const fresh: CodexProgress = { sectors: {}, bossKills: 0, maxDepth: 0, level: 1 };
const routes = { '/codice/:seccion/:id': <CodexScreen /> };
/** Every probe's own drawing and every skin. */
const PROBES = DEFAULT_CONTENT.probes.map((p) => p.sprite);
const DRAWINGS = [...PROBES, ...Object.keys(SKIN_ART)];
/** The scale an image URL of the mock carries. */
const scaleOf = (src: string | null) => Number(src?.split(';')[2]);

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function card(id: string, over: Partial<ProbeCard> = {}): ProbeCard {
  const p = DEFAULT_CONTENT.probes.find((x) => x.id === id)!;
  return {
    id,
    name: p.name,
    description: p.description,
    sprite: p.sprite,
    hp: p.hp,
    speed: p.speed,
    weapon: { id: p.weapon, name: p.weapon, icon: '' },
    quirk: p.quirk,
    unlocked: true,
    condition: null,
    progress: 0,
    level: 1,
    maxLevel: 10,
    next: null,
    bonuses: [],
    variant: p.weapon,
    variants: [],
    skin: null,
    skins: [],
    runs: 0,
    ...over,
  };
}

test('la escala de las sondas sale del dibujo más grande de todas las sondas y sus skins', () => {
  expect(PROBES).toContain('probe-spark');
  expect(DRAWINGS.length).toBeGreaterThan(PROBES.length * 8);
  const big = probeBox();
  for (const id of DRAWINGS) {
    const b = visibleBox(spriteDef(id)!);
    expect(b.w, id).toBeLessThanOrEqual(big.w);
    expect(b.h, id).toBeLessThanOrEqual(big.h);
  }
  // Chispa and Cometa are the smallest drawings: alone they would fit twice as big as the rest.
  expect(visibleBox(spriteDef('probe-spark')!)).toEqual({ w: 18, h: 18 });
  expect(visibleBox(spriteDef('probe-comet')!)).toEqual({ w: 21, h: 12 });
  // The largest whole scale at which the biggest drawing still fits, and never below 1.
  for (const [w, h] of [
    [56, 36],
    [72, 72],
    [300, 160],
  ] as const) {
    const k = probeScale(w, h);
    expect(big.w * k).toBeLessThanOrEqual(w);
    expect(big.h * k).toBeLessThanOrEqual(h);
    expect(big.w * (k + 1) > w || big.h * (k + 1) > h).toBe(true);
  }
  expect(probeScale(4, 4)).toBe(1);
  // A bigger probe drawn tomorrow shrinks every probe with it, instead of overflowing its box.
  const huge = { ...spriteDef('probe-lumen')!, w: 40, h: 40, frames: [Array.from({ length: 40 }, () => 'A'.repeat(40))] };
  expect(probeBox([spriteDef('probe-lumen')!, huge])).toEqual({ w: 40, h: 40 });
  expect(probeScale(72, 72, probeBox([huge]))).toBe(1);
  expect(probeScale(72, 72)).toBeGreaterThan(1);
});

test('en las tarjetas, las filas y las siluetas del Códice todas las sondas y sus skins van a la misma escala', () => {
  for (const scale of [1, 2, 3]) {
    for (const locked of [false, true]) {
      const seen = new Map<string, number>();
      for (const id of DRAWINGS) {
        const { container, unmount } = render(<Art art={{ kind: 'probe', sprite: id }} locked={locked} scale={scale} tone="#fff" />);
        seen.set(id, scaleOf(container.querySelector('img')!.getAttribute('src')));
        unmount();
      }
      const lumen = seen.get('probe-lumen')!;
      expect(lumen).toBe(probeScale(56, 36) * scale);
      // Chispa and Cometa, the smallest drawings, at Lumen's scale; and so every other probe and skin.
      expect(seen.get('probe-spark')).toBe(lumen);
      expect(seen.get('probe-comet')).toBe(lumen);
      for (const [id, s] of seen) expect(s, `${id} ${locked ? 'cerrada' : 'abierta'} ×${scale}`).toBe(lumen);
    }
  }
});

test('el bloque de skins de cada sonda dibuja todas a la misma escala, también las que no tienes', async () => {
  const scales = new Set<number>();
  for (const id of ['lumen', 'spark', 'comet']) {
    mockApi({
      'GET /galaxy/api/codex': () => jsonResponse(200, fresh),
      'GET /galaxy/api/hangar': () => jsonResponse(200, { sectors: [], probes: [card(id, { skins: [`skin-${id}-aurora`] })] }),
    });
    const view = renderAt(`/codice/sondas/${id}`, routes);
    const name = DEFAULT_CONTENT.probes.find((p) => p.id === id)!.name;
    const list = await screen.findByRole('list', { name: t.probes.skinsLabel(name) });
    const imgs = [...list.querySelectorAll('img')];
    // Its own drawing, the skin you have and the silhouettes of the rest.
    expect(imgs.length).toBeGreaterThan(3);
    expect(imgs.some((i) => i.getAttribute('src')!.startsWith('data:silhouette'))).toBe(true);
    for (const img of imgs) scales.add(scaleOf(img.getAttribute('src')));
    view.unmount();
    vi.unstubAllGlobals();
  }
  expect([...scales]).toEqual([probeScale(72, 72)]);
});

/** A canvas context that only notes where each sprite lands and at what size. */
function recorder() {
  const draws: { w: number; dw: number }[] = [];
  const stub: Record<string, unknown> = {
    drawImage: (img: HTMLCanvasElement, ...a: number[]) => draws.push({ w: img.width, dw: a.length >= 4 ? a[2]! : img.width }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  };
  const ctx = new Proxy(stub, { get: (o, k) => (k in o ? o[k as string] : () => {}), set: () => true }) as unknown as CanvasRenderingContext2D;
  return { ctx, draws };
}

test('la ficha de cada sonda la dibuja a la misma escala, también con una skin, y la gira con ella', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  // A wide hero, a narrow one and a short one: the hero's own limits bind in the first, the probe's box in the others.
  for (const [w, h] of [
    [1200, 360],
    [400, 360],
    [700, 240],
  ] as const) {
    const scales = new Map<string, number>();
    for (const id of DRAWINGS) {
      const { ctx, draws } = recorder();
      paintArsenalHero(ctx, w, h, 0, { kind: 'probe', sprite: id }, null);
      expect(draws, id).toHaveLength(1);
      scales.set(id, draws[0]!.dw / draws[0]!.w);
    }
    const lumen = scales.get('probe-lumen')!;
    expect(lumen).toBeGreaterThan(1);
    expect(scales.get('probe-spark'), `${w}×${h}`).toBe(lumen);
    expect(scales.get('probe-comet'), `${w}×${h}`).toBe(lumen);
    for (const [id, s] of scales) expect(s, `${id} ${w}×${h}`).toBe(lumen);
  }
  // Through its eight headings (1.1 s each) a skin is drawn every time, turned like the probe it dresses.
  for (let k = 0; k < 8; k++) {
    const { ctx, draws } = recorder();
    paintArsenalHero(ctx, 1200, 360, k * 1.1 + 0.05, { kind: 'probe', sprite: 'skin-comet-navidad' }, null);
    expect(draws, `rumbo ${k}`).toHaveLength(1);
  }
});

test('los dibujos girados de una skin existen fuera de la arena', () => {
  for (const turn of ['@n', '@s', '@ne', '@se']) {
    expect(spriteDef(`skin-lumen-aurora${turn}`), turn).toBeDefined();
    expect(spriteDef(`probe-lumen${turn}`), turn).toBeDefined();
  }
  // Only for skins that exist.
  expect(spriteDef('skin-lumen-nada@n')).toBeUndefined();
  expect(spriteDef('skin-lumen-aurora@x')).toBeUndefined();
});
