import type { CatalogView, CodexProgress } from '@galaxy/shared';
import { type Content, DEFAULT_CONTENT } from '@galaxy/sim';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CodexScreen } from '../src/codex/CodexScreen';
import { eventsText, galaxiesText } from '../src/codex/texts-galaxias';
import { copy } from '../src/copy/es';
import { jsonResponse, mockApi, renderAt } from './render';

// Galaxias y reliquias and Sucesos on screen (1.1, C3): a locked record shows how it opens and no number; an open one
// shows the published content's numbers; a phenomenon opens with the Catálogo, and the Códice opens even when the
// Catálogo does not answer.

vi.mock('../src/galaxy/client', () => ({ requestGalaxy: vi.fn(() => new Promise(() => {})) }));
vi.mock('../src/galaxy/compose', () => ({ composeInto: vi.fn(() => 'webgl') }));

const t = copy.codex;
const fresh: CodexProgress = { sectors: {}, bossKills: 0, maxDepth: 0, level: 1 };
const routes = { '/codice': <CodexScreen />, '/codice/:seccion': <CodexScreen />, '/codice/:seccion/:id': <CodexScreen /> };
const album = (phenomena: string[]): CatalogView => ({ entries: phenomena.map((value) => ({ kind: 'phenomenon', value, found: true })), found: phenomena.length, total: 40, percent: 0, rewards: [] });

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

function open(path: string, { progress = fresh, content, catalog }: { progress?: CodexProgress; content?: Content; catalog?: CatalogView | 'fail' } = {}) {
  mockApi({
    'GET /galaxy/api/codex': () => jsonResponse(200, progress),
    ...(content ? { 'GET /galaxy/api/content': () => jsonResponse(200, { version: 9, content }) } : {}),
    ...(catalog && catalog !== 'fail' ? { 'GET /galaxy/api/catalog': () => jsonResponse(200, catalog) } : {}),
  });
  return renderAt(path, routes);
}

test('Galaxias enseña sus filtros y lo cerrado con cómo se abre', async () => {
  open('/codice/galaxias', { catalog: album([]) });
  expect(await screen.findByRole('heading', { name: 'Galaxias y reliquias' })).toBeInTheDocument();
  for (const chip of Object.values(galaxiesText.chips)) expect(screen.getByRole('button', { name: new RegExp(`^${chip}`) })).toBeInTheDocument();
  // A rarity is open from the start; a phenomenon not found yet is locked and says how it opens.
  expect(screen.getByRole('link', { name: /Legendaria/ })).toHaveAttribute('href', '/codice/galaxias/rareza-legendaria');
  const locked = screen.getAllByRole('button', { name: /Se abre al conseguir una galaxia con supernova/ });
  expect(locked[0]).toHaveAttribute('aria-disabled', 'true');
  expect(locked[0]).toHaveTextContent(t.locked);
});

test('un fenómeno cerrado por su dirección no enseña ni un número, y abierto enseña los publicados', async () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.relics.phenomena.supernova.damage = 37;
  const view = open('/codice/galaxias/fenomeno-supernova', { content: live, catalog: album([]) });
  expect(await screen.findByText(galaxiesText.hints.phenomenon('Supernova'))).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: t.locked })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: t.blocks.sheet })).toBeNull();
  expect(screen.queryByText('37')).toBeNull();
  view.unmount();
  open('/codice/galaxias/fenomeno-supernova', { content: live, catalog: album(['supernova']) });
  expect(await screen.findByRole('heading', { name: 'Supernova' })).toBeInTheDocument();
  const sheet = screen.getByRole('heading', { name: t.blocks.sheet }).closest('section')!;
  expect(within(sheet).getByText(galaxiesText.stats.damage).nextElementSibling).toHaveTextContent('37');
  expect(screen.getByRole('heading', { name: galaxiesText.blocks.howto })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: galaxiesText.blocks.byTier })).toBeInTheDocument();
});

// Beta 1.2, M2: the other phenomena of a phenomenon's page are of its own section; their tiles do not repeat its name.
test('los demás fenómenos de una ficha no repiten el nombre de su sección', async () => {
  open('/codice/galaxias/fenomeno-supernova', { catalog: album(['supernova']) });
  const block = (await screen.findByRole('heading', { name: galaxiesText.siblings.phenomenon })).closest('section')!;
  const minis = [...block.querySelectorAll('.cx-mini')];
  expect(minis.length).toBeGreaterThan(3);
  for (const m of minis) expect(m.querySelector('small')).toBeNull();
});

test('el Códice se abre aunque el Catálogo no conteste, con los fenómenos cerrados', async () => {
  open('/codice/galaxias', { catalog: 'fail' });
  expect(await screen.findByRole('heading', { name: 'Galaxias y reliquias' })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /Se abre al conseguir una galaxia con/ }).length).toBeGreaterThan(0);
});

test('un fenómeno ya encontrado no sale como nuevo aunque el Catálogo conteste tarde', async () => {
  let answer: (r: Response) => void = () => {};
  const late = new Promise<Response>((r) => (answer = r));
  mockApi({ 'GET /galaxy/api/codex': () => jsonResponse(200, fresh), 'GET /galaxy/api/catalog': (() => late) as unknown as () => Response });
  renderAt('/codice/galaxias', routes);
  expect(await screen.findByRole('heading', { name: 'Galaxias y reliquias' })).toBeInTheDocument();
  // The Códice is shown while the album is on its way, and nothing of Galaxias is noted yet (the rest is).
  const before = Object.keys(JSON.parse(localStorage.getItem('galaxy.codex.seen') ?? '{}') as object);
  expect(before.length).toBeGreaterThan(0);
  expect(before.filter((k) => k.includes('galax'))).toEqual([]);
  answer(jsonResponse(200, album(['supernova'])));
  expect(await screen.findByRole('link', { name: /Supernova/ })).toBeInTheDocument();
  await waitFor(() => expect(localStorage.getItem('galaxy.codex.seen')).toContain('galaxy-phenomenon-supernova'));
  const marks = JSON.parse(localStorage.getItem('galaxy.codex.seen')!) as Record<string, { read: boolean }>;
  expect(marks['galaxy-phenomenon-supernova']).toEqual({ at: 0, read: true });
});

test('un suceso abierto enseña su botín por capa, cuándo y dónde sale y cómo afrontarlo', async () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.events.wreck.coins = 40;
  open('/codice/sucesos/nave-abandonada', { content: live, catalog: album([]), progress: { ...fresh, runs: 12, sectors: { 'frost-rings': { maxSeconds: 300, bossKills: 0 } } } });
  expect(await screen.findByRole('heading', { name: 'Nave abandonada' })).toBeInTheDocument();
  const loot = screen.getByRole('heading', { name: eventsText.blocks.loot }).closest('section')!;
  expect(within(loot).getByText('Capa 1').parentElement).toHaveTextContent('40');
  // Each amount says its resource to a screen reader («40 monedas»), not only its icon.
  expect(within(loot).getByText(copy.gifts.amount.coins(40))).toBeInTheDocument();
  const when = screen.getByRole('heading', { name: eventsText.blocks.when }).closest('section')!;
  expect(within(when).getByText(eventsText.where.everywhere)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: t.blocks.fight })).toBeInTheDocument();
  // PERKINS's line, without his name in front.
  expect(screen.getByText(/^«Una nave abandonada/)).toBeInTheDocument();
});

test('un suceso cerrado dice cuántas incursiones faltan y nada más', async () => {
  open('/codice/sucesos/pozo-de-gravedad', { catalog: album([]), progress: { ...fresh, runs: 2 } });
  expect(await screen.findByText(eventsText.hints.runs(7))).toBeInTheDocument();
  expect(screen.getByText('Incursiones 2 de 7')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: t.blocks.sheet })).toBeNull();
});
