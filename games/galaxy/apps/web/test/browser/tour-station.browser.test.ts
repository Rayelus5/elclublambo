import type { OnboardingView, StationView, TutorialView } from '@galaxy/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { copy } from '../../src/copy/es';
import { richPlain } from '../../src/perkins/RichText';
import { parseRich } from '../../src/perkins/rich';
import { setPrefs } from '../../src/settings/prefs';
import { StationScreen } from '../../src/station/StationScreen';
import { TourProvider } from '../../src/tour/TourProvider';
import '../../src/styles/app.css';

// The tutorial's station chapter on the real station, in a real browser (tutorial v2): the cycle over the veil, then
// inside the refinery's panel the docked card with what to press lit up (never covered by the card), PERKINS's rush
// draining the queue fast, and collecting. VITE_TOUR_SHOTS=1 saves each moment for review.

const t = copy.tour;
const rooms: StationView['rooms'] = [
  { id: 'scanner', state: 'working', level: 1, maxLevel: 1, next: null },
  { id: 'planetarium', state: 'working', level: 1, maxLevel: 1, next: null },
  { id: 'lab', state: 'broken', level: 0, maxLevel: 5, next: { cost: { components: 120, coins: 0 } } },
  { id: 'hangar', state: 'working', level: 1, maxLevel: 1, next: null },
  { id: 'collider', state: 'working', level: 1, maxLevel: 1, next: null },
  { id: 'comms', state: 'broken', level: 0, maxLevel: 1, next: { cost: { components: 60, coins: 0 } } },
  { id: 'refinery', state: 'working', level: 1, maxLevel: 5, next: { cost: { components: 40, coins: 500 }, gives: { rate: 30, capacity: 150 } } },
  { id: 'antenna', state: 'broken', level: 0, maxLevel: 5, next: { cost: { components: 30, coins: 0 }, gives: { rate: 0.125 } } },
  { id: 'archive', state: 'future', level: 0, maxLevel: 0, next: null },
  { id: 'trophies', state: 'future', level: 0, maxLevel: 0, next: null },
];
const fresh: StationView = {
  rooms,
  refinery: { level: 1, rate: 20, capacity: 100, queue: 0, ready: 0, nextAt: null },
  antenna: { level: 0, rate: 0, capHours: 8, accrued: 0, fullAt: null },
  wallet: { coins: 300, dust: 120, signal: 0, material: 48, components: 30 },
};
const loaded: StationView = { ...fresh, refinery: { ...fresh.refinery, queue: 48, nextAt: '2026-12-04T23:00:00.000Z' }, wallet: { ...fresh.wallet, material: 0 } };
const rushed: StationView = { ...loaded, refinery: { ...loaded.refinery, queue: 0, ready: 48, nextAt: null } };
const tutorial: TutorialView = { status: 'active', chapter: 'station', gift: 30, step: null, rush: true, tips: [], stationOffer: false, replay: null };
const onboarding: OnboardingView = { probeTest: true, firstRun: true, welcomePulls: true, repairRoom: false, equipRelic: true };

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  setPrefs({ motion: 'system' });
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function mount(): void {
  let station = fresh;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = String(url).replace(/\?.*$/, '');
      const method = init?.method ?? 'GET';
      if (path.endsWith('/auth/me')) return json({ id: 'a1', username: 'nuevo', roles: [] });
      if (path.endsWith('/tutorial/rush')) return json((station = rushed));
      if (path.endsWith('/tutorial')) return json(tutorial);
      if (path.endsWith('/onboarding')) return json(onboarding);
      if (path.endsWith('/station/refinery/load') && method === 'POST') return json((station = loaded));
      if (path.endsWith('/station')) return json(station);
      return json({ error: 'not_found' }, 404);
    }),
  );
  document.body.style.margin = '0';
  const host = document.createElement('div');
  document.body.appendChild(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(host);
  root.render(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, { initialEntries: ['/estacion'] }, createElement(Fragment, null, createElement(StationScreen), createElement(TourProvider)))));
}

const card = () => document.querySelector<HTMLElement>('.tour-card');
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim().startsWith(name));
async function until<T>(get: () => T | null | undefined | false, ms = 4000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = get();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await wait(50);
  }
}
/** «Siguiente»: the first press finishes the text, the second moves on. */
async function next(): Promise<void> {
  const b = await until(() => card()?.querySelector<HTMLButtonElement>('.pk-next'));
  b.click();
  await wait(60);
  if (card()?.querySelector('.pk-caret') === null) b.click();
  await wait(400);
}
const said = (text: string) => until(() => card()?.querySelector('.sr-only')?.textContent === richPlain(parseRich(text)));
/** Once the card's entrance (a slide up) is over: a slow machine can catch it halfway. */
async function settled(): Promise<HTMLElement> {
  const c = await until(() => card());
  await Promise.all(c.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished));
  return c;
}
const overlap = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const shot = async (name: string, w: number) => {
  if (import.meta.env['VITE_TOUR_SHOTS']) await page.screenshot({ path: `__shots__/tour-station-${name}-${w}.png` });
};

for (const [w, h] of [
  [1280, 720],
  [1920, 1080],
] as const) {
  test(`el capítulo de la estación sobre la estación de verdad a ${w}×${h}`, async () => {
    setPrefs({ motion: 'full' });
    await page.viewport(w, h);
    mount();
    await until(() => card());
    await next();
    await until(() => document.querySelector('.pk-cycle'));
    await wait(3400);
    await shot('cycle', w);
    await next();
    await until(() => document.querySelector('.pk-vs'));
    await next();
    // The refinery's room in the hole: open it.
    const room = await until(() => document.querySelector<HTMLElement>('[data-tour="room-refinery"]'));
    await wait(600);
    await shot('open', w);
    room.click();
    // Inside the panel: the card docked, Cargar lit up and in sight.
    const glow = await until(() => document.querySelector<HTMLElement>('.pk-glow'));
    expect(glow.dataset['tour']).toBe('refinery-load');
    await until(() => card()?.classList.contains('compact'), 3000);
    const docked = (await settled()).getBoundingClientRect();
    expect(overlap(docked, glow.getBoundingClientRect())).toBe(false);
    // Docked in the bottom right corner, whole.
    expect(docked.top).toBeGreaterThanOrEqual(0);
    expect(Math.round(h - docked.bottom)).toBe(24);
    expect(Math.round(w - docked.right)).toBe(24);
    await shot('load', w);
    (await until(() => button('Cargar 48'))).click();
    // PERKINS speeds it up: the queue drains with the fast-forward sign, then the components are ready. The sign comes
    // 0.7 s after his card is typed out, and on a whole shard the typing took up to 4.1 s (measured in PERKINS's test).
    await until(() => document.querySelector('.panel-meter.pk-rushing .pk-ff'), 10_000);
    await wait(900);
    await shot('rush', w);
    await until(() => button(copy.station.refinery.collect(48)), 6000);
    const lit = await until(() => document.querySelector<HTMLElement>('.pk-glow[data-tour="refinery-collect"]'));
    expect(overlap((await settled()).getBoundingClientRect(), lit.getBoundingClientRect())).toBe(false);
    await shot('collect', w);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    await said(t.station.collect);
  });
}
