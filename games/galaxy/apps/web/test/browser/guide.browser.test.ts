import { type BannerView, type GuideFacts, parseConfig, ROOM_MAX, type SectorCard, sectorPay, sectorStatus } from '@galaxy/shared';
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
import { GuideScreen } from '../../src/guide/GuideScreen';
import { resetReadCache } from '../../src/guide/read';
import { resetPrefs } from '../../src/settings/prefs';
import '../../src/styles/app.css';

// The Guide in a real browser (beta 1.2, G1; DESIGN_SYSTEM §8 octovicies; approved demo «Guía»): the home, the results
// and every chapter fit every screen with no sideways scroll; on a chapter, from 1600 px the chapters' rail sits beside
// the page, below it they are tabs on top. VITE_GUIDE_SHOTS=1 saves screenshots.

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
function facts(): GuideFacts {
  const account = parseConfig('account', {});
  const runs = parseConfig('runs', {});
  const coop = parseConfig('coop', {});
  const gacha = parseConfig('gacha', {});
  const sectors = parseConfig('sectors', {});
  const galaxies = parseConfig('galaxies', {});
  const redshift = parseConfig('redshift', {});
  const market = parseConfig('market', {});
  return {
    account: { xp: { ...account.xp }, minRunSeconds: account.minRunSeconds, levels: [...account.levels], maxLevel: account.levels.length + 1 },
    runs: { deathShare: runs.deathShare, depth: { ...runs.depth }, daily: { ...runs.daily }, caps: { coins: runs.caps.runCoins, dust: runs.caps.runDust, material: runs.caps.runMaterial, components: runs.caps.runComponents }, material: { ...runs.material }, signalChancePerBoss: runs.signalChancePerBoss },
    coop: { maxPlayers: ROOM_MAX, minLevel: coop.minLevel, reviveSeconds: coop.reviveSeconds, downSeconds: coop.downSeconds, reviveHp: coop.reviveHp, loot: [...coop.loot], points: [...coop.points], enemyHp: [...coop.enemyHp] },
    market: { commission: market.commission, minLevel: market.minLevel, minAccountDays: market.minAccountDays },
    social: { chatMinLevel: parseConfig('chat', {}).minLevel, clanMinLevel: parseConfig('clans', {}).minLevel, maxFriends: parseConfig('social', {}).maxFriends },
    redshift: { minLevel: redshift.minLevel, maxRank: redshift.maxRank, labLevels: [...redshift.labLevels], bonus: { ...redshift.bonus } },
    scanner: {
      tiers: [...gacha.tiers.base],
      mythic: gacha.mythic,
      pity: { base: gacha.standard.base, softStart: gacha.standard.softStart, softStep: gacha.standard.softStep, hard: gacha.standard.hard },
      featuredHard: gacha.featured.hard,
      costs: { coins: gacha.costs.coins, signals: gacha.costs.signals },
      fusion: { count: galaxies.fusion.count, dust: [...galaxies.fusion.dust] },
    },
    sectors: DEFAULT_CONTENT.sectors.map((s) => {
      const season = !!s.season;
      const status = sectorStatus({ id: s.id, season }, {}, sectors, { runs: 0 });
      return { id: s.id, pay: sectorPay(sectors, s.id), season, live: !season || sectors.season === s.id, condition: status.condition };
    }),
  };
}

// An account at level 18 with the first three sectors open, an hour and twenty minutes played today.
const cards = DEFAULT_CONTENT.sectors.map((s, i) => ({ id: s.id, unlocked: i < 3 }) as unknown as SectorCard);
const banners = [
  { id: 'standard', kind: 'standard', name: 'Escáner profundo', currency: 'signal', nextRates: [], sinceLegendary: 37, untilGuarantee: 43, welcome: false },
  { id: 'navidad', kind: 'event', name: 'Escáner de Navidad', currency: 'event', nextRates: [], sinceLegendary: 4, untilGuarantee: 76, welcome: false, untilFeatured: 54, featuredEvery: 120 },
] as BannerView[];

function mount(path: string) {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  localStorage.setItem('galaxy.guide.read', JSON.stringify(['start', 'run']));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(GUIDE_KEY, facts());
  client.setQueryData(HANGAR_KEY, { sectors: cards, daily: { playedSeconds: 4800 } });
  client.setQueryData(GACHA_KEY, { banners, wallet: { coins: 12_840, dust: 2_310, signal: 14, material: 86, components: 31 } });
  client.setQueryData(['boosts'], { anomaly: { id: 'frost-trail', name: 'Escarcha', description: 'Algunos enemigos dejan un rastro de hielo que te frena hasta que se derrite' } });
  client.setQueryData(ME_KEY, { level: 18 });
  document.body.classList.add('ready', 'settled');
  const host = document.createElement('div');
  host.id = 'root';
  document.body.append(host);
  root = createRoot(host);
  const screen = createElement(GuideScreen);
  flushSync(() =>
    root!.render(
      createElement(
        QueryClientProvider,
        { client },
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
];
/** The sections worth a picture of their own: [view, section]. */
const DEEP: [name: string, path: string][] = [
  ['sectores-nivel', '/guia/sectores/nivel-de-cuenta'],
  ['botin-largas', '/guia/botin/incursiones-largas'],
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
      } else expect(nav, `${name}: no rail on the home`).toBeNull();
      if (import.meta.env['VITE_GUIDE_SHOTS']) await page.screenshot({ path: `__shots__/guide-${name}-${w}.png` });
      root?.unmount();
      root = null;
      document.body.innerHTML = '';
    }
  });
}
