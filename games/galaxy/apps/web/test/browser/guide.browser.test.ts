import { type BannerView, defaultGuideConfigs, type GuideFacts, guideFacts, type SectorCard } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { GACHA_KEY } from '../../src/api/economy';
import { GUIDE_KEY } from '../../src/api/guide';
import { HANGAR_KEY } from '../../src/api/runs';
import { ME_KEY } from '../../src/auth/useMe';
import { PauseMenu } from '../../src/arena/hud/PauseMenu';
import { GuideScreen } from '../../src/guide/GuideScreen';
import { PauseReader } from '../../src/guide/PauseReader';
import type { PauseFocus } from '../../src/guide/pause';
import { resetReadCache } from '../../src/guide/read';
import { resetPrefs } from '../../src/settings/prefs';
import '../../src/styles/app.css';

// The Guide in a real browser (beta 1.2, G1–G2; Guía limpia; DESIGN_SYSTEM §8 octovicies; approved demo «Guía»): the home, the
// results and all fourteen chapters fit every screen with no sideways scroll; on a chapter, from 1600 px the chapters'
// rail sits beside the page, below it they are tabs on top. VITE_GUIDE_SHOTS=1 saves screenshots.

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  document.body.classList.remove('ready', 'settled');
  vi.unstubAllGlobals();
  localStorage.clear();
  resetReadCache();
  resetPrefs();
});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The facts as GET /guide builds them, from the keys' defaults. */
const facts = (): GuideFacts => guideFacts(defaultGuideConfigs(DEFAULT_CONTENT));

// An account at level 18 with the first three sectors open, an hour and twenty minutes played today.
const cards = DEFAULT_CONTENT.sectors.map((s, i) => ({ id: s.id, unlocked: i < 3 }) as unknown as SectorCard);
const banners = [
  { id: 'standard', kind: 'standard', name: 'Escáner profundo', currency: 'signal', nextRates: [], sinceLegendary: 37, untilGuarantee: 43, welcome: false },
  { id: 'navidad', kind: 'event', name: 'Escáner de Navidad', currency: 'event', nextRates: [], sinceLegendary: 4, untilGuarantee: 76, welcome: false, untilFeatured: 54, featuredEvery: 120 },
] as BannerView[];

function client() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(GUIDE_KEY, facts());
  client.setQueryData(HANGAR_KEY, { sectors: cards, daily: { playedSeconds: 4800 }, probes: DEFAULT_CONTENT.probes.map((p, i) => ({ id: p.id, unlocked: i < 3 })) });
  client.setQueryData(GACHA_KEY, { banners, wallet: { coins: 12_840, dust: 2_310, signal: 14, material: 86, components: 31 } });
  client.setQueryData(['boosts'], { boosts: [{ id: 'doble-polvo', name: 'Doble polvo', currency: 'dust', factor: 2, endsAt: '2026-12-14T00:00:00.000Z' }], anomaly: { id: 'frost-trail', name: 'Escarcha', description: 'Algunos enemigos dejan un rastro de hielo que te frena hasta que se derrite' } });
  client.setQueryData(ME_KEY, { level: 18 });
  return client;
}

function host(): Root {
  document.body.classList.add('ready', 'settled');
  const host = document.createElement('div');
  host.id = 'root';
  document.body.append(host);
  return createRoot(host);
}

function mount(path: string) {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  localStorage.setItem('galaxy.guide.read', JSON.stringify(['start', 'run']));
  root = host();
  const screen = createElement(GuideScreen);
  flushSync(() =>
    root!.render(
      createElement(
        QueryClientProvider,
        { client: client() },
        createElement(MemoryRouter, { initialEntries: [path] }, createElement(Routes, null, createElement(Route, { path: '/guia', element: screen }), createElement(Route, { path: '/guia/:capitulo', element: screen }), createElement(Route, { path: '/guia/:capitulo/:seccion', element: screen }))),
      ),
    ),
  );
}

const VIEWS: [name: string, path: string][] = [
  ['home', '/guia'],
  ['buscar', '/guia?q=baliza'],
  ['primeros-pasos', '/guia/primeros-pasos'],
  ['incursion', '/guia/incursion'],
  ['mejoras', '/guia/mejoras'],
  ['capas', '/guia/capas-y-nucleos'],
  ['sectores', '/guia/sectores'],
  ['botin', '/guia/botin'],
  ['escaner', '/guia/escaner'],
  ['reliquias', '/guia/reliquias'],
  ['estacion', '/guia/estacion'],
  ['sondas', '/guia/sondas'],
  ['en-grupo', '/guia/en-grupo'],
  ['temporada', '/guia/temporada'],
  ['social', '/guia/social'],
  ['tu-cuenta', '/guia/tu-cuenta'],
];
/** The sections worth a picture of their own: [view, section]. */
const DEEP: [name: string, path: string][] = [
  ['sectores-nivel', '/guia/sectores/nivel-de-cuenta'],
  ['botin-largas', '/guia/botin/incursiones-largas'],
  ['estacion-laboratorio', '/guia/estacion/laboratorio'],
  ['sondas-niveles', '/guia/sondas/niveles'],
  // SIM 1.28.0: what each level gives once everything is at its top.
  ['mejoras-al-maximo', '/guia/mejoras/al-maximo'],
];

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`la Guía cabe a ${w}×${h} en cada vista, con los capítulos al lado desde 1600`, async () => {
    await page.viewport(w, h);
    for (const [name, path] of [...VIEWS, ...DEEP]) {
      mount(path);
      // A section's diagrams play their intro once on screen: the picture waits until they settle.
      await wait(DEEP.some(([n]) => n === name) ? 2200 : 900);
      expect(document.querySelector('.gd-body'), name).not.toBeNull();
      expect(document.documentElement.scrollWidth, name).toBeLessThanOrEqual(w);
      for (const el of document.querySelectorAll<HTMLElement>('.gd-scroll')) expect(el.scrollWidth, `${name} scroll`).toBeLessThanOrEqual(el.clientWidth + 1);
      const main = document.querySelector<HTMLElement>('.gd-main')!.getBoundingClientRect();
      expect(main.right, name).toBeLessThanOrEqual(w + 1);
      const nav = document.querySelector<HTMLElement>('.gd-nav');
      if (path.split('/').length > 2) {
        const r = nav!.getBoundingClientRect();
        if (w >= 1600) expect(r.right, `${name}: the rail beside the page`).toBeLessThanOrEqual(main.left);
        else expect(r.bottom, `${name}: the tabs above the page`).toBeLessThanOrEqual(main.top);
        // The chapter you are on is always in view, in the rail and in the strip of tabs.
        const cur = nav!.querySelector('[aria-current="page"]')!.getBoundingClientRect();
        expect(cur.left, `${name}: the current tab in view`).toBeGreaterThanOrEqual(r.left);
        expect(cur.right, `${name}: the current tab in view`).toBeLessThanOrEqual(r.right);
      } else expect(nav, `${name}: no rail on the home`).toBeNull();
      // A section's address opens it even when folded under «Detalles» (Guía limpia): its drawings lay out and paint.
      const slug = DEEP.find(([n]) => n === name)?.[1].split('/')[3];
      if (slug) {
        const sec = document.querySelector<HTMLElement>(`#gd-${slug}`)!;
        expect(sec.closest('[hidden]'), `${name}: open`).toBeNull();
        for (const cv of sec.querySelectorAll('canvas')) {
          expect(cv.clientHeight, `${name}: drawing laid out`).toBeGreaterThan(0);
          const x = cv.getContext('2d');
          if (!x || !cv.width || !cv.height) continue;
          const px = x.getImageData(0, 0, cv.width, cv.height).data;
          let painted = false;
          for (let i = 3; i < px.length && !painted; i += 4 * 7) painted = px[i]! > 0;
          expect(painted, `${name}: drawing painted`).toBe(true);
        }
      }
      if (import.meta.env['VITE_GUIDE_SHOTS']) await page.screenshot({ path: `__shots__/guide-${name}-${w}.png` });
      root?.unmount();
      root = null;
      document.body.innerHTML = '';
    }
  });
}

// The Guide from the run's pause (G2; approved demo «La Guía desde la pausa»): the pause menu with its «Guía» entry, and
// the reader over the frozen run, a Núcleo in front: inside the window at every size, its index and page scrolling
// inside it.
const CORE: PauseFocus = { chapter: 'layers', sections: ['fases', 'baliza'], now: 'un Núcleo' };

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`la Guía en la pausa cabe a ${w}×${h}`, async () => {
    await page.viewport(w, h);
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    root = host();
    flushSync(() => root!.render(createElement(PauseMenu, { manualAim: false, onManualAim: () => {}, onResume: () => {}, onAbandon: () => {}, guide: CORE })));
    await wait(500);
    const menu = document.querySelector<HTMLElement>('.modal.pause')!.getBoundingClientRect();
    expect(menu.right).toBeLessThanOrEqual(w);
    expect(document.querySelector('.gd-pzguide em'), 'new until opened').not.toBeNull();
    if (import.meta.env['VITE_GUIDE_SHOTS']) await page.screenshot({ path: `__shots__/guide-pausemenu-${w}.png` });
    root.unmount();
    document.body.innerHTML = '';

    root = host();
    flushSync(() => root!.render(createElement(QueryClientProvider, { client: client() }, createElement(PauseReader, { focus: CORE, onBack: () => {}, onResume: () => {} }))));
    await wait(1600);
    const box = document.querySelector<HTMLElement>('.modal.gd-reader')!.getBoundingClientRect();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(w);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(w);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(h);
    for (const sel of ['.gd-rscroll', '.gd-rlist']) {
      const el = document.querySelector<HTMLElement>(sel)!;
      expect(el.scrollWidth, sel).toBeLessThanOrEqual(el.clientWidth + 1);
    }
    // The page opens on what is in front, with the Núcleo's phases.
    expect(document.querySelector('.gd-rnow')?.textContent).toContain('un Núcleo');
    expect(document.querySelector('#gd-fases')?.closest('[hidden]'), 'the phases open').toBeNull();
    expect(document.querySelector('#gd-fases')).not.toBeNull();
    const foot = document.querySelector<HTMLElement>('.gd-rfoot')!.getBoundingClientRect();
    expect(foot.bottom).toBeLessThanOrEqual(box.bottom + 1);
    if (import.meta.env['VITE_GUIDE_SHOTS']) await page.screenshot({ path: `__shots__/guide-pause-${w}.png` });
  });
}
