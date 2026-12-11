import type { RunStart } from '@galaxy/shared';
import { DEFAULT_CONTENT, type Sim } from '@galaxy/sim';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { ArenaScreen } from '../../src/arena/ArenaScreen';
import { markRadioSeen } from '../../src/arena/settings';
import { copy } from '../../src/copy/es';
import { parseRich } from '../../src/perkins/rich';
import { richPlain } from '../../src/perkins/RichText';
import '../../src/styles/app.css';

// The admin debug mode in a real browser (2026-11-15): the side panel, the read-out and the collisions over the run,
// from a laptop to a large screen, inside the screen (nothing goes sideways). With VITE_ARENA_SHOTS=1 it saves
// screenshots for review.

const run: RunStart = {
  id: '00000000-0000-4000-8000-000000000003',
  seed: '20261115',
  sector: 'outer-nebula',
  probe: 'lumen',
  relics: [],
  bonuses: [],
  variant: null,
  anomaly: null,
  skin: null,
  accountLevel: 1,
  content: DEFAULT_CONTENT,
  contentVersion: 12,
  startedAt: '2026-11-15T10:00:00.000Z',
};

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  localStorage.clear();
});

const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === name);

test.each([
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
])('el panel de depuración a %ix%i: dentro de la pantalla, con información y colisiones', async (width, height) => {
  await page.viewport(width, height);
  document.body.style.margin = '0';
  const host = document.createElement('div');
  document.body.appendChild(host);
  let sim: Sim | null = null;
  root = createRoot(host);
  root.render(
    createElement(ArenaScreen, {
      run,
      onEnd: () => {},
      onSim: (s: Sim) => {
        sim ??= s;
      },
      debug: { test: true, draft: false, markTest: async () => {} },
    }),
  );
  await vi.waitFor(() => expect(sim).not.toBeNull(), { timeout: 20_000 });
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F2', key: 'F2' }));
  await vi.waitFor(() => expect(document.querySelector('.debug-panel')).not.toBeNull());
  button(copy.arena.debug.info)?.click();
  button(copy.arena.debug.hitboxes)?.click();
  button(copy.arena.debug.god)?.click();
  document.querySelector<HTMLElement>('.debug-list li')?.click();
  await vi.waitFor(() => expect(document.querySelector('.debug-info')).not.toBeNull());
  await new Promise((r) => setTimeout(r, 900));
  // A busy browser may lose the window's focus, which pauses the run: the panel stays and the pause dialog waits.
  const panel = document.querySelector<HTMLElement>('.debug-panel')!.getBoundingClientRect();
  const info = document.querySelector<HTMLElement>('.debug-info')!.getBoundingClientRect();
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  expect(panel.right).toBeLessThanOrEqual(width);
  expect(panel.bottom).toBeLessThanOrEqual(height);
  expect(info.left).toBeGreaterThanOrEqual(0);
  expect(info.bottom).toBeLessThanOrEqual(height);
  // The panel and the read-out never cover each other.
  expect(info.right).toBeLessThan(panel.left);
  if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/debug-${width}.png` });
});

// PERKINS's channel (lote 1.1; centre-screen notices since 2026-11-16): «Avanzas a la capa 2» on his card at the top
// centre, under the HUD's top row, inside the screen, from a laptop to a large screen.
test.each([
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
])('el canal de PERKINS a %ix%i: visible, dentro y debajo de la fila de arriba', async (width, height) => {
  await page.viewport(width, height);
  document.body.style.margin = '0';
  const host = document.createElement('div');
  document.body.appendChild(host);
  let sim: Sim | null = null;
  // His opening line is not what this looks at.
  for (const id of ['start', 'sector:outer-nebula', 'levelup', 'layer']) markRadioSeen(id);
  root = createRoot(host);
  root.render(createElement(ArenaScreen, { run, onEnd: () => {}, onSim: (s: Sim) => (sim ??= s), debug: { test: true, draft: false, markTest: async () => {} } }));
  await vi.waitFor(() => expect(sim).not.toBeNull(), { timeout: 20_000 });
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F2', key: 'F2' }));
  await vi.waitFor(() => expect(document.querySelector('.debug-panel')).not.toBeNull());
  button(copy.arena.debug.layer)?.click();
  button(copy.arena.debug.close)?.click();
  document.querySelector<HTMLButtonElement>('.debug-x')?.click();
  // The notice comes with the run's next frames: on a whole shard of pages with software WebGL that took up to 2.5 s
  // (measured), past the default second.
  const card = await vi.waitFor(
    () => {
      const el = document.querySelector<HTMLElement>('.rn-card.t-info');
      if (!el) throw new Error('sin aviso');
      return el;
    },
    { timeout: 10_000 },
  );
  await new Promise((r) => setTimeout(r, 700));
  expect(card.querySelector('.rn-typed')!.textContent).toBe(richPlain(parseRich(copy.arena.notices.layer(2))));
  const box = card.getBoundingClientRect();
  const top = document.querySelector<HTMLElement>('.hud-top')!.getBoundingClientRect();
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(width);
  // At 2560 and up his card shares the HUD's zoom (beta 1.2, M1): 560 of its own pixels, a quarter bigger on screen.
  const zoom = Number(getComputedStyle(card.closest('.rn-wrap')!).zoom) || 1;
  expect(box.width).toBeLessThanOrEqual(560 * zoom + 0.5);
  expect(box.top).toBeGreaterThan(top.bottom);
  expect(Math.abs(box.left + box.width / 2 - width / 2)).toBeLessThan(2);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/rn-arena-${width}.png` });
});

// A pending minor (2026-11-16): on a short screen the read-out does not fit, so it scrolls inside itself (and takes the
// wheel and the pointer over it).
test('en una pantalla baja la información se desplaza por dentro', async () => {
  await page.viewport(1280, 560);
  document.body.style.margin = '0';
  const host = document.createElement('div');
  document.body.appendChild(host);
  let sim: Sim | null = null;
  root = createRoot(host);
  root.render(createElement(ArenaScreen, { run, onEnd: () => {}, onSim: (s: Sim) => (sim ??= s), debug: { test: true, draft: false, markTest: async () => {} } }));
  await vi.waitFor(() => expect(sim).not.toBeNull(), { timeout: 20_000 });
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F2', key: 'F2' }));
  await vi.waitFor(() => expect(document.querySelector('.debug-panel')).not.toBeNull());
  button(copy.arena.debug.info)?.click();
  const info = await vi.waitFor(() => {
    const el = document.querySelector<HTMLElement>('.debug-info');
    if (!el) throw new Error('sin información');
    return el;
  });
  expect(info.getBoundingClientRect().bottom).toBeLessThanOrEqual(560);
  expect(info.scrollHeight).toBeGreaterThan(info.clientHeight);
  expect(getComputedStyle(info).pointerEvents).toBe('auto');
  info.scrollTop = info.scrollHeight;
  expect(info.scrollTop).toBeGreaterThan(0);
});
