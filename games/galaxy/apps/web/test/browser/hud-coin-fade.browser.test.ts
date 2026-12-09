import { createSim, DEFAULT_CONTENT, hudSnapshot } from '@galaxy/sim';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { Hud } from '../../src/arena/hud/Hud';
import { copy } from '../../src/copy/es';
import '../../src/styles/app.css';

// Beta 1.2 (SIM 1.24.0): the coin pill of a long run, with the HUD's right side at its fullest (big loot, signals),
// fits on the smallest screen the game plays on and on an ultrawide one. With VITE_ARENA_SHOTS=1 it saves both.

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
});

test.each([
  [1280, 720],
  [3440, 1440],
])('la pastilla de monedas cabe en el HUD a %i px', async (width, height) => {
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
  // Looked up by its class and checked by its name: the accessible name carries the copy's no-break space.
  await expect.poll(() => document.querySelector('.hud-res.coin-fade')).not.toBeNull();
  const pill = document.querySelector<HTMLElement>('.hud-res.coin-fade')!;
  expect(pill.getAttribute('aria-label')).toBe(copy.arena.coinFade.label(0.1));
  expect(pill.textContent).toBe(copy.arena.coinFade.text(0.1));
  const right = document.querySelector('.hud-right')!.getBoundingClientRect();
  expect(pill.getBoundingClientRect().right).toBeLessThanOrEqual(right.right);
  expect(right.right).toBeLessThanOrEqual(width);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/hud-coin-fade-${width}.png` });
});
