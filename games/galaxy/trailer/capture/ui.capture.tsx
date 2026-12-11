import { generateGalaxy, type BannerView, type CollectionPage, type CosmeticsView, type FeaturedTrait, type FindsView, type GachaView, type GalaxySummary, type Gift, type HangarView, type LabView, type ProbeCard, type PulledGalaxy, type PullResponse, type SeasonConfig, type SeasonReward, type SeasonView, type SectorCard, type StationView, labEffects, labNodeStatus, parseConfig, sectorPay, seasonTier, SHOWCASE_SEEDS, showcaseExample } from '@galaxy/shared';
import { DEFAULT_CONTENT } from '@galaxy/sim';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { test } from 'vitest';
import { commands } from 'vitest/browser';
import { CollectionScreen } from '../../apps/web/src/collection/CollectionScreen';
import { HangarScreen } from '../../apps/web/src/hangar/HangarScreen';
import { Inspector } from '../../apps/web/src/inspector/Inspector';
import { LabScreen } from '../../apps/web/src/lab/LabScreen';
import { ScannerScreen } from '../../apps/web/src/scanner/ScannerScreen';
import { SeasonScreen } from '../../apps/web/src/season/SeasonScreen';
import { StationScreen } from '../../apps/web/src/station/StationScreen';
import { WorkshopScreen } from '../../apps/web/src/workshop/WorkshopScreen';
import { levelOne } from '../../apps/web/test/probe-cards';
import '../../apps/web/src/styles/app.css';
// Season 3 «El Gran Frío» as it will be published (its launch folder): the route and shop, the skins, the scanners.
import s3Cosmetics from '../../ops/launch/2027-01-01-temporada-3/cosmetics.json';
import s3Gacha from '../../ops/launch/2027-01-01-temporada-3/gacha.json';
import s3Season from '../../ops/launch/2027-01-01-temporada-3/temporada.json';
import { installVirtualTime, record, type VirtualTime } from './vt';

// The game's screens for the trailer, with their data fixed in the page (no server, no database) and the galaxies
// made by the game's own generator, recorded at 60 fps on the virtual clock. SCENE picks one (env VITE_SCENE).

const SCENE = import.meta.env['VITE_SCENE'] ?? 'station';
const FRAMES = Number(import.meta.env['VITE_FRAMES'] ?? 0);
const SKIP = Number(import.meta.env['VITE_SKIP'] ?? 0);
const TIERS = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
function api(routes: Record<string, (init?: RequestInit) => unknown>): void {
  window.fetch = (async (url: string, init?: RequestInit) => {
    const u = new URL(url, location.origin);
    const path = u.pathname.replace(/^\/galaxy\/api/, '');
    const method = init?.method ?? 'GET';
    const h = routes[`${method} ${path}${u.search}`] ?? routes[`${method} ${path}`];
    if (!h) {
      // In the run's output: the screen asked for something the scene does not give.
      notes.push(`sin datos para ${method} ${path}${u.search}`);
      return json({ error: 'not_found' }, 404);
    }
    const out = h(init);
    return out instanceof Response ? out : json(out);
  }) as typeof fetch;
}

function mount(route: string, el: ReactElement): void {
  document.body.style.margin = '0';
  const host = document.createElement('div');
  document.body.appendChild(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  createRoot(host).render(createElement(QueryClientProvider, { client }, createElement(MemoryRouter, { initialEntries: [route] }, el)));
}

/** A real galaxy of this tier from the game's generator (deterministic by `n`). */
function galaxy(n: number, tier: number, finish = 'normal', featured?: { trait: FeaturedTrait; value: string }): GalaxySummary & PulledGalaxy {
  const gen = generateGalaxy(BigInt(100_003 + n * 7919), tier, featured);
  return {
    id: `g${n}`,
    seed: gen.seed.toString(),
    tier: TIERS[tier]!,
    finish: finish as GalaxySummary['finish'],
    traits: gen.traits as unknown as GalaxySummary['traits'],
    name: gen.name,
    designation: gen.designation,
    featured: !!featured,
    level: 1 + (n % 4),
    createdAt: '2026-11-10T20:00:00Z',
    equipped: false,
  } as GalaxySummary & PulledGalaxy;
}

/** Waits (real time) until `check`, at most `ms`. */
async function until(vt: VirtualTime, check: () => boolean, ms = 8000): Promise<void> {
  const t0 = Date.now.call(Date);
  for (let waited = 0; !check() && waited < ms; waited += 50) await vt.sleep(50);
  void t0;
}
/** Lets the screen load: data, fonts, first frames. */
async function warm(vt: VirtualTime, frames = 40): Promise<void> {
  for (let i = 0; i < frames; i++) {
    await vt.advance(1000 / 60);
    await vt.sleep(10);
  }
  await vt.settle();
}
/** Before each frame: any galaxy image still being made is waited for (it is made off the clock). */
const imagesReady = (vt: VirtualTime) => until(vt, () => [...document.querySelectorAll('.crt-image, .gcard-art img, .card-art img')].every((el) => !(el as HTMLElement).dataset || (el as HTMLElement).dataset['ready'] !== 'false'), 4000);
const click = (sel: string, text?: RegExp) => {
  const el = [...document.querySelectorAll<HTMLElement>(sel)].find((e) => !text || text.test(e.textContent ?? '') || text.test(e.getAttribute('aria-label') ?? ''));
  el?.click();
  return !!el;
};

// ---------- Fixtures ----------
const stationView: StationView = {
  rooms: [
    { id: 'scanner', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'planetarium', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'lab', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'hangar', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'collider', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'comms', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'refinery', state: 'working', level: 3, maxLevel: 5, next: { cost: { components: 140, coins: 2400 } } },
    { id: 'antenna', state: 'working', level: 2, maxLevel: 5, next: { cost: { components: 60, coins: 900 } } },
    { id: 'archive', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'trophies', state: 'working', level: 1, maxLevel: 1, next: null },
  ],
  refinery: { level: 3, rate: 45, capacity: 220, queue: 96, ready: 38, nextAt: '2026-11-12T19:03:00.000Z' },
  antenna: { level: 2, rate: 6, capHours: 8, accrued: 14, fullAt: '2026-11-12T23:00:00.000Z' },
  wallet: { coins: 18_420, dust: 1_260, signal: 24, material: 645, components: 182 },
};

const labCfg = parseConfig('lab', {});
const labLevels: Record<string, number> = { hull: 3, targeting: 1, resonance: 2, recycling: 1, throughput: 5, silos: 2, magnet: 1 };
const labView: LabView = {
  open: true,
  nodes: labCfg.nodes.map((n) => ({ id: n.id, branch: n.branch, name: n.name, effect: n.effect, per: n.per, requires: n.requires, ...labNodeStatus(n, labLevels, labCfg) })),
  effects: labEffects(labLevels, labCfg),
  wallet: { coins: 18_420, dust: 1_260, signal: 24, components: 182 },
};

const probeCard = (id: string, over: Partial<ProbeCard> = {}): ProbeCard => {
  const p = DEFAULT_CONTENT.probes.find((x) => x.id === id)!;
  const w = DEFAULT_CONTENT.weapons.find((x) => x.id === p.weapon)!;
  return { id, name: p.name, description: p.description, sprite: p.sprite, hp: p.hp, speed: p.speed, weapon: { id: w.id, name: w.name, icon: w.icon }, quirk: p.quirk ?? null, unlocked: true, condition: null, progress: 1, ...levelOne(p), ...over };
};
const sectorCard = (id: string, over: Partial<SectorCard> = {}): SectorCard => {
  const sec = DEFAULT_CONTENT.sectors.find((x) => x.id === id)!;
  const boss = DEFAULT_CONTENT.bosses.find((b) => b.id === sec.boss)!;
  const fauna = [...new Set(sec.spawns.map((sp) => sp.enemy))].map((e) => DEFAULT_CONTENT.enemies.find((x) => x.id === e)!);
  return { id, name: sec.name, description: sec.description, boss: { name: boss.name, title: boss.title, sprite: boss.sprite }, fauna: fauna.map((e) => ({ id: e.id, name: e.name, sprite: e.sprite })), layerSeconds: sec.layerSeconds, biome: sec.biome, unlocked: true, condition: null, progress: 1, season: sec.season, pay: sectorPay(parseConfig('sectors', {}), id), ...over };
};
const hangarView: HangarView = {
  sectors: ['outer-nebula', 'frost-rings', 'hollow-reef', 'broken-forge', 'signal-rift'].map((id) => sectorCard(id)),
  sector: 'outer-nebula',
  probes: ['lumen', 'bastion', 'spark', 'sentinel', 'anchor', 'prism', 'comet', 'echo'].map((id) => probeCard(id)),
  probe: 'lumen',
  test: { taken: true, probe: 'lumen' },
  slots: 4,
  maxSlots: 6,
  loadout: [galaxy(1, 4, 'holo'), galaxy(2, 3, 'prismatic'), galaxy(3, 2), null],
  daily: { playedSeconds: 1200, fullSecondsLeft: 3 * 3600 - 1200, multiplier: 1, fullHours: 3, resetsAt: '2026-11-12T23:00:00.000Z' },
  runsEnabled: true,
  nextSlot: { slot: 5, condition: { stat: 'runs', value: 40 }, progress: 0.7, dust: 400, ready: false },
} as HangarView;

const rates = [0.5, 0.28, 0.13, 0.06, 0.03];
const gachaView = (over: Partial<GachaView> = {}): GachaView => ({
  banners: [
    { id: 'deep-scan', kind: 'standard', name: 'Escáner profundo', currency: 'signal', nextRates: rates, sinceLegendary: 12, untilGuarantee: 8, welcome: false },
    { id: 'primer-contacto', kind: 'event', name: 'Escáner de Primer contacto', currency: 'signal:primer-contacto', featured: { trait: 'phenomenon', value: 'supernova' }, endsAt: '2026-11-23T23:00:00.000Z', nextRates: rates, sinceLegendary: 0, untilGuarantee: 20, welcome: false, untilFeatured: 31, featuredEvery: 45 },
  ],
  costs: { coins: 100, coinsFive: 475, coinsTen: 900, signals: 1 },
  freePullAvailable: false,
  wallet: { coins: 18_420, dust: 1_260, signal: 24, 'signal:primer-contacto': 12 },
  leftovers: [],
  ...over,
});

const collectionPage = (): CollectionPage => {
  const items = Array.from({ length: 36 }, (_, i) => {
    const tier = [0, 1, 0, 2, 1, 0, 3, 1, 2, 0, 4, 1][i % 12]!;
    const finish = i % 11 === 3 ? 'holo' : i % 13 === 5 ? 'prismatic' : i % 17 === 8 ? 'braille' : 'normal';
    return galaxy(200 + i, tier, finish);
  });
  // «Más raras» first, as the server sends them.
  items.sort((a, b) => TIERS.indexOf(b.tier as (typeof TIERS)[number]) - TIERS.indexOf(a.tier as (typeof TIERS)[number]));
  return { items, counts: { mythic: 0, common: 12, uncommon: 9, rare: 6, epic: 6, legendary: 3 }, fusion: { count: 5, dust: [20, 50, 120, 300] } } as CollectionPage;
};

// ---------- Season 3 «El Gran Frío» ----------
// A player a month in (the wall clock is VITE_EPOCH): past «Corazón de hielo» (22 000 points, Oro), every step up to
// 7 200 collected and the ten after it waiting, with 2 450 Esquirlas to spend in the shop.
type S3Item = { id: string; name: string; price: number; limit: number; reward: SeasonReward; gifts: Gift[] };
const S3 = s3Season as unknown as {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  rules: SeasonConfig;
  route: { currency: { name: string }; steps: { at: number; reward: SeasonReward; gifts: Gift[] }[]; shop: S3Item[] };
};
const S3_SCORE = 23_450;
const S3_COLLECTED = 7_200;
const S3_BALANCE = 2_450;
const s3View = (bought: readonly string[] = []): SeasonView => ({
  season: { id: S3.id, name: S3.name, startsAt: S3.startsAt, endsAt: S3.endsAt, tiers: S3.rules.tiers },
  score: S3_SCORE,
  tier: seasonTier(S3_SCORE, S3.rules),
  currency: { name: S3.route.currency.name, balance: S3_BALANCE - S3.route.shop.filter((i) => bought.includes(i.id)).reduce((sum, i) => sum + i.price, 0) },
  steps: S3.route.steps.map((s) => ({ at: s.at, reward: s.reward, gifts: s.gifts, reached: s.at <= S3_SCORE, claimed: s.at <= S3_COLLECTED })),
  shop: S3.route.shop.map((i) => ({ ...i, bought: bought.includes(i.id) ? 1 : 0 })),
  closing: null,
});
/** The live pieces' catalog with Season 3's skins (cosmetics.json). */
const s3CosmeticsView: CosmeticsView = {
  equipped: { avatar: null, frame: null, title: null, banner: null, backdrop: [] },
  owned: { avatars: [], frames: [], titles: [], skins: [] },
  catalog: parseConfig('cosmetics', { skins: s3Cosmetics.skins }),
};
const s3Me = { id: 'a1', username: 'piloto_rayo', roles: [], mfa: false, level: 31 };

/** The scanners open on that day: the deep one and the event's (gacha.json). */
const s3Banner = (id: string): BannerView => {
  const b = s3Gacha.banners.find((x) => x.id === id)!;
  const event = b.kind === 'event';
  return {
    id: b.id,
    kind: b.kind as BannerView['kind'],
    name: b.name,
    currency: b.currency,
    ...(b.featured ? { featured: b.featured } : {}),
    ...(b.endsAt ? { endsAt: b.endsAt } : {}),
    nextRates: rates,
    sinceLegendary: event ? 9 : 12,
    untilGuarantee: event ? 41 : 8,
    welcome: false,
    ...(event ? { untilFeatured: 27, featuredEvery: 45 } : {}),
  };
};
const s3GachaView = (event: string, signals = 12): GachaView =>
  gachaView({ banners: [s3Banner('deep-scan'), s3Banner(event)], wallet: { coins: 21_380, dust: 2_140, signal: 18, material: 645, components: 236, [`signal:${event}`]: signals } });
const EPOCH = Date.parse(import.meta.env['VITE_EPOCH'] ?? '2027-01-03T19:00:00.000Z');
/** The scanner's finds: a few legendaries found lately, the showcase's examples and the event's featured galaxy. */
const s3Finds = (event: string, featured: PulledGalaxy): FindsView => ({
  recent: ['nova_azul', 'piloto_rayo', 'orbita_k', 'cometa_77', 'polar_9'].map((by, i) => ({
    id: `f${i}`,
    by,
    at: new Date(EPOCH - (4 + i * 11) * 60_000).toISOString(),
    banner: i % 2 ? 'deep-scan' : event,
    galaxy: galaxy(60 + i, 4, i === 1 ? 'holo' : 'normal'),
  })),
  mine: [],
  showcase: SHOWCASE_SEEDS.filter((s) => s.tier === 4).map(showcaseExample),
  featured: { [event]: featured },
});

/** The Workshop's roster, each probe wearing its Escarcha skin (bought in the season shop). */
const s3Hangar = (): HangarView => ({
  ...hangarView,
  probe: 'spark',
  test: { taken: true, probe: 'lumen' },
  probes: ['lumen', 'bastion', 'spark', 'sentinel', 'anchor', 'prism', 'comet', 'echo'].map((id, i) => {
    const p = DEFAULT_CONTENT.probes.find((x) => x.id === id)!;
    const skin = `skin-${id}-escarcha`;
    return probeCard(id, { ...levelOne(p, [4, 3, 5, 3, 2, 3, 2, 3][i]!), skin, skins: [skin], runs: 40 + i * 7 });
  }),
});

/** A camera path through keys (frame, value, slope per frame): eased between them (cubic Hermite), held outside. */
function glide(keys: readonly (readonly [number, number, number?])[]): (f: number) => number {
  return (f) => {
    if (f <= keys[0]![0]) return keys[0]![1];
    for (let i = 1; i < keys.length; i++) {
      const [f0, x0, m0 = 0] = keys[i - 1]!;
      const [f1, x1, m1 = 0] = keys[i]!;
      if (f > f1) continue;
      const h = f1 - f0;
      const t = (f - f0) / h;
      const t2 = t * t;
      const t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * x0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * x1 + (t3 - t2) * h * m1;
    }
    return keys.at(-1)![1];
  };
}
/** Hides what is not the screen (the shell's radio, Comms and pins never mount here, but just in case). */
function onlyTheScreen(): void {
  const style = document.createElement('style');
  style.textContent = '.hud-radio, .rn-wrap, .pin-layer, .tour, .update-notice, .cookie-banner { display: none !important; }';
  document.head.appendChild(style);
}
/** Notes for the marks (where things are, when they show), written to frames/<scene>.log.txt at the end. */
const notes: string[] = [];
const note = (line: string) => void notes.push(line);
async function saveNotes(scene: string): Promise<void> {
  const bytes = new TextEncoder().encode(notes.join('\n') + '\n');
  await commands.save(`frames/${scene}.log.txt`, btoa(String.fromCharCode(...bytes)));
}
/** Where an element is on the 1920×1080 picture (the layout is 1280×720 at CAPTURE_SCALE 1.5), in the notes. */
function where(label: string, el: Element | null | undefined, f?: number): void {
  if (!el) return note(`${f ?? ''} ${label}: no está`);
  const r = el.getBoundingClientRect();
  const s = window.devicePixelRatio;
  note(`${f ?? ''} ${label}: x=${Math.round(r.left * s)} y=${Math.round(r.top * s)} w=${Math.round(r.width * s)} h=${Math.round(r.height * s)}`);
}

test(`pantalla ${SCENE}`, async () => {
  const vt = installVirtualTime();
  if (SCENE === 'station') {
    api({ 'GET /station': () => stationView, 'GET /gacha': () => gachaView() });
    mount('/estacion', createElement(StationScreen));
    await warm(vt);
    await record(vt, 'station', FRAMES || 360, (f) => {
      if (f === 190) click('button', /Refinería/);
    });
  }
  if (SCENE === 'lab') {
    api({ 'GET /lab': () => labView, 'GET /gacha': () => gachaView() });
    mount('/laboratorio', createElement(LabScreen));
    await warm(vt);
    await record(vt, 'lab', FRAMES || 240);
  }
  if (SCENE === 'lobby') {
    api({
      'GET /hangar': () => hangarView,
      'GET /gacha': () => gachaView(),
      'GET /auth/me': () => ({ id: 'a1', username: 'piloto_rayo', roles: [], mfa: false, level: 24 }),
      'GET /rooms': () => ({ mine: null, open: [], allowed: true, reason: null, minLevel: 1 }),
      'PUT /hangar/probe': (init) => ({ ...hangarView, probe: JSON.parse(String(init?.body ?? '{}')).probe ?? 'lumen' }),
      'PUT /hangar/sector': (init) => ({ ...hangarView, sector: JSON.parse(String(init?.body ?? '{}')).sector ?? 'outer-nebula' }),
    });
    mount('/incursion', createElement(HangarScreen));
    await warm(vt, 60);
    await record(vt, 'lobby', FRAMES || 420, (f) => {
      if (f === 70 || f === 140 || f === 210 || f === 280) click('button', /Sonda siguiente/);
      if (f === 340) click('.lobby-where button', /Forja Rota/);
    });
  }
  if (SCENE === 'scanner') {
    const pulls = [0, 1, 0, 2, 1, 0, 3, 1, 2, 4].map((tier, i) => galaxy(10 + i, tier, i === 9 ? 'holo' : i === 6 ? 'prismatic' : 'normal'));
    const response: PullResponse = { pulls, wallet: { coins: 18_420, dust: 1_260, signal: 14 }, view: gachaView({ wallet: { coins: 18_420, dust: 1_260, signal: 14 } }) };
    api({ 'GET /gacha': () => gachaView(), 'POST /gacha/pull': () => response });
    mount('/escaner', createElement(ScannerScreen));
    await warm(vt, 60);
    await record(vt, SKIP ? 'scanner-end' : 'scanner', FRAMES || 2100, async (f) => {
      if (f === 50) click('.pull-btn', /Escanear 10/);
      await imagesReady(vt);
    }, SKIP);
  }
  if (SCENE === 'scanner-summary') {
    // The ten-pull's summary («10 galaxias nuevas»): scan, then «Saltar» straight to it. VITE_CLASSIC=1 plays the
    // classic reveal (Ajustes › Presentación pro off) instead of the WebGL cinematic.
    if (import.meta.env['VITE_CLASSIC'] === '1') localStorage.setItem('galaxy.prefs', JSON.stringify({ state: { scannerPro: false }, version: 1 }));
    const pulls = [4, 3, 2, 1, 2, 0, 3, 1, 0, 1].map((tier, i) => galaxy(40 + i, tier, i === 0 ? 'holo' : i === 1 ? 'prismatic' : i === 4 ? 'braille' : 'normal'));
    const response: PullResponse = { pulls, wallet: { coins: 18_420, dust: 1_260, signal: 14 }, view: gachaView({ wallet: { coins: 18_420, dust: 1_260, signal: 14 } }) };
    api({ 'GET /gacha': () => gachaView(), 'POST /gacha/pull': () => response });
    mount('/escaner', createElement(ScannerScreen));
    await warm(vt, 60);
    await record(vt, 'scanner-summary', FRAMES || 300, async (f) => {
      if (f === 30) click('.pull-btn', /Escanear 10/);
      if (f >= 90 && f <= 150 && f % 20 === 10 && !document.querySelector('.summary-cards')) click('button', /^Saltar$/);
      await imagesReady(vt);
    });
  }
  if (SCENE === 'event') {
    api({ 'GET /gacha': () => gachaView() });
    mount('/escaner?tipo=evento', createElement(ScannerScreen));
    await warm(vt, 60);
    await record(vt, 'event', FRAMES || 300);
  }
  if (SCENE === 'collection') {
    const page = collectionPage();
    api({ 'GET /galaxies': () => page, 'GET /gacha': () => gachaView(), 'GET /catalog/summary': () => ({ ready: 3, percent: 34 }) });
    mount('/coleccion', createElement(CollectionScreen));
    await warm(vt, 80);
    await until(vt, () => document.querySelectorAll('.gcard').length > 10);
    await record(vt, 'collection', FRAMES || 360, async (f) => {
      // VITE_NOSCROLL=1 (stills): the page stays at its top.
      if (f > 90 && import.meta.env['VITE_NOSCROLL'] !== '1') window.scrollBy(0, 2);
      await imagesReady(vt);
    });
  }
  if (SCENE === 'inspector') {
    const g = galaxy(77, 4, 'holo');
    document.body.style.margin = '0';
    const host = document.createElement('div');
    document.body.appendChild(host);
    createRoot(host).render(createElement(Inspector, { galaxy: g, onClose: () => {} }));
    await warm(vt, 30);
    await until(vt, () => document.querySelector<HTMLElement>('.inspector')?.dataset['state'] === 'ready', 60_000);
    await warm(vt, 20);
    const canvas = () => document.querySelector<HTMLCanvasElement>('.inspector canvas');
    await record(vt, 'inspector', FRAMES || 360, (f) => {
      const c = canvas();
      if (!c) return;
      const r = c.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const opts = (dx: number) => ({ bubbles: true, clientX: x + dx, clientY: y, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 });
      // A slow drag to the right and back: the card turns and shows its back, then comes round.
      if (f === 10) c.dispatchEvent(new PointerEvent('pointerdown', opts(0)));
      if (f > 10 && f < 300) c.dispatchEvent(new PointerEvent('pointermove', opts((f - 10) * 2.2)));
      if (f === 300) c.dispatchEvent(new PointerEvent('pointerup', opts(640)));
    });
  }
  // ---------- Season 3 (CAPTURE_SCALE=1.5, VITE_EPOCH=2027-01-03T19:00:00Z) ----------
  if (SCENE === 's3-shop' || SCENE === 's3-route') {
    let bought: string[] = [];
    api({
      'GET /season': () => s3View(bought),
      'POST /season/shop/skin-spark-escarcha/buy': () => {
        bought = ['skin-spark-escarcha'];
        return s3View(bought);
      },
      'GET /gacha': () => s3GachaView('fuegos-ano-nuevo'),
      'GET /auth/me': () => s3Me,
      'GET /profile/cosmetics': () => s3CosmeticsView,
    });
    onlyTheScreen();
    mount('/temporada', createElement(SeasonScreen));
    await warm(vt, 60);
    await until(vt, () => document.querySelectorAll('.season-shop li').length > 0 && document.querySelectorAll('.season-track li').length > 0);
    await warm(vt, 20);
    const root = document.querySelector<HTMLElement>('.missions-root')!;
    const top = (el: Element) => el.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
    where('raíz', root);
    note(`alto ${root.scrollHeight}, ventana ${root.clientHeight}, scroll máx ${root.scrollHeight - root.clientHeight}`);
    if (SCENE === 's3-shop') {
      const shop = document.querySelector('.season-shop')!;
      const buyAt = 170;
      // From the route's end down to the shop, its head under the top edge (or the page's end): the skins on screen.
      const end = Math.min(top(shop) - 28, root.scrollHeight - root.clientHeight);
      const y = glide([
        [0, end - 300],
        [130, end],
      ]);
      await record(vt, 's3-shop', FRAMES || 480, (f) => {
        root.scrollTop = y(f);
        if (f === 0 || f === 130) where('tienda', shop, f);
        if (f === buyAt - 1) where('chispa escarcha', document.querySelector('[data-claim="item-skin-spark-escarcha"]')?.closest('li'), f);
        if (f === buyAt) note(`${f} compra: ${click('[data-claim="item-skin-spark-escarcha"]')}`);
        if (f > buyAt && document.querySelector('.claim-celebration') && !notes.some((l) => l.includes('celebración'))) where('celebración', document.querySelector('.claim-celebration .celebrate-banner') ?? document.querySelector('.claim-celebration'), f);
      });
    } else {
      const ol = document.querySelector<HTMLOListElement>('.season-track ol')!;
      ol.style.scrollBehavior = 'auto';
      const lis = [...ol.children] as HTMLElement[];
      const steps = s3View().steps;
      const centre = (i: number) => Math.max(0, lis[i]!.offsetLeft + lis[i]!.offsetWidth / 2 - ol.clientWidth / 2);
      const max = ol.scrollWidth - ol.clientWidth;
      const walker = steps.findIndex((s) => s.reward.title === 'Caminante del hielo');
      const heart = steps.findIndex((s) => s.reward.title === 'Corazón de hielo');
      // The route from its start to the legendary galaxy at its end, slowing by each title.
      const x = glide([
        [20, 0],
        [150, centre(walker), 2],
        [300, centre(heart), 2],
        [430, max],
      ]);
      where('ruta', ol);
      // When each title and the last step are whole on screen (for the marks).
      const seen = new Map<string, number[]>();
      const look = (f: number, label: string, li: HTMLElement) => {
        const r = li.getBoundingClientRect();
        const o = ol.getBoundingClientRect();
        if (r.left >= o.left && r.right <= o.right) seen.set(label, [...(seen.get(label) ?? []), f]);
      };
      ol.scrollLeft = 0;
      await record(vt, 's3-route', FRAMES || 480, (f) => {
        ol.scrollLeft = x(f);
        look(f, 'caminante', lis[walker]!);
        look(f, 'corazon', lis[heart]!);
        look(f, 'legendaria', lis.at(-1)!);
      });
      for (const [label, fs] of seen) note(`${label} entero en ${fs[0]}..${fs.at(-1)}`);
    }
  }
  if (SCENE === 's3-event-fuegos' || SCENE === 's3-event-corazones') {
    // VITE_EPOCH=2027-01-03T19:00:00Z (Fuegos) or 2027-02-03T19:00:00Z (Corazones): the scanner open that day.
    const event = SCENE === 's3-event-fuegos' ? 'fuegos-ano-nuevo' : 'corazones-gemelos';
    const featured = s3Gacha.banners.find((b) => b.id === event)!.featured as { trait: FeaturedTrait; value: string };
    const shown = galaxy(event === 'fuegos-ano-nuevo' ? 301 : 302, 4, 'normal', featured);
    const found = { ...galaxy(event === 'fuegos-ano-nuevo' ? 311 : 312, 4, 'holo', featured), id: 'g-s3-featured' };
    const view = s3GachaView(event);
    const response: PullResponse = { pulls: [found], wallet: { ...view.wallet, [`signal:${event}`]: 11 }, view: s3GachaView(event, 11) };
    api({
      'GET /gacha': () => view,
      'GET /gacha/finds': () => s3Finds(event, shown),
      'POST /gacha/pull': () => response,
      'GET /tutorial': () => ({ status: 'done', chapter: 'done', gift: 0, step: null, rush: false, tips: [], stationOffer: false, replay: null }),
    });
    onlyTheScreen();
    mount('/escaner?tipo=evento', createElement(ScannerScreen));
    await warm(vt, 60);
    await until(vt, () => !!document.querySelector('.scan-featured-galaxy'));
    await warm(vt, 20);
    // The page glides down until the featured galaxy is whole on screen (at 1280×720 it starts under the edge), then
    // one scan with an event signal: the pro reveal ends on the featured galaxy, «¡Destacada!».
    const page = document.querySelector<HTMLElement>('.collection.scanner')!;
    const feat = document.querySelector('.scan-featured')!;
    const featBottom = feat.getBoundingClientRect().bottom - page.getBoundingClientRect().top;
    const low = Math.min(page.scrollHeight - page.clientHeight, Math.max(0, featBottom - page.clientHeight + 120));
    const pullAt = Number(import.meta.env['VITE_PULL'] ?? 170);
    const y = glide([
      [10, 0],
      [pullAt - 10, low],
    ]);
    note(`bajada ${Math.round(low)} px de ${page.scrollHeight - page.clientHeight}`);
    await record(vt, SCENE, FRAMES || 900, async (f) => {
      if (f <= pullAt) page.scrollTop = y(f);
      if (f === 0 || f === pullAt - 1) {
        where('destacada', document.querySelector('.scan-featured'), f);
        where('nombre', document.querySelector('.banner-head'), f);
        where('escanear 1', document.querySelector('.pull-btn.pull-event[data-count="1"]'), f);
      }
      if (f === pullAt) note(`${f} escaneo: ${click('.pull-btn.pull-event[data-count="1"]')}`);
      await imagesReady(vt);
    });
  }
  if (SCENE === 's3-taller') {
    let hangar = s3Hangar();
    api({
      'GET /hangar': () => hangar,
      'GET /gacha': () => s3GachaView('fuegos-ano-nuevo'),
      'GET /auth/me': () => s3Me,
      'GET /profile/cosmetics': () => s3CosmeticsView,
      'PUT /hangar/probe': (init) => (hangar = { ...hangar, probe: JSON.parse(String(init?.body ?? '{}')).probe ?? hangar.probe }),
    });
    onlyTheScreen();
    mount('/taller?sonda=lumen', createElement(WorkshopScreen));
    await warm(vt, 60);
    await until(vt, () => !!document.querySelector('.workshop-probe'));
    await warm(vt, 20);
    // Down the roster on the beat (every 30 frames), each probe in its Escarcha skin on the bay, then back to Chispa.
    const names = hangar.probes.map((p) => p.name);
    const every = 30;
    const pick = (f: number, name: string) => note(`${f} ${name}: ${click('.workshop-pick', new RegExp(`^${name}$`))}`);
    await record(vt, 's3-taller', FRAMES || 360, (f) => {
      if (f === 0) where('bahía', document.querySelector('.workshop-bay-frame'), f);
      if (f > 0 && f % every === 0 && f / every < names.length) pick(f, names[f / every]!);
      if (f === names.length * every) pick(f, 'Chispa');
    });
  }
  if (SCENE.startsWith('s3-')) await saveNotes(SCENE);
});
