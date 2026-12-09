import { createSim, DEFAULT_CONTENT, hudSnapshot } from '@galaxy/sim';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { Hud } from '../../src/arena/hud/Hud';
import { copy } from '../../src/copy/es';
import '../../src/styles/app.css';

// Beta 1.2 (SIM 1.24.0): the coin pill of a long run, with the HUD's right side at its fullest (big loot, signals),
// fits on the smallest screen the game plays on, on a 2560 one (where the HUD is drawn a quarter bigger) and on an
// ultrawide one. With VITE_ARENA_SHOTS=1 it saves each.

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
});

async function show(width: number, height: number): Promise<void> {
  await page.viewport(width, height);
  document.body.style.margin = '0';
  const base = hudSnapshot(createSim({ seed: '5', content: DEFAULT_CONTENT, sector: 'outer-nebula', probes: [{ probe: 'lumen', relics: [] }] }), 0);
  const hud = { ...base, tick: 46 * 3600, kills: 12_345, keep: { coins: 0.1, dust: 1 }, loot: { coins: 98_765, dust: 54_321, components: 321, signals: 3 } };
  const host = document.createElement('div');
  host.className = 'arena';
  host.style.cssText = 'position:relative;width:100vw;height:100vh;background:#0b0d24';
  document.body.appendChild(host);
  root = createRoot(host);
  root.render(createElement(Hud, { hud, content: DEFAULT_CONTENT, onPause: () => {}, announce: '' }));
  await expect.poll(() => document.querySelector('.hud-res.coin-fade')).not.toBeNull();
}

test.each([
  [1280, 720],
  [2560, 1440],
  [3440, 1440],
])('la pastilla de monedas cabe en el HUD a %i px', async (width, height) => {
  await show(width, height);
  // Looked up by its class and checked by its name: the accessible name carries the copy's no-break space.
  const pill = document.querySelector<HTMLElement>('.hud-res.coin-fade')!;
  expect(pill.getAttribute('aria-label')).toBe(copy.arena.coinFade.label(0.1));
  expect(pill.textContent).toBe(copy.arena.coinFade.text(0.1));
  const right = document.querySelector('.hud-right')!.getBoundingClientRect();
  expect(pill.getBoundingClientRect().right).toBeLessThanOrEqual(right.right);
  expect(right.right).toBeLessThanOrEqual(width);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/hud-coin-fade-${width}.png` });
});

// Beta 1.2: at 2560 and up the HUD reads as at 1920, a quarter bigger like the game's other screens (before, it was
// drawn at 1920's size on a screen a third wider), the coin pill with it; it stays anchored to the screen's sides.
test('a 2560 el HUD se lee como a 1920: un cuarto más grande y pegado a los lados', async () => {
  const measure = () => {
    const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
    return { top: box('.hud-top'), right: box('.hud-right'), pill: box('.hud-res.coin-fade'), kit: box('.hud-kit') };
  };
  await show(1920, 1080);
  const at1920 = measure();
  root!.unmount();
  document.body.innerHTML = '';
  await show(2560, 1440);
  const at2560 = measure();
  expect(at2560.top.height / at1920.top.height).toBeCloseTo(1.25, 1);
  expect(at2560.pill.height / at1920.pill.height).toBeCloseTo(1.25, 1);
  expect(at2560.pill.width / at1920.pill.width).toBeCloseTo(1.25, 1);
  // Its 20 px from each side, a quarter more.
  expect(2560 - at2560.right.right).toBeCloseTo((1920 - at1920.right.right) * 1.25, 0);
  expect(at2560.top.left).toBeCloseTo(at1920.top.left * 1.25, 0);
  expect(at2560.kit.bottom).toBeCloseTo(1440 - (1080 - at1920.kit.bottom) * 1.25, 0);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(2560);
});
