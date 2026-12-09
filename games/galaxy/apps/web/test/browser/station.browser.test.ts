import type { StationView } from '@galaxy/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { StationScreen } from '../../src/station/StationScreen';
import '../../src/styles/app.css';

// The station's screen in a real browser, with the rooms' Aseprite strips playing, for review screenshots
// (VITE_ARENA_SHOTS=1).

const view: StationView = {
  rooms: [
    { id: 'scanner', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'planetarium', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'lab', state: 'future', level: 0, maxLevel: 0, next: null },
    { id: 'hangar', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'collider', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'comms', state: 'future', level: 0, maxLevel: 0, next: null },
    { id: 'refinery', state: 'working', level: 2, maxLevel: 5, next: { cost: { components: 90, coins: 1200 } } },
    { id: 'antenna', state: 'broken', level: 0, maxLevel: 5, next: { cost: { components: 30, coins: 0 } } },
    { id: 'archive', state: 'future', level: 0, maxLevel: 0, next: null },
    { id: 'trophies', state: 'future', level: 0, maxLevel: 0, next: null },
  ],
  refinery: { level: 2, rate: 30, capacity: 150, queue: 62, ready: 18, nextAt: '2026-11-07T11:03:00.000Z' },
  antenna: { level: 0, rate: 0, capHours: 8, accrued: 0, fullAt: null },
  wallet: { coins: 1840, dust: 64, signal: 6, material: 145, components: 22 },
};

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

function mount(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(view), { status: 200, headers: { 'content-type': 'application/json' } })),
  );
  const host = document.createElement('div');
  document.body.style.margin = '0';
  document.body.appendChild(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(host);
  root.render(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, null, createElement(StationScreen))));
}

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`estación a ${w}×${h}`, async () => {
    await page.viewport(w, h);
    mount();
    await new Promise((r) => setTimeout(r, 1200));
    expect(document.querySelectorAll('.station-decks > li')).toHaveLength(10);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    // Beta 1.2, M2: seen, the hull's loops play; the «ready» glow breathes through a layer's opacity, not a shadow.
    expect(document.querySelector('.station-hull')!.classList.contains('station-paused')).toBe(false);
    const ready = document.querySelector<HTMLElement>('.room-ready')!;
    expect(getComputedStyle(ready).animationName).toBe('none');
    expect(getComputedStyle(ready, '::after').animationName).toBe('room-ready');
    if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/station-${w}.png` });
  }, 60_000);
}

test('panel de la refinería a 1600×900', async () => {
  await page.viewport(1600, 900);
  mount();
  await new Promise((r) => setTimeout(r, 1200));
  await userEvent.click(page.getByRole('button', { name: /Refinería/ }));
  await new Promise((r) => setTimeout(r, 500));
  expect(document.querySelector('.station-panel')).not.toBeNull();
  if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: '__shots__/station-refinery-1600.png' });
}, 60_000);

test('panel de la antena rota a 1600×900', async () => {
  await page.viewport(1600, 900);
  mount();
  await new Promise((r) => setTimeout(r, 1200));
  await userEvent.click(page.getByRole('button', { name: /Antena/ }));
  await new Promise((r) => setTimeout(r, 500));
  expect(document.querySelector('.station-panel')).not.toBeNull();
  if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: '__shots__/station-antenna-1600.png' });
}, 60_000);

// Station effects (lote 1.1, PR8): the moments in a real browser, for review screenshots. The server answers each
// action with its new view; nothing may grow sideways while they play.
const repaired: StationView = {
  ...view,
  rooms: view.rooms.map((r) => (r.id === 'antenna' ? { ...r, state: 'working', level: 1, next: { cost: { components: 40, coins: 400 } } } : r)),
  antenna: { level: 1, rate: 0.125, capHours: 8, accrued: 0, fullAt: '2026-11-07T18:00:00.000Z' },
  wallet: { ...view.wallet, components: 0 },
};
const collected: StationView = { ...view, refinery: { ...view.refinery, ready: 0 }, wallet: { ...view.wallet, components: 40 } };
const upgraded: StationView = {
  ...view,
  rooms: view.rooms.map((r) => (r.id === 'refinery' ? { ...r, level: 3, next: { cost: { components: 160, coins: 2400 } } } : r)),
  refinery: { ...view.refinery, level: 3, rate: 40, capacity: 220 },
  wallet: { ...view.wallet, components: 30, coins: 640 },
};

/** The station whose server answers each action with its new view. */
function mountActions(over: Partial<StationView> = {}): void {
  const start = { ...view, ...over };
  const answer = (url: string, post: boolean): StationView => {
    if (!post) return start;
    if (url.endsWith('/rooms/antenna/upgrade')) return repaired;
    if (url.endsWith('/refinery/collect')) return collected;
    if (url.endsWith('/rooms/refinery/upgrade')) return upgraded;
    return start;
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => new Response(JSON.stringify(answer(String(input), init?.method === 'POST')), { status: 200, headers: { 'content-type': 'application/json' } })),
  );
  const host = document.createElement('div');
  document.body.style.margin = '0';
  document.body.appendChild(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(host);
  root.render(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, null, createElement(StationScreen))));
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shot = async (name: string) => {
  if (import.meta.env['VITE_ARENA_SHOTS']) await page.screenshot({ path: `__shots__/${name}.png` });
};
/** Nothing grows sideways: neither the page nor the station. */
const noSideways = () => {
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  const station = document.querySelector('.station-root');
  expect(station && station.scrollWidth <= station.clientWidth).toBe(true);
};
/** Presses a panel's button at once (a real click waits for the page to settle, and the moment starts meanwhile). */
const press = (name: RegExp) => {
  const button = [...document.querySelectorAll<HTMLButtonElement>('.station-panel button')].find((b) => name.test(b.textContent ?? ''));
  expect(button).toBeDefined();
  button!.click();
};

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  // One moment a test (a slow screenshot must not make the next one miss its time): the shot is taken a while after
  // the moment's mark appears (the lights half on, the confetti in the air, PERKINS done typing).
  for (const [moment, mark, then, name] of [
    ['se enciende luz a luz', '.repair-lightup', 900, 'lightup'],
    ['cartel y confeti', '.celebrate-banner', 250, 'banner'],
    ['PERKINS contento', '.repair-pk', 2000, 'perkins'],
  ] as const) {
    if (name === 'lightup' && w !== 1600) continue;
    test(`reparar la Antena a ${w}×${h}: ${moment}`, async () => {
      await page.viewport(w, h);
      mountActions({ wallet: { ...view.wallet, components: 30 } });
      await wait(1200);
      await userEvent.click(page.getByRole('button', { name: /Antena/ }));
      await wait(400);
      press(/Reparar/);
      await vi.waitFor(() => expect(document.querySelector(mark)).not.toBeNull(), { timeout: 8000, interval: 30 });
      await wait(then);
      expect(document.querySelector(mark)).not.toBeNull();
      noSideways();
      await shot(`station-repair-${name}-${w}`);
    }, 60_000);
  }
}

test('recoger en la refinería a 1600×900: los componentes vuelan a la barra', async () => {
  await page.viewport(1600, 900);
  mountActions();
  await wait(1200);
  await userEvent.click(page.getByRole('button', { name: /Refinería/ }));
  await wait(400);
  press(/^Recoger/);
  await wait(450);
  expect(document.querySelectorAll('.claim-chip.components').length).toBeGreaterThan(3);
  noSideways();
  await shot('station-collect-1600');
  await wait(1400);
  await shot('station-collect-landed-1600');
}, 60_000);

test('mejorar la refinería a 1600×900: chispas y su nivel nuevo', async () => {
  await page.viewport(1600, 900);
  mountActions({ wallet: { ...view.wallet, components: 120 } });
  await wait(1200);
  await userEvent.click(page.getByRole('button', { name: /Refinería/ }));
  await wait(400);
  press(/Mejorar a nivel 3/);
  // Its sparks come with the server's answer: on a busy machine that can take longer than a moment (as the repair's).
  await vi.waitFor(() => expect(document.querySelector('.st-fx-pop')).not.toBeNull(), { timeout: 8000, interval: 30 });
  await wait(500);
  noSideways();
  await shot('station-upgrade-1600');
}, 60_000);
