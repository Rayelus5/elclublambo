import type { CatalogView, CodexProgress } from '@galaxy/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { CATALOG_ALBUM_KEY } from '../../src/api/catalog';
import { CodexScreen } from '../../src/codex/CodexScreen';
import { codexEntries } from '../../src/codex/entries';
import { resetPrefs } from '../../src/settings/prefs';
import '../../src/styles/app.css';

// Galaxias y reliquias and Sucesos in a real browser (1.1, C3; DESIGN_SYSTEM §8 septvicies): both sections, a
// phenomenon, a set, a rarity, a family, an event with loot, an event with its scene, an anomaly and a locked phenomenon
// fit every screen with no sideways scroll, with the real cards drawn. VITE_CODEX_SHOTS=1 saves screenshots.

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  document.body.classList.remove('ready', 'settled');
  vi.unstubAllGlobals();
  localStorage.clear();
  resetPrefs();
});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const progress: CodexProgress = {
  level: 9,
  bossKills: 14,
  maxDepth: 8,
  runs: 40,
  extractions: 12,
  sectors: { 'outer-nebula': { maxSeconds: 1500, bossKills: 8, maxBossKills: 3 }, 'frost-rings': { maxSeconds: 700, bossKills: 3, maxBossKills: 2 } },
  seasons: [{ id: 'season-2', name: 'Temporada 2', startsAt: '2026-11-23T00:00:00.000Z', current: true, played: true }],
};
const album: CatalogView = {
  entries: [
    ...['supernova', 'comet', 'relativistic_jets', 'globular_cluster'].map((value) => ({ kind: 'phenomenon' as const, value, found: true })),
    ...['normal', 'holo', 'prismatic'].map((value) => ({ kind: 'finish' as const, value, found: true })),
  ],
  found: 6,
  total: 40,
  percent: 15,
  rewards: [],
};

function mount(path: string) {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['codex'], progress);
  client.setQueryData(CATALOG_ALBUM_KEY, album);
  document.body.classList.add('ready', 'settled');
  const host = document.createElement('div');
  host.id = 'root';
  document.body.append(host);
  root = createRoot(host);
  const screen = createElement(CodexScreen);
  flushSync(() =>
    root!.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(MemoryRouter, { initialEntries: [path] }, createElement(Routes, null, createElement(Route, { path: '/codice', element: screen }), createElement(Route, { path: '/codice/:seccion', element: screen }), createElement(Route, { path: '/codice/:seccion/:id', element: screen }))),
      ),
    ),
  );
}

/** The cards on screen still waiting for their image (a card scrolled out of its list draws only when it comes in). */
function waiting(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('.gcard-wait')].filter((el) => {
    const r = el.getBoundingClientRect();
    const box = el.closest<HTMLElement>('.cx-scroll, .cx-list ul')?.getBoundingClientRect();
    const inside = (b: { top: number; bottom: number }) => r.bottom > b.top && r.top < b.bottom;
    return inside({ top: 0, bottom: innerHeight }) && (!box || inside(box));
  });
}

/** Waits until every card on screen has its image (or `ms` passes). */
async function cardsDrawn(ms: number) {
  const end = performance.now() + ms;
  await wait(600);
  while (performance.now() < end && waiting().length) await wait(150);
}

const all = codexEntries();
const at = (id: string) => {
  const e = all.find((x) => x.id === id)!;
  return `/codice/${e.section === 'galaxies' ? 'galaxias' : 'sucesos'}/${e.slug}`;
};
const VIEWS: [name: string, path: string][] = [
  ['galaxias', '/codice/galaxias'],
  ['fenomeno', at('galaxy-phenomenon-supernova')],
  ['conjunto', at('galaxy-set-lineage')],
  ['combo', at('galaxy-set-stellar-heart')],
  ['rareza', at('galaxy-tier-mythic')],
  ['familia', at('galaxy-family-blades')],
  ['cerrado', at('galaxy-phenomenon-pulsar')],
  ['sucesos', '/codice/sucesos'],
  ['nave', at('event-wreck')],
  ['tormenta', at('event-storm')],
  ['anomalia', at(`event-anomaly-contagion`)],
];

for (const [w, h] of [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
  [2560, 1440],
] as const) {
  test(`Galaxias y Sucesos caben a ${w}×${h} en cada vista`, async () => {
    await page.viewport(w, h);
    for (const [name, path] of VIEWS) {
      const start = performance.now();
      mount(path);
      // A section draws thirty-odd cards with software WebGL: the shot waits for them, the test does not depend on it.
      await cardsDrawn(path.split('/').length > 3 ? 8000 : 15000);
      // The hero's own cards, which the test does check, go first but draw one after another at 192 columns: on a
      // whole shard the three of a set took up to 7.5 s from the mount (measured; behind the list, once over 20 s).
      while (document.querySelector('.cx-hero .gcard-wait') && performance.now() - start < 20_000) await wait(150);
      expect(document.querySelector('.cx-body'), name).not.toBeNull();
      expect(document.documentElement.scrollWidth, name).toBeLessThanOrEqual(w);
      for (const el of document.querySelectorAll<HTMLElement>('.cx-scroll, .cx-list ul, .cx-gal-tiers, .cx-suc-loot')) expect(el.scrollWidth, `${name} scroll`).toBeLessThanOrEqual(el.clientWidth + 1);
      const main = document.querySelector<HTMLElement>('.cx-main')!.getBoundingClientRect();
      expect(main.right, name).toBeLessThanOrEqual(w + 1);
      // A hero's cards stay inside the hero.
      const hero = document.querySelector<HTMLElement>('.cx-hero')?.getBoundingClientRect();
      for (const c of document.querySelectorAll<HTMLElement>('.cx-gal-hslot')) {
        const r = c.getBoundingClientRect();
        expect(r.right, `${name}: card inside the hero`).toBeLessThanOrEqual(hero!.right + 1);
        expect(r.left).toBeGreaterThanOrEqual(hero!.left);
      }
      // A record's own cards are drawn (the engine's image of its sample seeds).
      expect(document.querySelector('.cx-hero .gcard-wait'), `${name}: hero cards drawn`).toBeNull();
      if (import.meta.env['VITE_CODEX_SHOTS']) {
        await page.screenshot({ path: `__shots__/codex-${name}-${w}.png` });
        // The page's lower blocks (bars by rarity, loot by layer, siblings).
        const scroll = document.querySelector<HTMLElement>('.cx-main .cx-scroll') ?? document.querySelector<HTMLElement>('.cx-scroll');
        if (path.split('/').length > 3 && scroll && scroll.scrollHeight > scroll.clientHeight + 40) {
          scroll.scrollTo({ top: scroll.scrollHeight });
          await cardsDrawn(4000);
          await page.screenshot({ path: `__shots__/codex-${name}-abajo-${w}.png` });
        }
      }
      root?.unmount();
      root = null;
      document.body.innerHTML = '';
    }
  }, 240_000);
}

test('un fenómeno cerrado enseña dorsos de carta y ni su nombre ni sus números', async () => {
  await page.viewport(1600, 900);
  mount(at('galaxy-phenomenon-pulsar'));
  await wait(500);
  const article = document.querySelector<HTMLElement>('.cx-entry')!;
  expect(article.querySelector('.cx-stats')).toBeNull();
  expect(article.textContent).not.toContain('Púlsar');
  expect(article.querySelector('.cx-art.cx-locked .cx-gal-back')).not.toBeNull();
  expect(article.querySelector('.gcard')).toBeNull();
});
