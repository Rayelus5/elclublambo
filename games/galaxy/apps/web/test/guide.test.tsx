import { defaultGuideConfigs, type GuideFacts, guideFacts, guideFactsSchema } from '@galaxy/shared';
import { type Content, DEFAULT_CONTENT } from '@galaxy/sim';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { copy } from '../src/copy/es';
import { plainText } from '../src/guide/text';
import { GuideScreen } from '../src/guide/GuideScreen';
import { dayOf } from '../src/guide/content/season';
import { hrs, mins, num, pct, secs, times } from '../src/guide/live';
import { resetReadCache } from '../src/guide/read';
import { jsonResponse, LocationProbe, locationOf, mockApi, renderAt } from './render';

// The Guide as a manual (beta 1.2, G1; approved demo «Guía»): a home, a page per chapter and per section, each by its
// address, with search, read marks and the keyboard. Every number comes from the live game: changing the facts or the
// content changes what the Guide says.

const t = copy.guide;
const screenAt = (
  <>
    <GuideScreen />
    <LocationProbe />
  </>
);
const routes = { '/guia': screenAt, '/guia/:capitulo': screenAt, '/guia/:capitulo/:seccion': screenAt };

/** The facts the server builds from the defaults (mid-season), with the numbers the G1 tests read retuned. */
const BASE = guideFacts(defaultGuideConfigs(DEFAULT_CONTENT), new Date('2026-11-20T12:00:00.000Z'));
const FACTS: GuideFacts = {
  ...BASE,
  account: { ...BASE.account, xp: { perMinute: 10, perLayer: 30, perCore: 50, extraction: 40, capPerMinute: 30 }, minRunSeconds: 60, levels: Array.from({ length: 29 }, (_, i) => 100 * (i + 1)), maxLevel: 30 },
  runs: {
    deathShare: 0.5,
    depth: { table: [1, 1.25, 1.5, 1.8, 2.1], step: 0.3 },
    daily: { hours: [2, 4], multipliers: [1, 0.6, 0.3] },
    caps: { coins: 5000, dust: 2000, material: 300, components: 100 },
    material: { perLayer: 2, perBoss: 5, perHundredKills: 1 },
    signalChancePerBoss: 0.2,
  },
  coop: { ...BASE.coop, maxPlayers: 4, minLevel: 3, reviveSeconds: 4, downSeconds: 20, reviveHp: 0.3, loot: [1, 0.9, 0.85, 0.8], points: [1, 1, 1, 1], enemyHp: [1, 1.6, 2.2, 2.8] },
  market: { ...BASE.market, commission: 0.1, minLevel: 8, minAccountDays: 3 },
  social: { ...BASE.social, chatMinLevel: 2, clanMinLevel: 5, maxFriends: 100 },
  redshift: { minLevel: 30, maxRank: 10, labLevels: [1, 2, 3], bonus: { xp: 0.02, luck: 0.01 } },
  scanner: { tiers: [0.6, 0.25, 0.1, 0.04, 0.01], mythic: 0.001, pity: { base: 0.01, softStart: 60, softStep: 0.06, hard: 80 }, featuredHard: 120, costs: { coins: 100, signals: 1 }, fusion: { count: 5, dust: [10, 30, 90, 270] } },
  sectors: [
    { id: 'outer-nebula', pay: 1, season: false, live: true, condition: null },
    { id: 'frost-rings', pay: 1.2, season: false, live: true, condition: { sector: 'outer-nebula', stat: 'bossKills', value: 1 } },
    { id: 'hollow-reef', pay: 1.4, season: false, live: true, condition: { sector: 'frost-rings', stat: 'bossKills', value: 1 } },
    { id: 'broken-forge', pay: 1.6, season: false, live: true, condition: { sector: 'hollow-reef', stat: 'bossKills', value: 1 } },
    { id: 'signal-rift', pay: 1.8, season: true, live: false, condition: { sector: null, stat: 'runs', value: 3 } },
  ],
};

beforeEach(() => {
  localStorage.clear();
  resetReadCache();
});
afterEach(() => vi.unstubAllGlobals());

function open(path: string, { facts = FACTS, content, state, boosts = { boosts: [], anomaly: null } }: { facts?: GuideFacts; content?: Content; state?: unknown; boosts?: unknown } = {}) {
  mockApi({
    'GET /galaxy/api/guide': () => jsonResponse(200, guideFactsSchema.parse(facts)),
    'GET /galaxy/api/content': () => (content ? jsonResponse(200, { version: 9, content }) : jsonResponse(404, { error: 'none' })),
    'GET /galaxy/api/hangar': () => jsonResponse(500, { error: 'x' }),
    'GET /galaxy/api/gacha': () => jsonResponse(500, { error: 'x' }),
    'GET /galaxy/api/boosts': () => jsonResponse(200, boosts),
  });
  return renderAt(path, routes, state);
}

const where = () => locationOf(screen.getByTestId('location'));
/** Testing Library folds the non-breaking spaces of «50 %» into plain ones. */
const sp = (s: string) => s.replace(/\u00a0/g, ' ');

test('la portada agrupa los catorce capítulos en Jugar, Progresar y Con otros, sin números, con lo nuevo', async () => {
  open('/guia');
  expect(await screen.findByRole('heading', { level: 1, name: t.title })).toBeInTheDocument();
  // A new player starts with PERKINS and three chapters.
  const start = await screen.findByRole('region', { name: t.starts });
  expect(within(start).getByText(t.hello)).toBeInTheDocument();
  expect(within(start).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/guia/incursion', '/guia/capas-y-nucleos', '/guia/botin']);
  // The fourteen chapters, in three groups, each a link with its hook.
  const group = (name: string) => within(screen.getByRole('region', { name })).getAllByRole('link').map((a) => a.getAttribute('href'));
  expect(group(t.groups.play)).toEqual(['/guia/primeros-pasos', '/guia/incursion', '/guia/mejoras', '/guia/capas-y-nucleos', '/guia/sectores']);
  expect(group(t.groups.grow)).toEqual(['/guia/botin', '/guia/escaner', '/guia/reliquias', '/guia/estacion', '/guia/sondas', '/guia/tu-cuenta']);
  expect(group(t.groups.together)).toEqual(['/guia/en-grupo', '/guia/temporada', '/guia/social']);
  expect(screen.getByRole('link', { name: new RegExp(t.chapters['loot']!.hook) })).toHaveAttribute('href', '/guia/botin');
  // Nothing read yet: every chapter says so, and no «Capítulo N» anywhere.
  expect(screen.getAllByText(t.unread).length).toBeGreaterThanOrEqual(14);
  expect(screen.queryByText(/Capítulo \d/)).toBeNull();
  // «Lo nuevo»: straight to the sections.
  const news = screen.getByRole('navigation', { name: t.news });
  expect(within(news).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
    [t.whatsNew.long, '/guia/botin/incursiones-largas'],
    [t.whatsNew.level, '/guia/sectores/nivel-de-cuenta'],
    [t.whatsNew.max, '/guia/mejoras/al-maximo'],
  ]);
  // The total read, as plain text.
  expect(screen.getByText(t.count(0, 14))).toBeInTheDocument();
  expect(document.querySelector('.gd-bar .gd-ring')).toBeNull();
});

test('con los tres primeros leídos, «Empieza por aquí» se va y los leídos pierden su punto', async () => {
  localStorage.setItem('galaxy.guide.read', JSON.stringify(['run', 'layers', 'loot']));
  open('/guia');
  expect(await screen.findByRole('region', { name: t.groups.play })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: t.starts })).toBeNull();
  expect(within(screen.getByRole('link', { name: new RegExp(t.chapters['loot']!.title) })).queryByText(t.unread)).toBeNull();
  expect(within(screen.getByRole('link', { name: new RegExp(t.chapters['scanner']!.title) })).getByText(t.unread)).toBeInTheDocument();
});

test('el índice de un capítulo va en grupos, sin números, y marca lo que no has leído', async () => {
  localStorage.setItem('galaxy.guide.read', JSON.stringify(['start']));
  open('/guia/botin');
  expect(await screen.findByRole('heading', { level: 2, name: t.chapters['loot']!.title })).toBeInTheDocument();
  const nav = screen.getByRole('navigation', { name: t.nav });
  for (const g of [t.groups.play, t.groups.grow, t.groups.together]) expect(within(nav).getByRole('group', { name: g })).toBeInTheDocument();
  const links = within(nav).getAllByRole('link');
  expect(links).toHaveLength(14);
  for (const a of links) expect(a.textContent).not.toMatch(/\d/);
  expect(within(nav).getByRole('link', { current: 'page' })).toHaveAttribute('href', '/guia/botin');
  expect(within(nav).getByRole('link', { name: new RegExp(t.chapters['start']!.title) })).not.toHaveTextContent(t.unread);
  expect(within(nav).getByRole('link', { name: new RegExp(t.chapters['scanner']!.title) })).toHaveTextContent(t.unread);
  // Previous and next follow the groups: Sondas, then Tu cuenta, then En grupo.
  fireEvent.click(within(nav).getByRole('link', { name: new RegExp(t.chapters['account']!.title) }));
  const pager = await screen.findByRole('navigation', { name: t.pager });
  expect(within(pager).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/guia/sondas', '/guia/en-grupo']);
});

test('los números salen del juego en directo: si cambian los datos o el contenido, cambia la Guía', async () => {
  const content = structuredClone(DEFAULT_CONTENT);
  content.lootDecay.coins = [{ minute: 33, keep: 0.42 }];
  open('/guia/botin', { facts: { ...FACTS, runs: { ...FACTS.runs, deathShare: 0.37 } }, content });
  expect(await screen.findByRole('heading', { level: 2, name: t.chapters['loot']!.title })).toBeInTheDocument();
  expect((await screen.findAllByText(sp(pct(0.37)))).length).toBeGreaterThan(0);
  expect(await screen.findAllByText(sp(pct(0.42)))).not.toHaveLength(0);
  expect(screen.getAllByText('33').length).toBeGreaterThan(0);
  // What each sector pays, from the facts.
  expect(screen.getAllByText(times(1.6)).length).toBeGreaterThan(0);
});

test('en sectores, la vida de cada sector y los Núcleos por nivel de cuenta salen del contenido', async () => {
  const content = structuredClone(DEFAULT_CONTENT);
  content.sectors.find((s) => s.id === 'frost-rings')!.enemyHp = 2.5;
  // SIM 1.25.0: a sector may bring its own Núcleo scaling; the others use the global rule (life only).
  content.sectors.find((s) => s.id === 'broken-forge')!.coreAccount = { hpPerLevel: 0.03, hpMax: 0.6, damagePerLevel: 0.01, damageMax: 0.25 };
  delete content.sectors.find((s) => s.id === 'frost-rings')!.coreAccount;
  open('/guia/sectores/nivel-de-cuenta', { content });
  expect(await screen.findByRole('heading', { level: 3, name: new RegExp(`^${t.ch.sectors.level.title}`) })).toBeInTheDocument();
  expect(await screen.findAllByText(times(2.5))).not.toHaveLength(0);
  const cores = screen.getByText(t.ch.sectors.level.cores).closest('div')!;
  const forge = within(cores).getByText('Forja Rota').closest('li')!;
  expect(forge).toHaveTextContent(sp(`Núcleo: +${pct(0.6)} de vida y +${pct(0.25)} de daño como mucho`));
  const a = content.accountScaling;
  const global = Math.min(a.hpMax, a.hpPerLevel * (FACTS.account.maxLevel - a.from)) * a.core;
  expect(within(cores).getByText('Anillos de Escarcha').closest('li')).toHaveTextContent(sp(`Núcleo: +${pct(global)} de vida como mucho`));
  // A season sector out of season is not in the ladder.
  expect(screen.queryByText('Fisura de la Señal')).toBeNull();
});

// The owner, 2026-12-10 (SIM 1.28.0): what each level gives once everything is at its top, from the live content.
test('Mejoras: con todo al máximo, la Reparación y los recursos salen del contenido', async () => {
  const content = structuredClone(DEFAULT_CONTENT);
  content.capRewards = { heal: 0.4, cards: 2, coins: { min: 7, max: 12, weight: 1 }, dust: { min: 10, max: 15, weight: 1 }, components: { min: 1, max: 5, weight: 0 }, signal: { chance: 0.08, max: 2 } };
  open('/guia/mejoras/al-maximo', { content });
  const head = await screen.findByRole('heading', { level: 3, name: new RegExp(`^${t.ch.upgrades.cap.title}`) });
  const sec = head.closest('section')!;
  expect(sec).toHaveTextContent(sp(plainText(t.ch.upgrades.cap.lead(2))));
  expect(sec).toHaveTextContent(sp(pct(0.4)));
  expect(sec).toHaveTextContent('7–12');
  expect(sec).toHaveTextContent('10–15');
  // A resource that never comes (weight 0) is not there.
  expect(sec).not.toHaveTextContent('Componentes');
  expect(sec).toHaveTextContent(sp(pct(0.08)));
  expect(sec).toHaveTextContent(t.ch.upgrades.cap.signalMax(2));
});

test('Mejoras: sin tarjetas de recursos, al máximo solo queda la Reparación', async () => {
  const content = structuredClone(DEFAULT_CONTENT);
  content.capRewards.cards = 0;
  open('/guia/mejoras/al-maximo', { content });
  const head = await screen.findByRole('heading', { level: 3, name: new RegExp(`^${t.ch.upgrades.cap.title}`) });
  const sec = head.closest('section')!;
  expect(sec).toHaveTextContent(sp(pct(content.capRewards.heal)));
  expect(sec).not.toHaveTextContent('Monedas');
  expect(sec).not.toHaveTextContent(t.ch.upgrades.cap.note);
});

test('un capítulo dice adónde vuelve: al inicio, al capítulo desde una sección y a los resultados desde la búsqueda', async () => {
  const view = open('/guia/botin');
  expect(await screen.findByRole('link', { name: t.backHome })).toHaveAttribute('href', '/guia');
  view.unmount();
  vi.unstubAllGlobals();
  const deep = open('/guia/sectores/nivel-de-cuenta');
  expect(await screen.findByRole('link', { name: t.backTo(t.chapters['sectors']!.title) })).toHaveAttribute('href', '/guia/sectores');
  deep.unmount();
  vi.unstubAllGlobals();
  open('/guia/botin/incursiones-largas', { state: { from: 'search', q: 'monedas' } });
  expect(await screen.findByRole('link', { name: t.backResults })).toHaveAttribute('href', '/guia?q=monedas');
});

test('una dirección que no existe vuelve a la Guía o al capítulo', async () => {
  const unknown = open('/guia/nada');
  await vi.waitFor(() => expect(where().pathname).toBe('/guia'));
  unknown.unmount();
  vi.unstubAllGlobals();
  open('/guia/botin/nada');
  await vi.waitFor(() => expect(where().pathname).toBe('/guia/botin'));
});

test('la búsqueda encuentra en los capítulos y abre el capítulo en su sección', async () => {
  open('/guia?q=baliza');
  expect(await screen.findByRole('heading', { level: 2, name: t.results })).toBeInTheDocument();
  const hits = screen.getAllByRole('link', { name: /baliza/i }).filter((a) => a.classList.contains('gd-row'));
  expect(hits.length).toBeGreaterThan(0);
  // Each result names its chapter by its title alone.
  expect(screen.queryByText(/Capítulo \d/)).toBeNull();
  expect(hits.some((a) => a.textContent?.includes(t.chapters['layers']!.title))).toBe(true);
  await userEvent.click(hits[0]!);
  expect(where().pathname).toMatch(/^\/guia\/[a-z-]+\/[a-z-]+$/);
  expect(where().state).toEqual({ from: 'search', q: 'baliza' });
  expect(await screen.findByRole('link', { name: t.backResults })).toHaveAttribute('href', '/guia?q=baliza');
});

test('abrir un capítulo lo marca como leído', async () => {
  const view = open('/guia/escaner');
  expect(await screen.findByRole('heading', { level: 2, name: t.chapters['scanner']!.title })).toBeInTheDocument();
  await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('galaxy.guide.read') ?? '[]')).toEqual(['scanner']));
  view.unmount();
  vi.unstubAllGlobals();
  open('/guia');
  expect(await screen.findByText(t.count(1, 14))).toBeInTheDocument();
  const scanner = within(screen.getByRole('region', { name: t.groups.grow })).getByRole('link', { name: new RegExp(t.chapters['scanner']!.title) });
  expect(scanner).not.toHaveTextContent(t.unread);
});

test('las flechas pasan de capítulo y Esc vuelve al inicio de la Guía', async () => {
  open('/guia/incursion');
  const title = await screen.findByRole('heading', { level: 2, name: t.chapters['run']!.title });
  fireEvent.keyDown(title, { key: 'ArrowRight' });
  await vi.waitFor(() => expect(where().pathname).toBe('/guia/mejoras'));
  fireEvent.keyDown(await screen.findByRole('heading', { level: 2, name: t.chapters['upgrades']!.title }), { key: 'ArrowLeft' });
  await vi.waitFor(() => expect(where().pathname).toBe('/guia/incursion'));
  fireEvent.keyDown(screen.getByRole('heading', { level: 2, name: t.chapters['run']!.title }), { key: 'ArrowLeft' });
  await vi.waitFor(() => expect(where().pathname).toBe('/guia/primeros-pasos'));
  // Typing in the search never turns pages.
  fireEvent.keyDown(screen.getByRole('searchbox', { name: t.searchLabel }), { key: 'ArrowRight' });
  expect(where().pathname).toBe('/guia/primeros-pasos');
  fireEvent.keyDown(screen.getByRole('heading', { level: 2, name: t.chapters['start']!.title }), { key: 'Escape' });
  await vi.waitFor(() => expect(where().pathname).toBe('/guia'));
});

test('primeros pasos enseña las teclas de cada uno y lleva a Controles', async () => {
  open('/guia/primeros-pasos');
  expect(await screen.findByRole('link', { name: t.ch.start.controls.change })).toHaveAttribute('href', '/ajustes?seccion=incursion#controles');
});

// Chapters 8 to 14 (G2): each one is written from the facts and the content it is given, so a retuned number in the
// panel is a different number in the Guide.

const h = copy.hangar;
/** A heading of a section, its title first. */
const section = (title: string) => screen.findByRole('heading', { level: 3, name: new RegExp(`^${title}`) });
const chip = (v: string) => screen.findAllByText(sp(v));

test('Reliquias: niveles, ranuras y el eco salen de los datos y del contenido', async () => {
  const content = structuredClone(DEFAULT_CONTENT);
  content.relics.families.echo.share = 0.41;
  open('/guia/reliquias', { content, facts: { ...FACTS, relics: { ...FACTS.relics, levels: [11, 22, 3333], refund: 0.33, slots: { start: 2, next: [{ stat: 'runs', value: 7, dust: 777 }] } } } });
  expect(await screen.findByRole('heading', { level: 2, name: t.chapters['relics']!.title })).toBeInTheDocument();
  expect(await chip(pct(0.41))).not.toHaveLength(0);
  expect(await chip(pct(0.33))).not.toHaveLength(0);
  const slots = (await section(t.ch.relics.slots.title)).closest('section')!;
  expect(within(slots).getByText(h.unlock.runs(7))).toBeInTheDocument();
  expect(within(slots).getByText('777')).toBeInTheDocument();
  expect(within(slots).getByText(t.ch.relics.slots.slot(3))).toBeInTheDocument();
  const levels = (await section(t.ch.relics.levels.title)).closest('section')!;
  expect(within(levels).getByText(num(3333))).toBeInTheDocument();
  expect(within(levels).getByText(t.ch.relics.levels.to(4))).toBeInTheDocument();
  // Every set of the content, by name.
  for (const set of content.relics.sets) expect(screen.getByText(set.name)).toBeInTheDocument();
});

test('Estación: la Refinería y el Laboratorio, nodo a nodo, y el árbol de temporada cuando no hay', async () => {
  const node = { ...FACTS.lab.nodes[0]!, branch: 'probe' as const, name: 'Nodo de prueba', max: 9, growth: 1.5, cost: { dust: 123, components: 4 } };
  open('/guia/estacion/laboratorio', { facts: { ...FACTS, station: { ...FACTS.station, refinery: [{ ...FACTS.station.refinery[0]!, rate: 37 }, ...FACTS.station.refinery.slice(1)] }, lab: { nodes: [node], season: [] } } });
  // The deep link opens the chapter on its section, and says where «Volver» goes.
  expect(await section(t.ch.station.lab.title)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: t.backTo(t.chapters['station']!.title) })).toHaveAttribute('href', '/guia/estacion');
  expect(screen.getByText('Nodo de prueba')).toBeInTheDocument();
  expect(screen.getByText(t.ch.station.lab.levels(9))).toBeInTheDocument();
  expect(await chip(times(1.5))).not.toHaveLength(0);
  // The live rate lives in the Refinería's table (under «Detalles» since G5), not in «Lo esencial».
  expect(await chip('37')).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`^${t.ch.station.lab.season}`) }));
  expect(screen.getByText(t.ch.station.lab.seasonNone)).toBeInTheDocument();
  expect(screen.queryByText('Nodo de prueba')).toBeNull();
});

test('Sondas: cómo se gana cada una y lo que cuesta cada nivel', async () => {
  const first = FACTS.probes.unlocks[0]!;
  const levels = FACTS.probes.levels.map((l, i) => (i === 0 ? { components: 9, coins: 54_321 } : l));
  open('/guia/sondas', { facts: { ...FACTS, probes: { ...FACTS.probes, unlocks: [{ ...first, value: 13 }, ...FACTS.probes.unlocks.slice(1)], levels } } });
  expect(await screen.findByRole('heading', { level: 2, name: t.chapters['probes']!.title })).toBeInTheDocument();
  for (const p of DEFAULT_CONTENT.probes) expect(screen.getAllByText(p.name).length).toBeGreaterThan(0);
  expect(screen.getByText(h.unlock[first.stat](13))).toBeInTheDocument();
  const starter = FACTS.probes.starter;
  expect(screen.getAllByText(t.ch.probes.all.starter(h.unlock[starter.stat](starter.value))).length).toBe(3);
  expect(screen.getByText(num(54_321))).toBeInTheDocument();
});

test('En grupo: la vida por número de sondas, levantarse y dejar incursiones salen de la configuración', async () => {
  open('/guia/en-grupo', { facts: { ...FACTS, coop: { ...FACTS.coop, pickSeconds: 13, enemyHp: [1, 1.7, 2.4, 3.1], abandon: { limit: 3, windowMinutes: 30, waitMinutes: 15 } } } });
  expect(await screen.findByRole('heading', { level: 2, name: t.chapters['group']!.title })).toBeInTheDocument();
  // Both sections are folded under «Detalles»: the player opens them.
  fireEvent.click(screen.getByRole('button', { name: t.ch.group.size.title }));
  fireEvent.click(screen.getByRole('button', { name: t.ch.group.level.title }));
  const table = screen.getByRole('table', { name: t.ch.group.size.title });
  expect(within(table).getAllByRole('columnheader')).toHaveLength(FACTS.coop.maxPlayers + 1);
  expect(within(table).getByText(times(3.1))).toBeInTheDocument();
  expect(await chip(secs(13))).not.toHaveLength(0);
  expect(await chip(mins(15))).not.toHaveLength(0);
  expect(screen.getByRole('link', { name: new RegExp(t.ch.group.level.more) })).toHaveAttribute('href', '/guia/sectores/nivel-de-cuenta');
});

test('Temporada: los puntos, la temporada abierta, los eventos de ahora, los multiplicadores y la anomalía', async () => {
  const season = { ...FACTS.season, name: 'Temporada de prueba', open: true, endsAt: '2026-12-13T00:00:00.000Z', points: { ...FACTS.season.points, layer: 77 } };
  const events = { ...FACTS.events, live: [{ name: 'Fiesta de prueba', endsAt: '2026-11-25T00:00:00.000Z', goals: 3, clanGoals: 1 }] };
  const boosts = { boosts: [{ id: 'doble', name: 'Doble polvo', currency: 'dust', factor: 2, endsAt: '2026-11-22T00:00:00.000Z' }], anomaly: { id: 'frost', name: 'Escarcha', description: 'Algunos enemigos dejan hielo' } };
  open('/guia/temporada', { facts: { ...FACTS, season, events }, boosts });
  expect(await screen.findByRole('heading', { level: 2, name: t.chapters['season']!.title })).toBeInTheDocument();
  expect(await chip('77')).not.toHaveLength(0);
  expect(screen.getByText(t.ch.season.points.open('Temporada de prueba', dayOf(season.endsAt)))).toBeInTheDocument();
  expect(screen.getByText('Fiesta de prueba')).toBeInTheDocument();
  expect(await screen.findByText('Escarcha')).toBeInTheDocument();
  expect(screen.getByText(/Doble polvo/)).toBeInTheDocument();
  for (const m of ['points', 'kills'] as const) expect(screen.getByText(copy.tournaments.metric[m])).toBeInTheDocument();
});

test('Social: la comisión del mercado, sus ofertas y los clanes salen de la configuración', async () => {
  open('/guia/social', { facts: { ...FACTS, market: { ...FACTS.market, commission: 0.07, offerHours: 36 }, social: { ...FACTS.social, clanMaxMembers: 42 } } });
  expect(await screen.findByRole('heading', { level: 2, name: t.chapters['social']!.title })).toBeInTheDocument();
  expect(await chip(pct(0.07))).not.toHaveLength(0);
  expect(await chip(hrs(36))).not.toHaveLength(0);
  expect(await chip('42')).not.toHaveLength(0);
});

test('Tu cuenta: misiones, logros y lo que abre cada nivel, en orden', async () => {
  open('/guia/tu-cuenta', { facts: { ...FACTS, account: { ...FACTS.account, missions: { daily: 5, weekly: 4, season: 9 }, achievements: 61 } } });
  expect(await screen.findByRole('heading', { level: 2, name: t.chapters['account']!.title })).toBeInTheDocument();
  expect(await chip('61')).not.toHaveLength(0);
  expect(await chip('9')).not.toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: t.ch.account.unlocks.title }));
  const unlocks = (await section(t.ch.account.unlocks.title)).closest('section')!;
  const u = t.ch.account.unlocks;
  // chat 2, groups 3, clans 5, market 8, redshift 30.
  expect(within(unlocks).getAllByRole('listitem').map((li) => li.querySelector('b')!.textContent)).toEqual([u.chat, u.coop, u.clan, u.market, u.redshift]);
});
