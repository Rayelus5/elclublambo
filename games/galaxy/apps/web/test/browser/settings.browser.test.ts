import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { PauseMenu } from '../../src/arena/hud/PauseMenu';
import { SettingsScreen } from '../../src/hub/SettingsScreen';
import { SETTINGS_TABS } from '../../src/settings/SettingsPanel';
import { applyPrefs, resetPrefs, setPrefs } from '../../src/settings/prefs';
import { startSync } from '../../src/settings/sync';
import '../../src/styles/app.css';

// The redesigned settings in a real browser (plan «escáner pro», part A): every tab fits the screen at the usual
// desktop sizes with no sideways scroll, the controls draw with the game's own look, and the pause's settings fit a
// 1280×720 screen with no scrollbar. VITE_SETTINGS_SHOTS=1 saves a screenshot of each tab and of the pause.

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function mount(path: string, element: ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  host.id = 'root';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() =>
    root!.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
        createElement(MemoryRouter, { initialEntries: [path] }, createElement(Routes, null, createElement(Route, { path: '*', element }))),
      ),
    ),
  );
}

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`cada pestaña de Ajustes cabe y se ve con sus controles a ${w}×${h}`, async () => {
    await page.viewport(w, h);
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    for (const tab of SETTINGS_TABS) {
      mount(`/ajustes?seccion=${tab}`, createElement(SettingsScreen));
      await wait(400);
      const shell = document.querySelector<HTMLElement>('.settings-shell')!;
      const box = shell.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(w);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
      for (const row of shell.querySelectorAll<HTMLElement>('.setting')) {
        const r = row.getBoundingClientRect();
        expect(r.right).toBeLessThanOrEqual(box.right + 0.5);
        const control = row.querySelector<HTMLElement>('.setting-control')!.getBoundingClientRect();
        expect(control.right).toBeLessThanOrEqual(r.right + 0.5);
      }
      if (tab === 'sonido') {
        // The slider is drawn by the game (no native look) and its knob sits where the value says.
        const input = shell.querySelector<HTMLInputElement>('.slider-input')!;
        expect(getComputedStyle(input).appearance).toBe('none');
        const sw = shell.querySelector<HTMLElement>('.switch')!.getBoundingClientRect();
        expect(Math.round(sw.width)).toBe(62);
      }
      if (import.meta.env['VITE_SETTINGS_SHOTS'] && w === 1600) await page.screenshot({ path: `__shots__/settings-${tab}.png`, element: shell });
      root!.unmount();
      root = null;
      document.body.innerHTML = '';
    }
  }, 60_000);
}

test('los ajustes de la pausa caben sin barra en 1280×720', async () => {
  await page.viewport(1280, 720);
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  mount('/', createElement(PauseMenu, { manualAim: false, onManualAim: () => {}, onResume: () => {}, onAbandon: () => {} }));
  await wait(200);
  (document.querySelector<HTMLButtonElement>('.pause-actions .lip.pill:nth-child(2)')!).click();
  await wait(400);
  for (const tab of SETTINGS_TABS) {
    [...document.querySelectorAll<HTMLButtonElement>('.settings-tab')][SETTINGS_TABS.indexOf(tab)]!.click();
    await wait(350);
    const modal = document.querySelector<HTMLElement>('.modal.pause-settings')!;
    const r = modal.getBoundingClientRect();
    expect(r.top).toBeGreaterThanOrEqual(0);
    expect(r.bottom).toBeLessThanOrEqual(720);
    expect(modal.scrollHeight).toBeLessThanOrEqual(modal.clientHeight + 1);
    if (import.meta.env['VITE_SETTINGS_SHOTS'] && (tab === 'sonido' || tab === 'graficos' || tab === 'controles' || tab === 'ayuda')) await page.screenshot({ path: `__shots__/settings-pause-${tab}.png`, element: modal });
  }
}, 60_000);

// A scale bigger than the screen fits: Gráficos says how far it goes, in the pause too, and the pause still fits.
test('con la escala por encima de lo que cabe, la pausa dice hasta dónde llega y sigue cabiendo en 1280×720', async () => {
  await page.viewport(1280, 720);
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  setPrefs({ hudScale: 130 });
  try {
    mount('/', createElement(PauseMenu, { manualAim: false, onManualAim: () => {}, onResume: () => {}, onAbandon: () => {} }));
    await wait(200);
    (document.querySelector<HTMLButtonElement>('.pause-actions .lip.pill:nth-child(2)')!).click();
    await wait(400);
    [...document.querySelectorAll<HTMLButtonElement>('.settings-tab')][SETTINGS_TABS.indexOf('graficos')]!.click();
    await wait(350);
    const modal = document.querySelector<HTMLElement>('.modal.pause-settings')!;
    expect(modal.textContent).toContain('En esta pantalla llega hasta el 100 %');
    const r = modal.getBoundingClientRect();
    expect(r.bottom).toBeLessThanOrEqual(720);
    expect(modal.scrollHeight).toBeLessThanOrEqual(modal.clientHeight + 1);
    if (import.meta.env['VITE_SETTINGS_SHOTS']) await page.screenshot({ path: '__shots__/settings-pause-graficos-limite.png', element: modal });
  } finally {
    resetPrefs();
  }
}, 60_000);

// Plan «ajustes en la cuenta»: the line saying the settings are kept on the account sits at the header's end, on one
// line, without pushing anything sideways. VITE_SETTINGS_SHOTS=1 saves it.
for (const [w, h] of [
  [1280, 720],
  [390, 844],
] as const) {
  test(`«Guardados en tu cuenta» cabe en la cabecera de Ajustes a ${w}×${h}`, async () => {
    await page.viewport(w, h);
    // A clean browser: what another file left (the release notes seen, read into memory when this file loaded) would
    // make the sync save first and show «Guardando…» (CI, 2026-11-22).
    localStorage.clear();
    resetPrefs();
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    const stop = startSync({ load: async () => ({ settings: { v: 1 }, updatedAt: null }), save: async () => ({}) });
    try {
      mount('/ajustes', createElement(SettingsScreen));
      // Waits for the account's answer (a slow CI machine takes longer than a fixed pause).
      await expect.poll(() => document.querySelector<HTMLElement>('.settings-sync')?.textContent, { timeout: 5000 }).toBe('Guardados en tu cuenta');
      const note = document.querySelector<HTMLElement>('.settings-sync')!;
      const box = note.getBoundingClientRect();
      expect(box.right).toBeLessThanOrEqual(w);
      expect(box.height).toBeLessThan(30);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
      if (import.meta.env['VITE_SETTINGS_SHOTS']) await page.screenshot({ path: `__shots__/settings-sync-${w}.png` });
    } finally {
      stop();
    }
  });
}

// The run's HUD scale (the owner, 2026-12-13): the HUD's pieces and the map's cards take it, times the quarter that large
// screens add; the menus keep their size.
for (const [w, h, k] of [
  [1920, 1080, 1.2],
  [2560, 1080, 1.2],
  [2560, 1440, 1.5],
] as const) {
  test(`con la escala de HUD al 120 %, el HUD de la incursión se ve a ${k}× en ${w}×${h} y los menús no cambian`, async () => {
    await page.viewport(w, h);
    setPrefs({ hudScale: 120 });
    const stop = applyPrefs();
    const arena = document.createElement('div');
    arena.className = 'arena';
    for (const name of ['arena-hud', 'hud-boss', 'rn-wrap', 'coop-team', 'pin-layer']) {
      const el = document.createElement('div');
      el.className = name;
      arena.append(el);
    }
    const hub = document.createElement('div');
    hub.className = 'hub';
    // An admin's replay or live watch draws the same HUD in a narrower stage: it keeps the HUD's own size, not the
    // admin's scale (the final review, 2026-12-13).
    const stage = document.createElement('div');
    stage.className = 'replay-stage';
    for (const name of ['arena-hud', 'pin-layer']) {
      const el = document.createElement('div');
      el.className = name;
      stage.append(el);
    }
    document.body.append(arena, hub, stage);
    try {
      for (const name of ['arena-hud', 'hud-boss', 'rn-wrap', 'coop-team']) {
        expect(Number(getComputedStyle(arena.querySelector(`.${name}`)!).zoom), name).toBeCloseTo(k, 5);
      }
      // pins.ts reads the cards' scale as a number.
      expect(Number.parseFloat(getComputedStyle(arena.querySelector('.pin-layer')!).getPropertyValue('--pin-k'))).toBeCloseTo(k, 5);
      expect(getComputedStyle(hub).zoom).toBe(w >= 2560 && h >= 1200 ? '1.25' : '1');
      const own = w >= 2560 && h >= 1200 ? 1.25 : 1;
      expect(Number(getComputedStyle(stage.querySelector('.arena-hud')!).zoom), 'repetición').toBeCloseTo(own, 5);
      expect(Number.parseFloat(getComputedStyle(stage.querySelector('.pin-layer')!).getPropertyValue('--pin-k')), 'tarjetas de la repetición').toBeCloseTo(own, 5);
    } finally {
      stop();
      document.documentElement.style.removeProperty('--hud-k');
      resetPrefs();
    }
  });
}
