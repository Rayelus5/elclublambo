import { DEFAULT_SHOP_PRODUCTS, type Gift, type LabView, labEffects, labNodeStatus, nodeNextGain, nodeTotal, parseConfig, productTab, purchaseGrants, type RunResult, type ShopProductView, type ShopView, type StationView } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { ResultsScreen } from '../../src/hangar/ResultsScreen';
import { WalletBar } from '../../src/hub/WalletBar';
import { LabScreen } from '../../src/lab/LabScreen';
import { LetterView } from '../../src/mail/LetterView';
import { ShopScreen } from '../../src/shop/ShopScreen';
import { StationScreen } from '../../src/station/StationScreen';
import '../../src/styles/app.css';

// One colour and one icon for every resource, the same on every screen (the owner, 2026-12-04; DESIGN_SYSTEM §2.1
// «Recursos»), as the browser paints them: the wallet bar, the results, the shop, a gift in a letter, the station's
// panel and the Laboratorio's. Screenshots for review with VITE_RES_SHOTS=1 (apps/web/test/browser/__shots__/).

const RGB = {
  coins: 'rgb(255, 201, 74)',
  dust: 'rgb(155, 134, 255)',
  signal: 'rgb(255, 107, 122)',
  /** An event's signals: purple, never the signals' Nova (the owner, 2026-12-04). */
  eventSignal: 'rgb(155, 134, 255)',
  material: 'rgb(255, 154, 60)',
  components: 'rgb(69, 227, 166)',
  shards: 'rgb(71, 103, 242)',
} as const;
/** The nut's outline, the components' own icon. */
const NUT = 'M7.6 4.4h8.8L20.8 12l-4.4 7.6H7.6L3.2 12z';
const shots = !!import.meta.env['VITE_RES_SHOTS'];
const WIDTHS = [
  [1280, 720],
  [1920, 1080],
] as const;

const wallet = { coins: 18_400, dust: 2_350, signal: 6, material: 145, components: 22, 'signal:cometas': 3 };

const station: StationView = {
  rooms: [
    { id: 'scanner', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'planetarium', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'lab', state: 'broken', level: 0, maxLevel: 1, next: { cost: { components: 60, coins: 800 } } },
    { id: 'hangar', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'collider', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'comms', state: 'future', level: 0, maxLevel: 0, next: null },
    { id: 'refinery', state: 'working', level: 2, maxLevel: 5, next: { cost: { components: 90, coins: 1200 } } },
    { id: 'antenna', state: 'broken', level: 0, maxLevel: 5, next: { cost: { components: 30, coins: 0 } } },
    { id: 'archive', state: 'future', level: 0, maxLevel: 0, next: null },
    { id: 'trophies', state: 'future', level: 0, maxLevel: 0, next: null },
  ],
  refinery: { level: 2, rate: 30, capacity: 150, queue: 62, ready: 18, nextAt: '2026-12-04T11:03:00.000Z' },
  antenna: { level: 0, rate: 0, capHours: 8, accrued: 0, fullAt: null },
  wallet,
};

const gacha = { banners: [{ id: 'cometas', kind: 'event', currency: 'signal:cometas' }], costs: { coins: 100, coinsFive: 475, coinsTen: 900, signals: 1 }, freePullAvailable: false, wallet, shop: { open: true } };

const cfg = parseConfig('shop', {});
const now = new Date();
function productView(id: string): ShopProductView {
  const p = cfg.products.find((x) => x.id === id)!;
  const { base, extra, total } = purchaseGrants(p, now, p.firstBonus, cfg);
  return {
    id: p.id,
    kind: p.kind,
    tab: productTab(p),
    name: p.name,
    art: p.art,
    base,
    bonus: { ...p.bonus },
    extra,
    total,
    priceCents: p.priceCents,
    beforeCents: null,
    offer: null,
    badge: p.badge,
    featured: p.featured,
    first: false,
    maxPerAccount: p.kind === 'welcome' ? 1 : p.maxPerAccount,
    bought: 0,
    block: null,
  };
}
const shop: ShopView = {
  open: true,
  closed: null,
  publishableKey: 'pk_live_shots',
  products: DEFAULT_SHOP_PRODUCTS.map((p) => productView(p.id)),
  limits: { dailyCents: 10_000, spentTodayCents: 0, pendingMax: 3 },
  firstPurchase: { enabled: false, percent: 0 },
  legal: { seller: '', contact: '', termsVersion: 'v1' },
  wallet,
};

const result: RunResult = {
  id: 'r1',
  outcome: 'extracted',
  ticks: 13 * 3600 + 12 * 60,
  depth: 2,
  kills: 1412,
  level: 22,
  payout: { coins: 132, dust: 41, signals: 1, material: 28, components: 6 },
  breakdown: { layers: [{ layer: 1, coins: 52, dust: 17, multiplier: 1 }, { layer: 2, coins: 80, dust: 24, multiplier: 1.5 }], share: 1, daily: [] },
  wallet: { coins: 232, dust: 53, signal: 11 },
  progress: { xp: 250, level: 7, levelUp: false, points: 145, shards: 72 },
};

const catalog = {
  events: [{ id: 'cometas', name: 'Lluvia de cometas', endsAt: '2026-12-20T00:00:00.000Z' }],
  season: { id: 's2', open: true, currencyName: 'Esquirlas', endsAt: '2026-12-31T23:59:00.000Z' },
  cosmetics: parseConfig('cosmetics', {}),
  probes: DEFAULT_CONTENT.probes.map((p) => ({ id: p.id, name: p.name, sprite: p.sprite })),
};
const gifts: Gift[] = (['coins', 'dust', 'signal', 'signal:cometas', 'material', 'components', 'season:s2'] as const).map((currency, i) => ({ kind: 'currency', currency, amount: [2500, 800, 3, 2, 300, 40, 60][i]! }));

const lab = parseConfig('lab', {});
const labLevels: Record<string, number> = { hull: 3, targeting: 1, resonance: 2, recycling: 1, throughput: 5, silos: 2, magnet: 1 };
const labView: LabView = {
  open: true,
  nodes: lab.nodes.map((n) => {
    const status = labNodeStatus(n, labLevels, lab.nodes);
    return { id: n.id, branch: n.branch, name: n.name, effect: n.effect, per: n.per, requires: n.requires, ...status, now: nodeTotal(n, status.level), nextGain: nodeNextGain(n, status.level), at: n.at };
  }),
  season: null,
  effects: labEffects(labLevels, lab),
  wallet: { coins: 1200, dust: 180, signal: 4, components: 6 },
};

let root: Root | null = null;
afterEach(() => {
  root?.unmount();
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

function mount(el: ReturnType<typeof createElement>, host: HTMLElement = document.createElement('div')): HTMLElement {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const known: Record<string, unknown> = { '/station': station, '/gacha': gacha, '/shop': shop, '/lab': labView, '/ping': null };
      const key = Object.keys(known).find((k) => url.endsWith(k));
      if (!key) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'content-type': 'application/json' } });
      return new Response(JSON.stringify(known[key]), { status: 200, headers: { 'content-type': 'application/json' } });
    }),
  );
  document.body.style.margin = '0';
  document.body.appendChild(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(host);
  root.render(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, null, el)));
  return host;
}

const colour = (el: Element | null) => (el ? getComputedStyle(el).color : null);
const isNut = (svg: Element | null) => !!svg?.querySelector(`path[d="${NUT}"]`);

async function found<T extends Element>(selector: string): Promise<T> {
  return vi.waitFor(
    () => {
      const el = document.querySelector<T>(selector);
      if (!el) throw new Error(`sin ${selector}`);
      return el;
    },
    { timeout: 10_000 },
  );
}

for (const [w, h] of WIDTHS) {
  test(`la barra de recursos a ${w}: cada recurso en su color, los componentes con su tuerca`, async () => {
    await page.viewport(w, h);
    const host = document.createElement('div');
    host.style.cssText = 'padding:24px;display:flex;justify-content:flex-end;background:#0b0d2a';
    mount(
      createElement(
        'div',
        { className: 'lip panel hud missions-wallet', 'data-wallet': '' },
        createElement(WalletBar, { wallet, components: true, material: { onOpen: () => {} }, season: { name: 'Esquirlas', balance: 340 } }),
      ),
      host,
    );
    await found('.res.event-signal');
    const ico = (k: string) => document.querySelector(`.res.${k} .ico`);
    expect(colour(ico('coins'))).toBe(RGB.coins);
    expect(colour(ico('dust'))).toBe(RGB.dust);
    expect(colour(ico('signal'))).toBe(RGB.signal);
    expect(colour(ico('event-signal'))).toBe(RGB.eventSignal);
    expect(colour(ico('material'))).toBe(RGB.material);
    expect(colour(ico('components'))).toBe(RGB.components);
    expect(colour(ico('shards'))).toBe(RGB.shards);
    expect(isNut(ico('components'))).toBe(true);
    // The event's ticket keeps its Solar star.
    expect(getComputedStyle(document.querySelector('.res.event-signal')!, '::after').backgroundColor).toBe(RGB.coins);
    if (shots) await page.screenshot({ path: `__shots__/res-wallet-${w}.png`, element: host });
  }, 60_000);

  test(`los resultados a ${w}: lo que llegó al monedero, cada uno en su color`, async () => {
    await page.viewport(w, h);
    mount(createElement('div', { className: 'screen-root hangar-root' }, createElement('div', { className: 'hangar' }, createElement(ResultsScreen, { result, onAgain: () => {} }))));
    await found('.result-paid.components');
    await new Promise((r) => setTimeout(r, 1200));
    const ico = (k: string) => document.querySelector(`.result-paid.${k} .ico`);
    expect(colour(ico('coins'))).toBe(RGB.coins);
    expect(colour(ico('dust'))).toBe(RGB.dust);
    expect(colour(ico('signal'))).toBe(RGB.signal);
    expect(colour(ico('material'))).toBe(RGB.material);
    expect(colour(ico('components'))).toBe(RGB.components);
    expect(isNut(ico('components'))).toBe(true);
    expect(colour(document.querySelector('.results-shards .ico'))).toBe(RGB.shards);
    if (shots) await page.screenshot({ path: `__shots__/res-results-${w}.png` });
  }, 60_000);

  test(`la tienda a ${w}: pestañas y packs con el icono y el color de su recurso`, async () => {
    await page.viewport(w, h);
    mount(createElement(ShopScreen));
    const tab = await found<HTMLElement>('.shop-tab.tone-components');
    expect(colour(tab.querySelector('.ico'))).toBe(RGB.components);
    expect(isNut(tab.querySelector('.ico'))).toBe(true);
    expect(colour(document.querySelector('.shop-tab.tone-dust .ico'))).toBe(RGB.dust);
    expect(colour(document.querySelector('.shop-tab.tone-coins .ico'))).toBe(RGB.coins);
    await userEvent.click(tab);
    const pack = await found<HTMLElement>('.pack-amount.cur-components');
    expect(colour(pack.querySelector('.ico'))).toBe(RGB.components);
    expect(isNut(pack.querySelector('.ico'))).toBe(true);
    await new Promise((r) => setTimeout(r, 900));
    if (shots) await page.screenshot({ path: `__shots__/res-shop-components-${w}.png` });
    await userEvent.click(document.querySelector<HTMLElement>('.shop-tab.tone-dust')!);
    const dust = await found<HTMLElement>('.pack-amount.cur-dust');
    expect(colour(dust.querySelector('.ico'))).toBe(RGB.dust);
    await new Promise((r) => setTimeout(r, 900));
    if (shots) await page.screenshot({ path: `__shots__/res-shop-dust-${w}.png` });
  }, 60_000);

  test(`un regalo a ${w}: cada moneda dibujada en su color, las de evento con su estrella`, async () => {
    await page.viewport(w, h);
    const host = document.createElement('div');
    host.style.cssText = 'padding:32px;inline-size:560px;background:#0b0d2a';
    mount(
      createElement(LetterView, {
        type: 'gift',
        title: 'Un regalo de la tripulación',
        body: 'Para que repares la antena y sigas escaneando',
        at: '2026-12-04T10:00:00.000Z',
        expiresAt: '2026-12-18T10:00:00.000Z',
        contents: { v: 2, items: gifts, packs: [] },
        catalog,
      }),
      host,
    );
    await found('.gift-ico.res-shards');
    const ico = (tone: string) => document.querySelector(`.gift-ico.res-${tone}`);
    expect(colour(ico('coins'))).toBe(RGB.coins);
    expect(colour(ico('dust'))).toBe(RGB.dust);
    expect(colour(ico('signal'))).toBe(RGB.signal);
    expect(colour(ico('event-signal'))).toBe(RGB.eventSignal);
    expect(colour(ico('material'))).toBe(RGB.material);
    expect(colour(ico('components'))).toBe(RGB.components);
    expect(colour(ico('shards'))).toBe(RGB.shards);
    expect(isNut(ico('components')!.querySelector('svg'))).toBe(true);
    expect(getComputedStyle(ico('event-signal')!, '::after').backgroundColor).toBe(RGB.coins);
    if (shots) await page.screenshot({ path: `__shots__/res-gift-${w}.png`, element: host });
  }, 60_000);

  test(`el panel de la refinería a ${w}: el coste en componentes Terminal, no Solar`, async () => {
    await page.viewport(w, h);
    mount(createElement(StationScreen));
    await found('.station-decks');
    await userEvent.click(page.getByRole('button', { name: /Refinería/ }));
    const panel = await found<HTMLElement>('.station-panel');
    expect(colour(panel.querySelector('.panel-cost .res-components .ico'))).toBe(RGB.components);
    expect(isNut(panel.querySelector('.panel-cost .res-components .ico'))).toBe(true);
    expect(colour(panel.querySelector('.panel-cost .res-coins .ico'))).toBe(RGB.coins);
    expect(colour(panel.querySelector('.panel-stat.res-material .ico'))).toBe(RGB.material);
    expect(colour(panel.querySelector('.panel-stat.res-components .ico'))).toBe(RGB.components);
    // «Mejorar» keeps the wrench: it is the action, not the resource.
    expect(isNut(panel.querySelector('.station-upgrade .ico'))).toBe(false);
    await new Promise((r) => setTimeout(r, 600));
    if (shots) await page.screenshot({ path: `__shots__/res-station-${w}.png` });
  }, 60_000);

  test(`el panel del Laboratorio a ${w}: el polvo morado y los componentes con su tuerca`, async () => {
    await page.viewport(w, h);
    mount(createElement(LabScreen));
    await found('.lab-n');
    const node = labView.nodes.find((n) => n.unlocked && n.next && n.next.components > 0)!;
    await userEvent.click(page.getByRole('button', { name: new RegExp(`^${node.name},`) }));
    const cost = await found<HTMLElement>('.lab-side-cost');
    expect(colour(cost.querySelector('.res-dust .ico'))).toBe(RGB.dust);
    expect(colour(cost.querySelector('.res-components .ico'))).toBe(RGB.components);
    expect(isNut(cost.querySelector('.res-components .ico'))).toBe(true);
    expect(document.querySelector('.lab-side-up')?.textContent).toBe('Te faltan recursos');
    expect(colour(document.querySelector('.lab .res.dust .ico'))).toBe(RGB.dust);
    expect(isNut(document.querySelector('.lab .res.components .ico'))).toBe(true);
    await new Promise((r) => setTimeout(r, 600));
    if (shots) await page.screenshot({ path: `__shots__/res-lab-${w}.png` });
  }, 60_000);
}
