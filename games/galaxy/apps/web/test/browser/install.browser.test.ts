import type { MeResponse } from '@galaxy/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { GACHA_KEY } from '../../src/api/economy';
import { SettingsScreen } from '../../src/hub/SettingsScreen';
import { TitleScreen } from '../../src/hub/TitleScreen';
import { resetInstall, watchInstall } from '../../src/pwa/install';
import '../../src/styles/app.css';
import fredokaUrl from '../../public/fonts/fredoka-latin.woff2?url';

// The installable app in a real Chromium (galaxysurvivor.es plan, PR 3): the install pill at the end of the title
// screen's foot, with the shop open too (the widest foot), and Ajustes › Gráficos with «Pantalla completa» and the HUD
// scale and, since 2026-12-13 (the owner), without «Instalar el juego», at the usual desktop sizes with no sideways
// scroll. VITE_INSTALL_SHOTS=1 saves screenshots.

const SIZES = [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const;
const me: MeResponse = { id: 'a1', username: 'sonda_rayo', roles: [], mfa: false, level: 3 };
const shots = Boolean(import.meta.env['VITE_INSTALL_SHOTS']);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/**
 * The game's text font (Fredoka) before measuring, as the player sees it: the page's @font-face points at /galaxy/fonts,
 * which this test server does not serve, so each runner would measure its own fallback font (wider on Linux).
 */
async function gameFonts() {
  if (![...document.fonts].some((f) => f.family === 'Fredoka' && f.status === 'loaded')) {
    const face = new FontFace('Fredoka', `url(${fredokaUrl})`, { weight: '300 700' });
    document.fonts.add(face);
    await face.load();
  }
  await document.fonts.ready;
}

let root: Root | null = null;
let stop: () => void = () => {};
beforeEach(() => {
  resetInstall();
  stop = watchInstall(window);
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = '/galaxy/manifest.webmanifest';
  document.head.append(link);
  localStorage.clear();
});
afterEach(() => {
  stop();
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  document.head.querySelectorAll('link[rel="manifest"]').forEach((l) => l.remove());
  document.body.classList.remove('ready', 'settled');
  vi.unstubAllGlobals();
});

function offerInstall() {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
  event.prompt = async () => {};
  event.userChoice = Promise.resolve({ outcome: 'dismissed' });
  window.dispatchEvent(event);
}

function mount(path: string, element: ReturnType<typeof createElement>, client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  const host = document.createElement('div');
  host.id = 'root';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() =>
    root!.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(MemoryRouter, { initialEntries: [path] }, createElement(Routes, null, createElement(Route, { path: '*', element }))),
      ),
    ),
  );
}

for (const [w, h] of SIZES) {
  test(`Ajustes › Gráficos con pantalla completa y la escala de HUD cabe, sin instalar, a ${w}×${h}`, async () => {
    await page.viewport(w, h);
    offerInstall();
    mount('/ajustes?seccion=graficos', createElement(SettingsScreen));
    await gameFonts();
    await wait(400);
    const shell = document.querySelector<HTMLElement>('.settings-shell')!;
    const box = shell.getBoundingClientRect();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    expect(shell.textContent).not.toContain('Instalar el juego');
    const rows = [...shell.querySelectorAll<HTMLElement>('.setting')];
    const full = rows.find((r) => r.textContent?.includes('Pantalla completa'))!;
    const hud = rows.find((r) => r.textContent?.includes('Escala de HUD (interfaz)'))!;
    expect(full.querySelector('[role="switch"]')).not.toBeNull();
    expect(hud.querySelector('input[type="range"]')).not.toBeNull();
    for (const row of [full, hud]) {
      const r = row.getBoundingClientRect();
      expect(r.right).toBeLessThanOrEqual(box.right + 0.5);
      expect(row.querySelector<HTMLElement>('.setting-control')!.getBoundingClientRect().right).toBeLessThanOrEqual(r.right + 0.5);
    }
    if (shots) await page.screenshot({ path: `__shots__/install-settings-${w}.png`, element: shell });
  }, 30_000);

  for (const shop of [false, true]) {
    test(`la píldora de instalar cabe en una línea al final del pie${shop ? ', con la tienda abierta,' : ''} a ${w}×${h}`, async () => {
      await page.viewport(w, h);
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      client.setQueryData(GACHA_KEY, { banners: [], costs: { coins: 100, coinsFive: 475, coinsTen: 900, signals: 1 }, freePullAvailable: false, wallet: { coins: 1250, dust: 300, signal: 2 }, shop: { open: shop, offer: shop } });
      mount('/', createElement(TitleScreen, { me }), client);
      offerInstall();
      document.body.classList.add('ready', 'settled');
      // The game's fonts first: a busy runner can still be on the fallback font, wider, after a fixed wait.
      await gameFonts();
      await wait(600);
      const foot = document.querySelector<HTMLElement>('.hub-foot')!;
      const pill = foot.querySelector<HTMLElement>('.hub-install')!;
      const [go, hide] = [...pill.querySelectorAll<HTMLElement>('button')];
      const menu = document.querySelector<HTMLElement>('.menu')!.getBoundingClientRect();
      // One line: every pill of the foot on the same row, the install one too, inside the menu's column.
      const tops = [...foot.querySelectorAll<HTMLElement>(':scope > .pill, .hub-install-go')].map((p) => Math.round(p.getBoundingClientRect().top));
      expect(new Set(tops).size, tops.join(',')).toBe(1);
      expect(hide!.getBoundingClientRect().right).toBeLessThanOrEqual(menu.right + 0.5);
      expect(Math.abs(go!.getBoundingClientRect().height - foot.querySelector<HTMLElement>('.pill')!.getBoundingClientRect().height)).toBeLessThan(1);
      // «Instalar» when there is room; the icon alone (still named) beside the shop.
      const label = go!.querySelector<HTMLElement>('.hub-install-label')!;
      expect(getComputedStyle(label).display === 'none', `label at ${w}`).toBe(shop);
      expect(go!.getAttribute('aria-label')).toBe('Instalar el juego');
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
      if (shots) {
        await page.screenshot({ path: `__shots__/install-pill-foot-${shop ? 'tienda-' : ''}${w}.png`, element: document.querySelector<HTMLElement>('.menu')! });
        if (!shop) await page.screenshot({ path: `__shots__/install-pill-${w}.png` });
      }
    }, 30_000);
  }
}
