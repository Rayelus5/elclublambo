import type { CodexProgress } from '@galaxy/shared';
import { type Content, DEFAULT_CONTENT } from '@galaxy/sim';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CodexScreen } from '../src/codex/CodexScreen';
import { copy } from '../src/copy/es';
import { jsonResponse, mockApi, renderAt } from './render';

// The Códice as a wiki (GDD §15; 1.1 plan C1; DESIGN_SYSTEM §8 septvicies): a home, a page per section and per record,
// each by its address. Records open by playing; a locked one says how it opens and never shows a number. The numbers of
// an open one come from the published content.

const t = copy.codex;
const fresh: CodexProgress = { sectors: {}, bossKills: 0, maxDepth: 0, level: 1 };
const nebula = { 'outer-nebula': { maxSeconds: 400, bossKills: 1, maxBossKills: 1 } };
const routes = { '/codice': <CodexScreen />, '/codice/:seccion': <CodexScreen />, '/codice/:seccion/:id': <CodexScreen /> };
const fmt = (n: number) => new Intl.NumberFormat('es-ES').format(n);

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

/** The cards of the grid on screen (each in its list item). */
const cardsOf = () => screen.getAllByRole('listitem').map((li) => li.firstElementChild as HTMLElement);

function open(path: string, progress: CodexProgress = fresh, content?: Content) {
  mockApi({
    'GET /galaxy/api/codex': () => jsonResponse(200, progress),
    ...(content ? { 'GET /galaxy/api/content': () => jsonResponse(200, { version: 9, content }) } : {}),
  });
  return renderAt(path, routes);
}

test('la portada enseña las secciones con su progreso y lo próximo por descifrar', async () => {
  open('/codice', { ...fresh, level: 1, sectors: { 'outer-nebula': { maxSeconds: 30, bossKills: 0 } } });
  expect(await screen.findByRole('heading', { name: t.yours })).toBeInTheDocument();
  const sections = within(screen.getByRole('navigation', { name: t.nav }));
  for (const name of ['Crónica', 'Sectores', 'Núcleos', 'Bestiario', 'Fragmentos']) expect(sections.getByRole('link', { name: new RegExp(`^${name}`) })).toBeInTheDocument();
  // «Lo próximo»: the Crónica's next record (level 2) and the Núcleo of the sector played, with how far you are.
  expect(screen.getByText('Nivel 1 de 2')).toBeInTheDocument();
  expect(screen.getAllByText(/^Mejor 0:30 de/).length).toBeGreaterThan(0);
  // Nothing opened since the first visit yet.
  expect(screen.getByText(t.recentEmpty)).toBeInTheDocument();
  // The season's chapter, still locked: how it opens.
  expect(screen.getByRole('heading', { name: t.chapterLocked })).toBeInTheDocument();
});

test('una sección enseña lo abierto por su nombre y lo cerrado con cómo se abre, sin abrirlo', async () => {
  open('/codice/cronica');
  expect(await screen.findByRole('heading', { name: 'Crónica' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Premisa/ })).toHaveAttribute('href', '/codice/cronica/registro-1');
  const locked = cardsOf().filter((el) => el.getAttribute('aria-disabled') === 'true');
  expect(locked.length).toBeGreaterThan(0);
  expect(locked[0]).toHaveTextContent(t.locked);
  expect(locked[0]).toHaveTextContent(/Se abre con el nivel 2 de cuenta/);
  await userEvent.click(locked[0]!);
  expect(screen.getByRole('heading', { name: 'Crónica' })).toBeInTheDocument();
});

test('un registro se abre por su dirección, dice adónde vuelve y enseña su ficha del contenido publicado', async () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.bosses.find((b) => b.id === 'hive')!.hp = 12_345;
  open('/codice/nucleos/hive', { ...fresh, sectors: nebula }, live);
  expect(await screen.findByRole('heading', { name: 'La Colmena Rota' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Volver a Núcleos' })).toHaveAttribute('href', '/codice/nucleos');
  // The bar's way out still goes to the station.
  expect(screen.getByRole('link', { name: 'Volver a la estación' })).toBeInTheDocument();
  expect(await screen.findByText(fmt(12_345))).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: t.blocks.sheet })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: t.blocks.phases })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: t.blocks.fight })).toBeInTheDocument();
  // PERKINS's line, and the list beside the page.
  expect(screen.getByRole('complementary', { name: 'Núcleos' })).toBeInTheDocument();
});

test('un registro cerrado dice cómo se abre y no enseña ni un número de su ficha', async () => {
  const live = structuredClone(DEFAULT_CONTENT);
  const hive = live.bosses.find((b) => b.id === 'hive')!;
  hive.hp = 12_345;
  hive.damage = 678;
  open('/codice/nucleos/hive', { ...fresh, sectors: { 'outer-nebula': { maxSeconds: 30, bossKills: 0 } } }, live);
  expect(await screen.findByRole('heading', { name: t.locked })).toBeInTheDocument();
  expect(screen.getByText('Se abre al purgar el Núcleo de Nebulosa Exterior')).toBeInTheDocument();
  // Give the published content its time: it must still say nothing.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
  const page = screen.getByRole('article');
  expect(page).not.toHaveTextContent(fmt(12_345));
  expect(page).not.toHaveTextContent('678');
  expect(page).not.toHaveTextContent('La Colmena Rota');
  expect(screen.queryByRole('heading', { name: t.blocks.sheet })).toBeNull();
  expect(screen.queryByRole('heading', { name: t.blocks.phases })).toBeNull();
});

// The content editor, P1 (2026-11-16): the Códice tells what is published, not what the web was built with — a sector
// renamed from the admin panel reads with its new name.
test('el Códice usa el contenido publicado', async () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.sectors[0]!.name = 'Nebulosa Renombrada';
  open('/codice/sectores', { ...fresh, sectors: { [live.sectors[0]!.id]: { maxSeconds: 30, bossKills: 0 } } }, live);
  expect(await screen.findByRole('link', { name: /Nebulosa Renombrada/ })).toBeInTheDocument();
});

test('un sector abierto no nombra los Núcleos que aún no has visto: solo el suyo, que ya sale en la sala', async () => {
  const name = (id: string) => DEFAULT_CONTENT.bosses.find((b) => b.id === id)!.name;
  const nebula = DEFAULT_CONTENT.sectors.find((s) => s.id === 'outer-nebula')!;
  const deep = nebula.deepBoss!.cycle?.[0] ?? nebula.deepBoss!.boss;
  open('/codice/sectores/outer-nebula', { ...fresh, sectors: { 'outer-nebula': { maxSeconds: 30, bossKills: 0 } } });
  expect(await screen.findByRole('heading', { name: nebula.name })).toBeInTheDocument();
  const page = screen.getByRole('article');
  expect(page).toHaveTextContent(name('hive'));
  for (const id of ['hive-swarm', 'hive-queen', deep]) expect(page).not.toHaveTextContent(name(id));
  expect(page).toHaveTextContent(t.whereLocked([name('hive')], 2));
});

test('al cargar en frío, un registro que solo existe en lo publicado no se pierde: espera al contenido', async () => {
  const live = structuredClone(DEFAULT_CONTENT);
  live.sectors.push({ ...structuredClone(live.sectors[0]!), id: 'sector-nuevo', name: 'Sector Nuevo', season: false });
  // The published content answers after the progress, as on a reload with nothing cached.
  const late = () => new Promise<Response>((r) => setTimeout(() => r(jsonResponse(200, { version: 9, content: live })), 600));
  mockApi({
    'GET /galaxy/api/codex': () => jsonResponse(200, { ...fresh, sectors: { 'sector-nuevo': { maxSeconds: 30, bossKills: 0 } } }),
    'GET /galaxy/api/content': late as unknown as () => Response,
  });
  renderAt('/codice/sectores/sector-nuevo', routes);
  // Its own page (with its way back to the section), not the section it would have been sent to.
  expect(await screen.findByRole('link', { name: 'Volver a Sectores' }, { timeout: 3000 })).toBeInTheDocument();
  expect(within(screen.getByRole('article')).getByRole('heading', { name: 'Sector Nuevo' })).toBeInTheDocument();
});

test('la búsqueda solo encuentra lo que has descifrado', async () => {
  open('/codice');
  const box = await screen.findByRole('searchbox', { name: t.searchLabel });
  await userEvent.type(box, 'Ivet');
  expect(await screen.findByText(t.resultsEmpty)).toBeInTheDocument();
  await userEvent.clear(box);
  await userEvent.type(box, 'premisa');
  const hit = await screen.findByRole('link', { name: /Premisa/ });
  await userEvent.click(hit);
  // From a result, «Volver» goes back to the results.
  expect(await screen.findByRole('link', { name: t.backResults })).toHaveAttribute('href', '/codice?q=premisa');
});

test('los filtros de una sección dejan solo lo suyo', async () => {
  open('/codice/nucleos');
  const chips = within(await screen.findByRole('toolbar', { name: t.filter }));
  expect(cardsOf()).toHaveLength(18);
  await userEvent.click(chips.getByRole('button', { name: /Abisales/ }));
  expect(cardsOf()).toHaveLength(3);
  expect(chips.getByRole('button', { name: /Abisales/ })).toHaveAttribute('aria-pressed', 'true');
});

test('las flechas pasan de tarjeta y Esc sube un nivel', async () => {
  open('/codice/cronica');
  await screen.findAllByRole('listitem');
  const cards = cardsOf();
  cards[0]!.focus();
  fireEvent.keyDown(cards[0]!, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(cards[1]);
  fireEvent.keyDown(cards[1]!, { key: 'End' });
  expect(document.activeElement).toBe(cards.at(-1));
  fireEvent.keyDown(cards.at(-1)!, { key: 'Escape' });
  expect(await screen.findByRole('heading', { name: t.yours })).toBeInTheDocument();
});

test('en una ficha las flechas pasan al registro siguiente y Esc vuelve a su sección', async () => {
  open('/codice/cronica/registro-1');
  const page = await screen.findByRole('article');
  expect(screen.getByRole('heading', { name: 'Premisa' })).toBeInTheDocument();
  fireEvent.keyDown(page, { key: 'ArrowRight' });
  expect(await screen.findByRole('heading', { name: 'PERKINS' })).toBeInTheDocument();
  expect(screen.getByText(/Crónica/, { selector: '.cx-pos' })).toHaveTextContent('2 de 3');
  fireEvent.keyDown(screen.getByRole('article'), { key: 'Escape' });
  expect(await screen.findByRole('heading', { name: 'Crónica' })).toBeInTheDocument();
  expect(screen.queryByRole('article')).toBeNull();
});

test('lo que se abre después de la primera visita sale como nuevo y en «Desbloqueado hace poco»', async () => {
  // The first visit saw level 1's records; now the account is level 2.
  localStorage.setItem('galaxy.codex.seen', JSON.stringify({ 'chronicle-0': { at: 0, read: true }, 'chronicle-1': { at: 0, read: true }, 'chronicle-2': { at: 0, read: true } }));
  open('/codice', { ...fresh, level: 2 });
  const recent = await screen.findByRole('heading', { name: t.recent });
  const block = recent.closest('section')!;
  expect(within(block).getByRole('link', { name: /El primer silencio/ })).toHaveTextContent(t.today);
  const nav = within(screen.getByRole('navigation', { name: t.nav }));
  expect(within(nav.getByRole('link', { name: /^Crónica/ })).getByRole('img', { name: t.newDot })).toBeInTheDocument();
  const marks = JSON.parse(localStorage.getItem('galaxy.codex.seen')!) as Record<string, { at: number; read: boolean }>;
  expect(marks['chronicle-3']?.read).toBe(false);
});

// Beta 1.2, M2: the record kept its «Nuevo» only until something rebuilt the records (the published content arriving,
// the hangar answering): the badge dropped while you were still reading.
test('un registro nuevo sigue siendo nuevo mientras lo lees aunque llegue el contenido publicado, y deja de serlo al salir', async () => {
  localStorage.setItem('galaxy.codex.seen', JSON.stringify({ 'chronicle-0': { at: 0, read: true }, 'chronicle-1': { at: 0, read: true }, 'chronicle-2': { at: 0, read: true } }));
  const late = () => new Promise<Response>((r) => setTimeout(() => r(jsonResponse(200, { version: 9, content: structuredClone(DEFAULT_CONTENT) })), 150));
  mockApi({
    'GET /galaxy/api/codex': () => jsonResponse(200, { ...fresh, level: 2 }),
    'GET /galaxy/api/content': late as unknown as () => Response,
  });
  renderAt('/codice/cronica/registro-4', routes);
  const page = await screen.findByRole('article');
  expect(within(page).getByText(t.isNew)).toBeInTheDocument();
  // The published content arrives while the page is open: the records are built again.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 400));
  });
  expect(within(screen.getByRole('article')).getByText(t.isNew)).toBeInTheDocument();
  const marks = () => JSON.parse(localStorage.getItem('galaxy.codex.seen')!) as Record<string, { at: number; read: boolean }>;
  expect(marks()['chronicle-3']?.read).toBe(false);
  // Leaving the page reads it.
  fireEvent.keyDown(screen.getByRole('article'), { key: 'Escape' });
  expect(await screen.findByRole('heading', { name: 'Crónica' })).toBeInTheDocument();
  expect(marks()['chronicle-3']?.read).toBe(true);
});

test('una dirección que no existe lleva a su sección o a la portada', async () => {
  open('/codice/nucleos/no-existe');
  expect(await screen.findByRole('heading', { name: 'Núcleos' })).toBeInTheDocument();
  expect(screen.queryByRole('article')).toBeNull();
});

test('la portada enseña el capítulo de la temporada cuando está abierto', async () => {
  open('/codice', { ...fresh, sectors: { 'signal-rift': { maxSeconds: 400, bossKills: 1 } }, seasons: [{ id: 'season-1', name: 'Temporada 1', startsAt: '2026-11-10T00:00:00.000Z', current: true, played: true }] });
  const read = await screen.findByRole('link', { name: t.chapterRead });
  expect(read).toHaveAttribute('href', '/codice/cronica/temporada-1');
  await userEvent.click(read);
  expect(await screen.findByText(/La Señal está en braille/)).toBeInTheDocument();
});
