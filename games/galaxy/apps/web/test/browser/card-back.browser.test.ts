import { renderFromSeed } from '@galaxy/engine';
import type { GalaxySummary, Tier } from '@galaxy/shared';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { contrast } from '../../src/a11y/color-vision';
import { backLook, hexOf, IRIS, paintPaper, reliefBox } from '../../src/cards/back-art';
import { BLANK_RELIEF, brailleCells, DOT_BIT, domeNormal, dotCentre, drawBrailleNormal, drawBrailleRelief, reliefGrid, type Box } from '../../src/cards/braille-dots';
import { CardBack } from '../../src/cards/CardBack';
import { BACK, drawBack } from '../../src/inspector/textures';
import '../../src/styles/app.css';

// The back of a galaxy card in a real Chromium (the owner's request of 2026-11-28: the braille spilled out of its square
// and the back had to look epic). The relief is dots on a grid computed from its box, so with the real 48-column text
// of any seed every dot lands on its grid position and nothing is painted outside the box; the DOM back and the 3D
// inspector's back both use it. VITE_CARD_SHOTS=1 saves the backs of every tier and of an antimatter galaxy.
const SEEDS = [9_031_677n, 424_242n, 777n, 1077n, 9_023_758n];
/** An antimatter galaxy (palette «inverted»: a dark image on light paper). */
const ANTIMATTER = 1077n;
const textOf = (seed: bigint) => renderFromSeed(seed, { columns: 48 }).text;

const until = async (check: () => boolean, ms = 60_000) => {
  const start = performance.now();
  while (!check()) {
    if (performance.now() - start > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 50));
  }
};

function surface(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

const inside = (box: Box, x: number, y: number) => x >= Math.floor(box.x) && x < Math.ceil(box.x + box.w) && y >= Math.floor(box.y) && y < Math.ceil(box.y + box.h);

test('el relieve no pinta nada fuera de su caja, con el texto real de cualquier semilla', () => {
  const box: Box = { x: 31, y: 27, w: 333, h: 341 };
  for (const seed of SEEDS) {
    const text = textOf(seed);
    for (const style of [{ colors: ['#ffc94a'] }, { colors: [...IRIS] }, { colors: ['#3a2a40'], inverted: true }]) {
      const [c, ctx] = surface(420, 400);
      drawBrailleRelief(ctx, text, box, style);
      const { data } = ctx.getImageData(0, 0, c.width, c.height);
      let outside = 0;
      let painted = 0;
      for (let y = 0; y < c.height; y++) {
        for (let x = 0; x < c.width; x++) {
          const a = data[4 * (y * c.width + x) + 3]!;
          if (a === 0) continue;
          if (inside(box, x, y)) painted++;
          else outside++;
        }
      }
      expect(outside, `${seed}`).toBe(0);
      expect(painted).toBeGreaterThan(1000);
    }
  }
});

test('cada punto en relieve cae en su sitio de la rejilla: alzado donde el braille lo tiene, hundido y tenue donde no', () => {
  const box: Box = { x: 21, y: 17, w: 610, h: 600 };
  for (const seed of SEEDS) {
    const text = textOf(seed);
    const [c, ctx] = surface(660, 640);
    const g = drawBrailleRelief(ctx, text, box, { colors: ['#6fb7ff'], glow: 0 });
    expect(g).toEqual(reliefGrid(box, 48, 24));
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    const cells = brailleCells(text);
    let raised = 0;
    for (let row = 0; row < 24; row++) {
      for (let col = 0; col < 48; col++) {
        const mask = cells.masks[row * 48 + col]!;
        for (let dx = 0; dx < 2; dx++) {
          for (let dy = 0; dy < 4; dy++) {
            const [x, y] = dotCentre(g, col, row, dx, dy);
            const alpha = data[4 * (Math.floor(y) * c.width + Math.floor(x)) + 3]!;
            if (mask & DOT_BIT[dx]![dy]!) {
              raised++;
              expect(alpha, `${seed} ${col},${row} punto alzado`).toBeGreaterThan(200);
            } else {
              expect(alpha, `${seed} ${col},${row} punto vacío`).toBeLessThan(150);
            }
          }
        }
      }
    }
    expect(raised).toBeGreaterThan(40);
  }
});

test('un lienzo que rechaza los filtros pinta el relieve igual, sin el resplandor', () => {
  // The inspector's classic view exists for canvases like this one (inspector.browser.test): the relief must not break it.
  const desc = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'filter')!;
  Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', {
    configurable: true,
    get: desc.get,
    set() {
      throw new Error('canvas filter unsupported');
    },
  });
  try {
    const [c, ctx] = surface(300, 300);
    const box: Box = { x: 10, y: 10, w: 280, h: 280 };
    const g = drawBrailleRelief(ctx, ['⠁'], box, { colors: ['#ffc94a'] });
    const [x, y] = dotCentre(g, 0, 0, 0, 0);
    expect(ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data[3]).toBe(255);
    expect(c.width).toBe(300);
  } finally {
    Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', desc);
  }
});

test('el mapa de normales levanta una cúpula en cada punto y deja plano el papel', () => {
  const [c, ctx] = surface(300, 300);
  const box: Box = { x: 10, y: 10, w: 280, h: 280 };
  const g = drawBrailleNormal(ctx, ['⠁⠀', '⠀⠀'], box);
  const px = (x: number, y: number) => [...ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data];
  const [x, y] = dotCentre(g, 0, 0, 0, 0);
  const flat = [128, 128, 255, 255];
  expect(px(box.x + 1, box.y + box.h - 2)).toEqual(flat);
  // Each texel is the dome's normal at its own centre (the sprite is drawn at the dot's subpixel position).
  for (const [ox, oy] of [[0, 0], [3, -2], [-4, 5], [6, 1]] as const) {
    const tx = Math.floor(x) + ox;
    const ty = Math.floor(y) + oy;
    const want = domeNormal(tx + 0.5 - x, ty + 0.5 - y, g.radius, 0.6);
    px(tx, ty).slice(0, 3).forEach((v, i) => expect(Math.abs(v! - want[i]!), `${ox},${oy}`).toBeLessThanOrEqual(10));
  }
  // Right of the centre the dome faces right; above it, up (green, as three.js reads it).
  expect(px(x + g.radius * 0.5, y)[0]).toBeGreaterThan(150);
  expect(px(x, y - g.radius * 0.5)[1]).toBeGreaterThan(150);
  // An empty position is a shallow dimple: its right side faces left.
  const [bx, by] = dotCentre(g, 1, 0, 0, 0);
  expect(px(bx + g.radius * 0.3, by)[0]).toBeLessThan(128);
  // Nothing outside the box.
  expect(px(5, 5)[3]).toBe(0);
  expect(c.width).toBe(300);
});

const TIERS: Tier[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
const galaxy = (i: number, tier: Tier, seed: bigint): GalaxySummary => ({
  id: `b${i}`,
  seed: String(seed),
  tier,
  finish: 'normal',
  traits: renderFromSeed(seed, { columns: 48 }).traits as unknown as Record<string, string>,
  name: ['Kathra', 'Selem', 'Uxorrei', 'Thaselos', 'Zenreila', 'Orsel', 'Nyxandra Velatrix'][i]!,
  designation: `GX-00${i}A7F`,
  featured: false,
  level: i + 1,
  createdAt: '2026-11-06T20:00:00Z',
});

test('el reverso pinta su braille dentro de su ventana, nítido, legible en todas las rarezas y en papel claro si es antimateria', { timeout: 90_000 }, async () => {
  await page.viewport(1800, 900);
  document.body.style.cssText = 'margin:0;background:#070a1c;';
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;z-index:10;display:flex;flex-wrap:wrap;gap:26px;padding:26px;width:1760px;background:#070a1c;';
  document.body.append(host);
  const backs = [...TIERS.map((t, i) => galaxy(i, t, SEEDS[i % 3]!)), galaxy(6, 'epic', ANTIMATTER)];
  flushSync(() => createRoot(host).render(backs.map((g) => createElement(CardBack, { key: g.id, galaxy: g, size: 220 }))));
  await until(() => host.querySelectorAll('.gcard-relief canvas[data-drawn="braille"]').length === backs.length);

  const articles = [...host.querySelectorAll<HTMLElement>('.gcard-back')];
  for (const [i, back] of articles.entries()) {
    const g = backs[i]!;
    const tier = g.tier;
    expect(back.querySelector('.relief')!.textContent).toBe(textOf(BigInt(g.seed)));
    // The canvas is as sharp as the screen: its pixels are the window's device pixels.
    const canvas = back.querySelector<HTMLCanvasElement>('.gcard-relief canvas')!;
    expect(Math.abs(canvas.width - canvas.clientWidth * devicePixelRatio)).toBeLessThanOrEqual(1);
    expect(canvas.width).toBe(canvas.height);
    // Outside the dots' box there is only the paper: nothing spills into the window's margin.
    const inverted = g.seed === String(ANTIMATTER);
    expect(back.dataset['paper']).toBe(inverted ? 'light' : 'dark');
    const tc = hexOf(getComputedStyle(back).getPropertyValue('--tc'))!;
    const look = backLook(tier, tc, inverted);
    const [, ref] = surface(canvas.width, canvas.height);
    paintPaper(ref, 0, 0, canvas.width, look);
    const want = ref.getImageData(0, 0, canvas.width, canvas.height).data;
    const got = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    const box = reliefBox(0, 0, canvas.width);
    let spill = 0;
    let dots = 0;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const p = 4 * (y * canvas.width + x);
        const d = Math.max(Math.abs(got[p]! - want[p]!), Math.abs(got[p + 1]! - want[p + 1]!), Math.abs(got[p + 2]! - want[p + 2]!));
        if (inside(box, x, y)) dots += d > 40 ? 1 : 0;
        else spill = Math.max(spill, d);
      }
    }
    expect(spill, `${tier}: nada fuera de la caja`).toBeLessThanOrEqual(3);
    expect(dots, `${tier}: puntos en la caja`).toBeGreaterThan(100);
    // The paper: dark for every palette, light for the antimatter.
    const [r, gr, b] = got.slice(4 * (2 * canvas.width + Math.floor(canvas.width / 2)), 4 * (2 * canvas.width + Math.floor(canvas.width / 2)) + 3);
    const paper = 0.2126 * r! + 0.7152 * gr! + 0.0722 * b!;
    if (inverted) expect(paper).toBeGreaterThan(180);
    else expect(paper).toBeLessThan(70);

    // Every part shows, and the name reads on its plate on every tier (the mythic's void included).
    for (const part of ['.gcard-relief', '.gcard-traits', '.gcard-back-name']) {
      const el = back.querySelector<HTMLElement>(part)!;
      const rect = el.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      expect(hit && el.contains(hit), `${tier} ${part} se ve`).toBe(true);
    }
    const name = back.querySelector<HTMLElement>('.gcard-back-name b')!;
    const plate = back.querySelector<HTMLElement>('.cb-plate')!;
    const ink = hexOf(getComputedStyle(name).color)!;
    const ground = hexOf(getComputedStyle(plate).backgroundColor)!;
    expect(contrast(ink, ground), `${tier}: nombre legible`).toBeGreaterThanOrEqual(7);
    // A long name never overflows its plate.
    expect(name.scrollWidth <= name.clientWidth + 1 || getComputedStyle(name).textOverflow === 'ellipsis').toBe(true);
    expect(back.querySelector('.cb-seal')).not.toBeNull();
  }

  if (import.meta.env['VITE_CARD_SHOTS']) {
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: '__shots__/card-backs.png', element: host });
  }
  host.remove();
});

test('mientras carga, el reverso enseña la hoja en blanco, sin puntos alzados', () => {
  const [c, ctx] = surface(200, 200);
  const look = backLook('rare', '#6fb7ff', false);
  paintPaper(ctx, 0, 0, 200, look);
  const before = ctx.getImageData(0, 0, 200, 200).data;
  drawBrailleRelief(ctx, BLANK_RELIEF, reliefBox(0, 0, 200), look.relief);
  const after = ctx.getImageData(0, 0, 200, 200).data;
  let changed = 0;
  for (let p = 0; p < after.length; p += 4) changed = Math.max(changed, Math.abs(after[p]! - before[p]!));
  // Only the faint debossed grid: no raised (bright) dot.
  expect(changed).toBeLessThan(60);
  expect(c.width).toBe(200);
});

test('el reverso del inspector 3D pinta los puntos solo dentro de su ventana y el nombre en tinta clara también en la mítica', { timeout: 60_000 }, async () => {
  const shots: HTMLCanvasElement[] = [];
  for (const [i, tier] of TIERS.entries()) {
    const seed = SEEDS[i % SEEDS.length]!;
    const g = galaxy(i, tier, seed);
    const inverted = seed === ANTIMATTER;
    const text = textOf(seed);
    const real = drawBack(g, text, inverted);
    const blank = drawBack(g, BLANK_RELIEF.join('\n'), inverted);
    shots.push(real);
    const a = real.getContext('2d')!.getImageData(0, 0, real.width, real.height).data;
    const b = blank.getContext('2d')!.getImageData(0, 0, blank.width, blank.height).data;
    let outside = 0;
    for (let y = 0; y < real.height; y += 1) {
      for (let x = 0; x < real.width; x += 1) {
        const p = 4 * (y * real.width + x);
        if (inside(BACK.relief, x, y)) continue;
        outside = Math.max(outside, Math.abs(a[p]! - b[p]!), Math.abs(a[p + 1]! - b[p + 1]!), Math.abs(a[p + 2]! - b[p + 2]!));
      }
    }
    expect(outside, `${tier}: nada fuera de la ventana`).toBe(0);
    // Every raised dot of the text shows at its grid position, distinct from the blank sheet.
    const grid = reliefGrid(BACK.relief, 48, 24);
    const cells = brailleCells(text);
    let raised = 0;
    let seen = 0;
    cells.masks.forEach((mask, k) => {
      for (let dx = 0; dx < 2; dx++) {
        for (let dy = 0; dy < 4; dy++) {
          if (!(mask & DOT_BIT[dx]![dy]!)) continue;
          raised++;
          const [x, y] = dotCentre(grid, k % 48, Math.floor(k / 48), dx, dy);
          const p = 4 * (Math.floor(y) * real.width + Math.floor(x));
          if (Math.abs(a[p]! - b[p]!) + Math.abs(a[p + 1]! - b[p + 1]!) + Math.abs(a[p + 2]! - b[p + 2]!) > 60) seen++;
        }
      }
    });
    expect(raised).toBeGreaterThan(40);
    expect(seen / raised, `${tier}: puntos visibles`).toBeGreaterThan(0.97);
    // The name is light ink on the dark plate, on every tier.
    const ctx = real.getContext('2d')!;
    const { data } = ctx.getImageData(BACK.name.x, BACK.name.y - 60, 360, 70);
    let brightest = 0;
    for (let p = 0; p < data.length; p += 4) brightest = Math.max(brightest, 0.2126 * data[p]! + 0.7152 * data[p + 1]! + 0.0722 * data[p + 2]!);
    expect(brightest, `${tier}: nombre claro`).toBeGreaterThan(200);
  }

  if (import.meta.env['VITE_CARD_SHOTS']) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:10;display:flex;gap:16px;padding:16px;background:#070a1c;';
    for (const c of shots) {
      c.style.cssText = 'width:300px;height:420px;';
      host.append(c);
    }
    document.body.append(host);
    await page.viewport(1960, 460);
    await page.screenshot({ path: '__shots__/card-backs-3d.png', element: host });
    host.remove();
  }
});
