import type { CollectionPage, FinishRunRequest, RunResult, RunStart } from '@galaxy/shared';
import { activeSets, DEFAULT_CONTENT, describeRelic } from '@galaxy/sim';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { clearPending, loadPending, savePending } from '../src/api/pending-run';
import type { ArenaDebug, RunEnd } from '../src/arena/ArenaScreen';
import { copy } from '../src/copy/es';
import { HangarScreen } from '../src/hangar/HangarScreen';
import { relicInput } from '../src/hangar/relic-sheet';
import userEvent from '@testing-library/user-event';
import { pickOption } from './pick';
import { jsonResponse, locationOf, mockApi, renderAt } from './render';

// The hangar (GDD §5.1, §8.4, §11.3 bis): sector, probe, relic slots and the daily yield before launching; and a run
// whose result never reached the server is sent again with the same key (Review Focus 2).

// The arena is replaced by a stub that keeps its props (to end a run by hand) and can fail like a chunk that did not load.
const arena = vi.hoisted(() => ({ props: null as null | { onEnd: (e: RunEnd) => void; onSave?: (e: RunEnd) => void; debug?: ArenaDebug; run?: RunStart }, fail: false }));
vi.mock('../src/arena/ArenaScreen', () => {
  const Stub = (p: { onEnd: (e: RunEnd) => void; onSave?: (e: RunEnd) => void; debug?: ArenaDebug; run?: RunStart }) => {
    if (arena.fail) throw new Error('Failed to fetch dynamically imported module');
    arena.props = p;
    return <div data-testid="arena" />;
  };
  return { ArenaScreen: Stub, default: Stub };
});

import { galaxy, SECTORS, view } from './hangar-fixtures';

const result: RunResult = {
  id: 'r1',
  outcome: 'extracted',
  ticks: 6 * 3600,
  depth: 1,
  kills: 640,
  level: 15,
  payout: { coins: 40, dust: 12, signals: 1, material: 28 },
  breakdown: { layers: [{ layer: 1, coins: 40, dust: 12, multiplier: 1 }], share: 1, daily: [{ seconds: 360, multiplier: 1 }] },
  wallet: { coins: 140, dust: 12, signal: 11 },
  progress: { xp: 0, level: 1, levelUp: false, points: 0 },
};

const body: FinishRunRequest = { outcome: 'extracted', ticks: 21600, depth: 1, kills: 640, bossKills: 1, level: 15, loot: [{ coins: 40, dust: 12 }], hash: '0123456789abcdef', inputs: 'AQEA' };

beforeEach(() => {
  localStorage.clear();
  arena.props = null;
  arena.fail = false;
});

test('el Hangar muestra el sector, la sonda, 2 ranuras abiertas, la siguiente con su hito y 3 cerradas, y el premio del día', async () => {
  mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view()) });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  expect(await screen.findByRole('heading', { name: 'Nebulosa Exterior' })).toBeInTheDocument();
  expect(screen.getByText('La Colmena Rota')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Lumen' })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: copy.hangar.chooseRelic })).toHaveLength(2);
  // Slot 3 shows what opens it (M4c-1); the other three stay closed.
  expect(screen.getByRole('group', { name: copy.hangar.slot(3) })).toBeInTheDocument();
  expect(screen.getAllByText(copy.hangar.lockedSlot)).toHaveLength(3);
  expect(screen.getByRole('button', { name: new RegExp(copy.hangar.dailyFull('3 h 0 min')) })).toHaveTextContent(copy.today.button);
  expect(screen.getByRole('button', { name: copy.hangar.launch })).toBeEnabled();
});

test('elegir una reliquia abre su ficha con lo que hace; «Equipar» la equipa y también se puede quitar', async () => {
  const page: CollectionPage = { items: [galaxy(), galaxy({ id: 'g2', name: 'Orvel', tier: 'common', equipped: false })], counts: { common: 1, uncommon: 0, rare: 0, epic: 0, legendary: 1, mythic: 0 }, fusion: { count: 5, dust: [20, 50, 120, 300] } };
  const fetch = mockApi({
    'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
    'GET /galaxy/api/galaxies?sort=rarity&limit=30': () => jsonResponse(200, page),
    'PUT /galaxy/api/hangar/loadout': (b) => {
      const relics = (b as { relics: (string | null)[] }).relics;
      return jsonResponse(200, view({ loadout: relics.map((id) => (id === 'g1' ? { ...galaxy(), equipped: true } : null)) }));
    },
  });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  fireEvent.click((await screen.findAllByRole('button', { name: copy.hangar.chooseRelic }))[0]!);
  const picker = await screen.findByRole('dialog', { name: copy.hangar.pickerTitle });
  fireEvent.click(await within(picker).findByRole('button', { name: copy.hangar.sheet.open('Kathra') }));
  // Nothing is saved yet: the sheet says what it does first.
  const sheet = await screen.findByRole('dialog', { name: copy.hangar.sheet.title('Kathra') });
  expect(fetch.mock.calls.some(([url, init]) => url === '/galaxy/api/hangar/loadout' && init?.method === 'PUT')).toBe(false);
  expect(within(sheet).getByText(copy.hangar.families.blades)).toBeInTheDocument();
  expect(within(sheet).getByText(copy.hangar.phenomena.pulsar)).toBeInTheDocument();
  expect(within(sheet).getByText(copy.hangar.sheet.intoSlot(1))).toBeInTheDocument();
  fireEvent.click(within(sheet).getByRole('button', { name: copy.hangar.sheet.equip }));
  const slot = await screen.findByRole('group', { name: copy.hangar.slot(1) });
  expect(slot).toHaveTextContent('Kathra');
  expect(slot).toHaveTextContent(copy.hangar.families.blades);
  expect(slot).toHaveTextContent(copy.hangar.elements.burn);
  expect(slot).toHaveTextContent(copy.hangar.phenomena.pulsar);
  const put = fetch.mock.calls.find(([url, init]) => url === '/galaxy/api/hangar/loadout' && init?.method === 'PUT')!;
  expect(JSON.parse(String(put[1]!.body))).toEqual({ relics: ['g1', null] });
  fireEvent.click(within(slot).getByRole('button', { name: copy.hangar.unequip('Kathra') }));
  await waitFor(() => expect(screen.getAllByRole('button', { name: copy.hangar.chooseRelic })).toHaveLength(2));
});

describe('el selector de sectores', () => {
  test('muestra los 5: el elegido marcado, los cerrados con lo que los abre, y la temporada abierta', async () => {
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view()) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    const picker = await screen.findByRole('list', { name: copy.hangar.sectorPicker });
    expect(within(picker).getAllByRole('listitem')).toHaveLength(5);
    expect(within(picker).getByRole('button', { name: 'Nebulosa Exterior' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(picker).queryByRole('button', { name: 'Anillos de Escarcha' })).toBeNull();
    expect(within(picker).getByText(copy.hangar.sectorUnlock.bossKills(1, 'La Colmena Rota', 'Nebulosa Exterior'))).toBeInTheDocument();
    expect(within(picker).getByText(copy.hangar.sectorUnlock.bossKills(1, 'La Madre Glaciar', 'Anillos de Escarcha'))).toBeInTheDocument();
    const frost = within(picker).getByRole('progressbar', { name: 'Anillos de Escarcha' });
    expect(frost).toHaveAttribute('aria-valuenow', '0');
    expect(frost).toHaveAttribute('aria-valuemax', '1');
    const rift = within(picker).getByRole('button', { name: 'Fisura de la Señal' });
    expect(rift).toHaveAttribute('aria-pressed', 'false');
    expect(rift).toHaveTextContent(copy.hangar.seasonBadge);
    expect(screen.queryByText('Más sectores en desarrollo')).toBeNull();
  });

  test('elegir otro abierto lo envía y lo muestra, con su insignia de temporada, y Lanzar sale con él', async () => {
    const fetch = mockApi({
      'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
      'PUT /galaxy/api/hangar/sector': (b) => jsonResponse(200, view({ sector: (b as { sector: string }).sector })),
      'POST /galaxy/api/runs': () => jsonResponse(200, { ...started, sector: 'signal-rift' }),
    });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    const picker = await screen.findByRole('list', { name: copy.hangar.sectorPicker });
    fireEvent.click(within(picker).getByRole('button', { name: 'Fisura de la Señal' }));
    expect(await screen.findByRole('heading', { name: 'Fisura de la Señal' })).toBeInTheDocument();
    expect(within(picker).getByRole('button', { name: 'Fisura de la Señal' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('La Señal')).toBeInTheDocument();
    const put = fetch.mock.calls.find(([url, init]) => url === '/galaxy/api/hangar/sector' && init?.method === 'PUT')!;
    expect(JSON.parse(String(put[1]!.body))).toEqual({ sector: 'signal-rift' });
    fireEvent.click(screen.getByRole('button', { name: copy.hangar.launch }));
    await screen.findByTestId('arena');
    const run = fetch.mock.calls.find(([url]) => url === '/galaxy/api/runs')!;
    expect(JSON.parse(String(run[1]!.body)).sector).toBe('signal-rift');
  });

  test('si el servidor no lo deja elegir lo dice y sigue el de antes', async () => {
    mockApi({
      'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
      'PUT /galaxy/api/hangar/sector': () => jsonResponse(409, { error: 'sector_locked' }),
    });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    const picker = await screen.findByRole('list', { name: copy.hangar.sectorPicker });
    fireEvent.click(within(picker).getByRole('button', { name: 'Fisura de la Señal' }));
    expect(await screen.findByText(copy.errors.sector_locked)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Nebulosa Exterior' })).toBeInTheDocument();
  });

  // 2026-11-16: the season sector also asks for runs in any sector, and every sector says what it pays.
  test('la Fisura cerrada por incursiones dice cuántas hacen falta, con su progreso', async () => {
    const sectors = SECTORS.map((x) => (x.id === 'signal-rift' ? { ...x, unlocked: false, condition: { sector: null, stat: 'runs' as const, value: 15 }, progress: 4 / 15 } : x));
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view({ sectors })) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    const picker = await screen.findByRole('list', { name: copy.hangar.sectorPicker });
    expect(within(picker).queryByRole('button', { name: 'Fisura de la Señal' })).toBeNull();
    expect(within(picker).getByText('Juega 15 incursiones')).toBeInTheDocument();
  });

  test('el sector elegido y cada sector abierto dicen lo que pagan', async () => {
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view()) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    const title = await screen.findByTitle(copy.hangar.sectorPayTitle(0.8));
    expect(title).toHaveTextContent('×0,8');
    const picker = screen.getByRole('list', { name: copy.hangar.sectorPicker });
    expect(within(picker).getByRole('button', { name: 'Nebulosa Exterior' })).toHaveTextContent('×0,8');
  });

  test('con la temporada cerrada, la Fisura dice «Fuera de temporada» y no se elige', async () => {
    const sectors = SECTORS.map((x) => (x.id === 'signal-rift' ? { ...x, unlocked: false, progress: 0 } : x));
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view({ sectors })) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    const picker = await screen.findByRole('list', { name: copy.hangar.sectorPicker });
    expect(within(picker).queryByRole('button', { name: 'Fisura de la Señal' })).toBeNull();
    expect(within(picker).getByText(copy.hangar.offSeason)).toBeInTheDocument();
  });
});


test('lanzar pide la partida y abre la arena', async () => {
  mockApi({
    'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
    'POST /galaxy/api/runs': () => jsonResponse(200, { id: 'r1', seed: '1', sector: 'outer-nebula', probe: 'lumen', relics: [], content: DEFAULT_CONTENT, contentVersion: 0, startedAt: '2026-11-07T10:00:00Z' }),
  });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  fireEvent.click(await screen.findByRole('button', { name: copy.hangar.launch }));
  expect(await screen.findByTestId('arena')).toBeInTheDocument();
});

test('una partida pendiente se reenvía al entrar con la misma clave y se borra al recibir el resultado', async () => {
  savePending({ runId: 'r1', key: 'k-12345678', body });
  const fetch = mockApi({
    'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
    'POST /galaxy/api/runs/r1/finish': () => jsonResponse(200, result),
  });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  expect(await screen.findByRole('heading', { name: copy.results.extracted })).toBeInTheDocument();
  const sent = fetch.mock.calls.find(([url]) => url === '/galaxy/api/runs/r1/finish')!;
  expect((sent[1]!.headers as Record<string, string>)['idempotency-key']).toBe('k-12345678');
  expect(JSON.parse(String(sent[1]!.body))).toEqual(body);
  expect(loadPending()).toBeNull();
});

test('si el final no llega (error del servidor), se conserva y se ofrece Reintentar con la misma clave', async () => {
  savePending({ runId: 'r1', key: 'k-12345678', body });
  let fail = true;
  const fetch = mockApi({
    'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
    'POST /galaxy/api/runs/r1/finish': () => (fail ? jsonResponse(500, { error: 'internal' }) : jsonResponse(200, result)),
  });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  const retry = await screen.findByRole('button', { name: copy.results.retry });
  expect(loadPending()).toMatchObject({ runId: 'r1', key: 'k-12345678' });
  fail = false;
  fireEvent.click(retry);
  expect(await screen.findByRole('heading', { name: copy.results.extracted })).toBeInTheDocument();
  const keys = fetch.mock.calls.filter(([url]) => url === '/galaxy/api/runs/r1/finish').map(([, init]) => (init!.headers as Record<string, string>)['idempotency-key']);
  expect(keys).toEqual(['k-12345678', 'k-12345678']);
  clearPending();
});

test('con las incursiones cerradas no se puede lanzar y se dice por qué', async () => {
  mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view({ runsEnabled: false })) });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  expect(await screen.findByRole('button', { name: copy.hangar.launch })).toBeDisabled();
  expect(screen.getByText(copy.errors.runs_disabled)).toBeInTheDocument();
});

const started = { id: 'r1', seed: '1', sector: 'outer-nebula', probe: 'lumen', relics: [], content: DEFAULT_CONTENT, contentVersion: 0, startedAt: '2026-11-07T10:00:00Z' };
const end: RunEnd = {
  outcome: 'died',
  summary: { ticks: 21600, outcome: 'dead', depth: 1, kills: 640, bossKills: 0, level: 15, loot: [{ coins: 40.6, dust: 12.2, components: 0, signals: 0 }], hash: '0123456789abcdef', death: { by: 'core', source: 'hive', tick: 21000 } },
  inputs: 'AQEA',
};

test('el resultado se guarda en cuanto acaba la partida y luego se envía con esa misma clave', async () => {
  const fetch = mockApi({
    'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
    'POST /galaxy/api/runs': () => jsonResponse(200, started),
    'POST /galaxy/api/runs/r1/finish': () => jsonResponse(200, { ...result, outcome: 'died' }),
  });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  fireEvent.click(await screen.findByRole('button', { name: copy.hangar.launch }));
  await screen.findByTestId('arena');
  act(() => arena.props!.onSave!(end));
  const kept = loadPending();
  // Beta 1.2: what took the probe goes with it.
  expect(kept).toMatchObject({ runId: 'r1', body: { outcome: 'died', loot: [{ coins: 40, dust: 12 }], death: { by: 'core', source: 'hive', tick: 21000 } } });
  act(() => arena.props!.onEnd(end));
  expect(await screen.findByRole('heading', { name: copy.results.died })).toBeInTheDocument();
  const keys = fetch.mock.calls.filter(([url]) => url === '/galaxy/api/runs/r1/finish').map(([, init]) => (init!.headers as Record<string, string>)['idempotency-key']);
  expect(keys).toEqual([kept!.key]);
});

// The admin debug mode (2026-11-15): only an admin with TOTP gets it, never in the tutorial's run; a test run's finish
// says so, also when it is kept to resend after a reload.
describe('modo depuración', () => {
  const me = (roles: string[], mfa: boolean) => () => jsonResponse(200, { id: 'a1', username: 'admin', roles, mfa });

  test('solo un admin con doble factor lo recibe', async () => {
    for (const [roles, mfa, gets] of [
      [['admin'], true, true],
      [['admin'], false, false],
      [['moderator'], true, false],
      [[], false, false],
    ] as const) {
      arena.props = null;
      mockApi({ 'GET /galaxy/api/auth/me': me([...roles], mfa), 'GET /galaxy/api/hangar': () => jsonResponse(200, view()), 'POST /galaxy/api/runs': () => jsonResponse(200, started) });
      const { unmount } = renderAt('/incursion', { '/incursion': <HangarScreen /> });
      await waitFor(() => expect(screen.getByRole('button', { name: copy.hangar.launch })).toBeEnabled());
      await act(async () => {
        await Promise.resolve();
      });
      fireEvent.click(screen.getByRole('button', { name: copy.hangar.launch }));
      await screen.findByTestId('arena');
      expect(Boolean(arena.props!.debug)).toBe(gets);
      unmount();
    }
  });

  test('marcar la incursión de prueba llama al servidor', async () => {
    const fetch = mockApi({
      'GET /galaxy/api/auth/me': me(['admin'], true),
      'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
      'POST /galaxy/api/runs': () => jsonResponse(200, started),
      'POST /galaxy/api/runs/r1/test': () => jsonResponse(200, { id: 'r1', test: true }),
    });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    await waitFor(() => expect(screen.getByRole('button', { name: copy.hangar.launch })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: copy.hangar.launch }));
    await screen.findByTestId('arena');
    await waitFor(() => expect(arena.props!.debug).toBeTruthy());
    await act(() => arena.props!.debug!.markTest());
    expect(fetch.mock.calls.some(([url, init]) => url === '/galaxy/api/runs/r1/test' && init?.method === 'POST')).toBe(true);
  });

  test('keep guarda test', async () => {
    const fetch = mockApi({
      'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
      'POST /galaxy/api/runs': () => jsonResponse(200, started),
      'POST /galaxy/api/runs/r1/finish': () => jsonResponse(200, { ...result, outcome: 'died', test: true }),
    });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    fireEvent.click(await screen.findByRole('button', { name: copy.hangar.launch }));
    await screen.findByTestId('arena');
    act(() => arena.props!.onSave!({ ...end, test: true }));
    expect(loadPending()?.body.test).toBe(true);
    act(() => arena.props!.onEnd({ ...end, test: true }));
    await screen.findByText(copy.results.test);
    const sent = fetch.mock.calls.find(([url]) => url === '/galaxy/api/runs/r1/finish')!;
    expect(JSON.parse(String(sent[1]!.body))).toMatchObject({ test: true });
  });
});

// «Probar en incursión» (the content editor, 2026-11-16, P2): an admin plays a server-side config draft in a test run,
// unpublished. The hangar is opened with ?borrador=<id>; the draft's sectors and probes (new ones too) are picked in its
// notice, and the server plays the draft over what is live.
describe('borrador de contenido', () => {
  const adminMe = () => jsonResponse(200, { id: 'a1', username: 'admin', roles: ['admin'], mfa: true });
  const playerMe = () => jsonResponse(200, { id: 'p1', username: 'jugador', roles: [], mfa: false });
  const draftSector = { ...DEFAULT_CONTENT.sectors[0]!, id: 'draft-sector', name: 'Sector del borrador' };
  const draftView = () =>
    jsonResponse(200, {
      id: 'd1',
      title: 'Sector nuevo',
      status: 'open',
      revision: 3,
      fields: [{ key: 'content', field: 'sectors' }],
      createdBy: 'admin',
      updatedBy: 'admin',
      createdAt: '2026-11-16T10:00:00.000Z',
      updatedAt: '2026-11-16T10:00:00.000Z',
      stale: false,
      data: { content: { sectors: [...DEFAULT_CONTENT.sectors, draftSector] } },
      baseVersions: { content: 12 },
      publishedVersions: null,
    });
  const ready = async () => waitFor(() => expect(screen.getByRole('button', { name: copy.hangar.launch })).toBeEnabled());

  test('un admin con un borrador ve su aviso con el título, y «Dejar de probar» lo quita', async () => {
    mockApi({ 'GET /galaxy/api/auth/me': adminMe, 'GET /galaxy/api/hangar': () => jsonResponse(200, view()), 'GET /galaxy/api/admin/config-drafts/d1': draftView });
    renderAt('/incursion?borrador=d1', { '/incursion': <HangarScreen /> });
    const notice = await screen.findByRole('status', { name: copy.hangar.draft.notice });
    // Inside the launch dock, over the button: never a column of its own in the lobby's foot (review, 2026-11-15).
    expect(notice.closest('.lobby-dock')).not.toBeNull();
    expect(await within(notice).findByText('Sector nuevo')).toBeInTheDocument();
    fireEvent.click(within(notice).getByRole('button', { name: copy.hangar.draft.stop }));
    await waitFor(() => expect(screen.queryByRole('status', { name: copy.hangar.draft.notice })).toBeNull());
  });

  test('se elige un sector del borrador y el lanzamiento envía la prueba con el borrador', async () => {
    const fetch = mockApi({
      'GET /galaxy/api/auth/me': adminMe,
      'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
      'GET /galaxy/api/admin/config-drafts/d1': draftView,
      'POST /galaxy/api/runs': () => jsonResponse(200, started),
    });
    renderAt('/incursion?borrador=d1', { '/incursion': <HangarScreen /> });
    const notice = await screen.findByRole('status', { name: copy.hangar.draft.notice });
    await pickOption(userEvent.setup(), await within(notice).findByRole('combobox', { name: copy.hangar.draft.sector }), 'Sector del borrador');
    await ready();
    fireEvent.click(screen.getByRole('button', { name: copy.hangar.launch }));
    await screen.findByTestId('arena');
    const sent = fetch.mock.calls.find(([url, init]) => url === '/galaxy/api/runs' && init?.method === 'POST')!;
    expect(JSON.parse(String(sent[1]!.body))).toMatchObject({ test: true, draft: 'd1', sector: 'draft-sector' });
    expect(arena.props!.debug).toMatchObject({ test: true, draft: true });
  });

  // Beta 1.2 (SIM 1.24.0): the test run may play as another account level (the fauna has more life from level 5).
  test('el nivel de cuenta de prueba va con la prueba; vacío, la cuenta juega con el suyo', async () => {
    for (const [typed, sent] of [
      ['20', 20],
      ['', undefined],
    ] as const) {
      arena.props = null;
      const fetch = mockApi({
        'GET /galaxy/api/auth/me': adminMe,
        'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
        'GET /galaxy/api/admin/config-drafts/d1': draftView,
        'POST /galaxy/api/runs': () => jsonResponse(200, started),
      });
      const { unmount } = renderAt('/incursion?borrador=d1', { '/incursion': <HangarScreen /> });
      const notice = await screen.findByRole('status', { name: copy.hangar.draft.notice });
      const level = await within(notice).findByRole('spinbutton', { name: copy.hangar.draft.accountLevel });
      fireEvent.change(level, { target: { value: typed } });
      await ready();
      fireEvent.click(screen.getByRole('button', { name: copy.hangar.launch }));
      await screen.findByTestId('arena');
      const req = fetch.mock.calls.find(([url, init]) => url === '/galaxy/api/runs' && init?.method === 'POST')!;
      const body = JSON.parse(String(req[1]!.body)) as Record<string, unknown>;
      expect(body).toMatchObject({ test: true, draft: 'd1' });
      expect(body['accountLevel']).toBe(sent);
      unmount();
    }
  });

  test('un jugador con ?borrador juega normal: no hay aviso ni prueba', async () => {
    const fetch = mockApi({ 'GET /galaxy/api/auth/me': playerMe, 'GET /galaxy/api/hangar': () => jsonResponse(200, view()), 'POST /galaxy/api/runs': () => jsonResponse(200, started) });
    renderAt('/incursion?borrador=d1', { '/incursion': <HangarScreen /> });
    await ready();
    expect(screen.queryByRole('status', { name: copy.hangar.draft.notice })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: copy.hangar.launch }));
    await screen.findByTestId('arena');
    const sent = fetch.mock.calls.find(([url, init]) => url === '/galaxy/api/runs' && init?.method === 'POST')!;
    expect(JSON.parse(String(sent[1]!.body))).not.toHaveProperty('draft');
    expect(fetch.mock.calls.some(([url]) => String(url).includes('config-drafts'))).toBe(false);
  });
});

test.each([
  [401, 'unauthorized'],
  [403, 'forbidden'],
  [429, 'rate_limited'],
])('un %i al enviar el final no lo borra: se conserva y se ofrece Reintentar', async (status, error) => {
  savePending({ runId: 'r1', key: 'k-12345678', body });
  mockApi({
    'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
    'POST /galaxy/api/runs/r1/finish': () => jsonResponse(status, { error }),
  });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  expect(await screen.findByRole('button', { name: copy.results.retry })).toBeInTheDocument();
  expect(loadPending()).toMatchObject({ runId: 'r1', key: 'k-12345678' });
  clearPending();
});

test('si la arena no carga, se dice y se ofrece recargar en vez de dejar la pantalla en blanco', async () => {
  arena.fail = true;
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    mockApi({
      'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
      'POST /galaxy/api/runs': () => jsonResponse(200, started),
    });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    fireEvent.click(await screen.findByRole('button', { name: copy.hangar.launch }));
    expect(await screen.findByRole('alert')).toHaveTextContent(copy.hangar.arenaFailed);
    expect(screen.getByRole('button', { name: copy.hangar.reload })).toBeInTheDocument();
  } finally {
    quiet.mockRestore();
  }
});

describe('conjuntos de reliquias', () => {
  const traits = (over: Record<string, string>) => ({ galaxy_type: 'dwarf', arms: '0', size: 'medium', inclination: 'face_on', core: 'faint', star_density: 'normal', palette: 'monochrome', background: 'deep_void', phenomenon: 'none', ...over });
  /** The lobby with these relics, and their sets' window open. */
  const show = async (a: Record<string, string>, b?: Record<string, string>) => {
    mockApi({
      'GET /galaxy/api/hangar': () =>
        jsonResponse(200, view({ loadout: [galaxy({ id: 'a', name: 'Kathra', traits: traits(a) }), b ? galaxy({ id: 'b', name: 'Orvel', traits: traits(b) }) : null] })),
    });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${copy.hangar.sets}`) }));
  };

  test('dos galaxias de la misma paleta activan la Resonancia cromática y dicen su bonus', async () => {
    await show({ palette: 'solar_gold', galaxy_type: 'spiral', core: 'bright', background: 'cmb' }, { palette: 'solar_gold', galaxy_type: 'ring', core: 'quasar', background: 'starfield' });
    const panel = await screen.findByRole('region', { name: copy.hangar.sets });
    expect(within(panel).getByText('Resonancia cromática')).toBeInTheDocument();
    expect(within(panel).getByText(copy.hangar.setBonus.stat('elemental', 0.25))).toBeInTheDocument();
  });

  test('una espiral con una galaxia satélite activa el Brazo satélite', async () => {
    await show({ galaxy_type: 'spiral', palette: 'solar_gold' }, { phenomenon: 'satellite_galaxy', palette: 'ultraviolet', background: 'cmb', core: 'bright' });
    const panel = await screen.findByRole('region', { name: copy.hangar.sets });
    expect(within(panel).getByText('Brazo satélite')).toBeInTheDocument();
    expect(within(panel).getByText(copy.hangar.setBonus.stat('projectiles', 1))).toBeInTheDocument();
  });

  test('a medio hacer, dice qué galaxia falta', async () => {
    await show({ galaxy_type: 'spiral' });
    const panel = await screen.findByRole('region', { name: copy.hangar.sets });
    expect(within(panel).getByText('Brazo satélite')).toBeInTheDocument();
    expect(within(panel).getByText(copy.hangar.setMissing('phenomenon', 'Galaxia satélite'))).toBeInTheDocument();
  });

  test('sin galaxias que encajen, explica cómo se consiguen', async () => {
    await show({ galaxy_type: 'dwarf' });
    const panel = await screen.findByRole('region', { name: copy.hangar.sets });
    expect(within(panel).getByText(copy.hangar.setsEmpty)).toBeInTheDocument();
  });
});

test('desde la ficha, «Volver a la lista» vuelve al selector sin equipar nada', async () => {
  const page: CollectionPage = { items: [galaxy(), galaxy({ id: 'g2', name: 'Orvel', tier: 'common', equipped: false })], counts: { common: 1, uncommon: 0, rare: 0, epic: 0, legendary: 1, mythic: 0 }, fusion: { count: 5, dust: [20, 50, 120, 300] } };
  const fetch = mockApi({
    'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
    'GET /galaxy/api/galaxies?sort=rarity&limit=30': () => jsonResponse(200, page),
  });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  fireEvent.click((await screen.findAllByRole('button', { name: copy.hangar.chooseRelic }))[0]!);
  fireEvent.click(await within(await screen.findByRole('dialog', { name: copy.hangar.pickerTitle })).findByRole('button', { name: copy.hangar.sheet.open('Orvel') }));
  const sheet = await screen.findByRole('dialog', { name: copy.hangar.sheet.title('Orvel') });
  fireEvent.click(within(sheet).getByRole('button', { name: copy.hangar.sheet.back }));
  expect(await screen.findByRole('dialog', { name: copy.hangar.pickerTitle })).toBeInTheDocument();
  expect(screen.queryByRole('dialog', { name: copy.hangar.sheet.title('Orvel') })).toBeNull();
  expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
});

test('el selector de reliquias filtra por fenómeno', async () => {
  const page: CollectionPage = { items: [galaxy()], counts: { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 1, mythic: 0 }, fusion: { count: 5, dust: [20, 50, 120, 300] } };
  const fetch = mockApi({
    'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
    'GET /galaxy/api/galaxies?sort=rarity&limit=30': () => jsonResponse(200, page),
    'GET /galaxy/api/galaxies?phenomenon=any&sort=rarity&limit=30': () => jsonResponse(200, page),
  });
  const user = userEvent.setup();
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  await user.click((await screen.findAllByRole('button', { name: copy.hangar.chooseRelic }))[0]!);
  const picker = await screen.findByRole('dialog', { name: copy.hangar.pickerTitle });
  await pickOption(user, within(picker).getByRole('combobox', { name: copy.traitNames['phenomenon']! }), copy.collection.phenomenonAny);
  await waitFor(() => expect(fetch.mock.calls.map(([url]) => url)).toContain('/galaxy/api/galaxies?phenomenon=any&sort=rarity&limit=30'));
});

test('un cambio de equipo rechazado se dice junto a las ranuras', async () => {
  const page: CollectionPage = { items: [galaxy()], counts: { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 1, mythic: 0 }, fusion: { count: 5, dust: [20, 50, 120, 300] } };
  mockApi({
    'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
    'GET /galaxy/api/galaxies?sort=rarity&limit=30': () => jsonResponse(200, page),
    'PUT /galaxy/api/hangar/loadout': () => jsonResponse(409, { error: 'invalid_loadout' }),
  });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  fireEvent.click((await screen.findAllByRole('button', { name: copy.hangar.chooseRelic }))[0]!);
  const picker = await screen.findByRole('dialog', { name: copy.hangar.pickerTitle });
  fireEvent.click(await within(picker).findByRole('button', { name: copy.hangar.sheet.open('Kathra') }));
  fireEvent.click(within(await screen.findByRole('dialog', { name: copy.hangar.sheet.title('Kathra') })).getByRole('button', { name: copy.hangar.sheet.equip }));
  const relics = screen.getByRole('region', { name: copy.hangar.relics });
  expect(await within(relics).findByText(copy.errors.invalid_loadout)).toBeInTheDocument();
});

test('sin el test de la sonda, el Hangar lleva al test', async () => {
  mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view({ test: { taken: false, probe: null } })) });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  expect(locationOf(await screen.findByTestId('location')).pathname).toBe('/sonda');
});


describe('la siguiente ranura de reliquia (M4c-1)', () => {
  const gacha = (dust: number) => ({ banners: [], costs: { coins: 100, coinsFive: 475, coinsTen: 900, signals: 1 }, freePullAvailable: false, wallet: { coins: 0, dust, signal: 0 } });

  test('sin el hito, la ranura 3 enseña lo que la abre con su barra; las demás siguen cerradas', async () => {
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view()), 'GET /galaxy/api/gacha': () => jsonResponse(200, gacha(500)) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    const slot = await screen.findByRole('group', { name: copy.hangar.slot(3) });
    expect(slot).toHaveTextContent(copy.hangar.unlock.runs(5));
    const bar = within(slot).getByRole('progressbar', { name: copy.hangar.unlock.runs(5) });
    expect(bar).toHaveAttribute('aria-valuenow', '2');
    expect(bar).toHaveAttribute('aria-valuetext', copy.hangar.slotProgress(2, 5));
    expect(within(slot).queryByRole('button')).toBeNull();
    expect(screen.getAllByText(copy.hangar.lockedSlot)).toHaveLength(3);
  });

  test('con el hito, Abrir ranura con su polvo envía la ranura con su clave', async () => {
    const ready = view({ nextSlot: { slot: 3, condition: { stat: 'runs', value: 5 }, progress: 1, dust: 100, ready: true } });
    const fetch = mockApi({
      'GET /galaxy/api/hangar': () => jsonResponse(200, ready),
      'GET /galaxy/api/gacha': () => jsonResponse(200, gacha(500)),
      'POST /galaxy/api/hangar/slots/unlock': () => jsonResponse(200, view({ slots: 3, loadout: [null, null, null], nextSlot: { slot: 4, condition: { stat: 'bossKills', value: 3 }, progress: 0, dust: 300, ready: false } })),
    });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    const slot = await screen.findByRole('group', { name: copy.hangar.slot(3) });
    const open = within(slot).getByRole('button', { name: new RegExp(copy.hangar.openSlot) });
    await waitFor(() => expect(open).toBeEnabled());
    expect(open).toHaveTextContent(copy.collection.levelCost(100));
    fireEvent.click(open);
    await waitFor(() => expect(screen.getAllByRole('button', { name: copy.hangar.chooseRelic })).toHaveLength(3));
    const call = fetch.mock.calls.find(([url, init]) => url === '/galaxy/api/hangar/slots/unlock' && init?.method === 'POST')!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({ slot: 3 });
    expect((call[1]!.headers as Record<string, string>)['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('sin polvo, Abrir ranura está desactivado y dice cuánto falta', async () => {
    const ready = view({ nextSlot: { slot: 3, condition: { stat: 'runs', value: 5 }, progress: 1, dust: 100, ready: true } });
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, ready), 'GET /galaxy/api/gacha': () => jsonResponse(200, gacha(30)) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    const slot = await screen.findByRole('group', { name: copy.hangar.slot(3) });
    await waitFor(() => expect(slot).toHaveTextContent(copy.lab.missing(70, 0)));
    const open = within(slot).getByRole('button', { name: new RegExp(copy.hangar.openSlot) });
    expect(open).toBeDisabled();
    // What is missing is the disabled button's description, for a screen reader too.
    expect(open).toHaveAccessibleDescription(copy.lab.missing(70, 0));
  });
});

describe('la misma familia apilada (M4c-1, GDD §8.6)', () => {
  test('la tercera reliquia de una familia dice la mitad de potencia que la anterior y el Hangar explica la regla', async () => {
    const spiral = (id: string) => galaxy({ id, name: `Espiral ${id}` });
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view({ slots: 3, loadout: [spiral('s1'), spiral('s2'), spiral('s3')], nextSlot: { slot: 4, condition: { stat: 'bossKills', value: 3 }, progress: 0, dust: 300, ready: false } })) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    const power = async (n: number) => (await screen.findByRole('group', { name: copy.hangar.slot(n) })).querySelector('.lobby-slot-power')!.textContent;
    const inputs = ['s1', 's2', 's3'].map((id) => ({ id, seed: '12345', tier: 4, level: 1, traits: spiral(id).traits }));
    const second = describeRelic(inputs[1]!, inputs, DEFAULT_CONTENT).magnitude;
    expect(await power(2)).toBe(copy.hangar.power(second));
    expect(await power(3)).toBe(copy.hangar.power(second * DEFAULT_CONTENT.relics.stacking.decay));
    expect(screen.getByText(copy.hangar.stacking)).toBeInTheDocument();
  });

  // Beta 1.2, M2: a loadout longer than the open slots (slots taken back) told the stacking of relics that do not fly.
  test('una reliquia en una ranura que ya no está abierta no cuenta para el apilado', async () => {
    const spiral = (id: string) => galaxy({ id, name: `Espiral ${id}` });
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view({ slots: 2, loadout: [spiral('s1'), spiral('s2'), spiral('s3')] })) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    await screen.findByRole('group', { name: copy.hangar.slot(2) });
    expect(screen.queryByRole('group', { name: copy.hangar.slot(3) })?.querySelector('.lobby-slot-power') ?? null).toBeNull();
    expect(screen.queryByText(copy.hangar.stacking)).toBeNull();
  });

  test('con dos de cada familia no hay regla que explicar', async () => {
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view({ loadout: [galaxy({ id: 'a' }), galaxy({ id: 'b' })] })) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    await screen.findByRole('group', { name: copy.hangar.slot(2) });
    expect(screen.queryByText(copy.hangar.stacking)).toBeNull();
  });
});

test('la peculiaridad y el rendimiento diario dicen los números de la configuración viva', () => {
  // An admin can change a quirk's numbers in the content and the daily hours in the economy: the texts follow.
  const q = copy.probeTest.quirks;
  expect(q.dash({ kind: 'dash', invuln: 0.3, charges: 1, recharge: 4, pause: 0.3 })).toBe('Dash ágil: una carga más, que vuelven cada 4 s');
  expect(q.dash({ kind: 'dash', invuln: 0.3, charges: 2, recharge: 3.5, pause: 0.3 })).toBe('Dash ágil: 2 cargas más, que vuelven cada 3,5 s');
  expect(q.salvage({ kind: 'salvage', kills: 40 })).toBe('Cada 40 bajas encuentra un kit de reparación');
  expect(q.magnet({ kind: 'magnet', every: 45, radius: 160 })).toBe('Cada 45 s atrae los fragmentos cercanos');
  expect(q.thorns({ kind: 'thorns', share: 0.3 })).toBe('Devuelve el 30 % del daño a quien la toca');
  expect(q.overwatch({ kind: 'overwatch', drones: 2 })).toBe('Siempre lleva 2 drones de más');
  expect(copy.hangar.dailyHint(4)).toBe('Tras 4 horas de juego al día, el premio económico baja poco a poco. La experiencia y el progreso nunca bajan');
});

describe('el lobby', () => {
  const l = copy.lobby;
  test('pulsar la sonda abre el taller con ella', async () => {
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view()) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    expect(await screen.findByRole('link', { name: l.toWorkshop('Lumen') })).toHaveAttribute('href', '/taller?sonda=lumen');
  });

  test('las flechas cambian la sonda con la que se vuela, entre las que se tienen', async () => {
    const fetch = mockApi({
      'GET /galaxy/api/hangar': () => jsonResponse(200, view()),
      'PUT /galaxy/api/hangar/probe': (b) => jsonResponse(200, view({ probe: (b as { probe: string }).probe })),
    });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    fireEvent.click(await screen.findByRole('button', { name: l.nextProbe }));
    expect(await screen.findByRole('heading', { name: 'Bastión' })).toBeInTheDocument();
    const put = fetch.mock.calls.find(([u, init]) => u === '/galaxy/api/hangar/probe' && init?.method === 'PUT');
    expect(JSON.parse(String(put![1]!.body))).toEqual({ probe: 'bastion' });
  });

  test('con una sola sonda no hay flechas', async () => {
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view({ probes: view().probes.map((p) => (p.id === 'lumen' ? p : { ...p, unlocked: false })) })) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    expect(await screen.findByRole('heading', { name: 'Lumen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: l.nextProbe })).not.toBeInTheDocument();
  });

  test('los pasos van en orden: con quién, dónde y con qué, y las zonas del juego a un toque', async () => {
    mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view()) });
    renderAt('/incursion', { '/incursion': <HangarScreen /> });
    const who = await screen.findByRole('radiogroup', { name: l.who });
    expect(within(who).getByRole('radio', { name: new RegExp(l.solo) })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('complementary', { name: l.where })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: copy.hangar.relics })).toHaveTextContent(l.what);
    const zones = screen.getByRole('navigation', { name: l.zones });
    expect(within(zones).getByRole('link', { name: l.zone.workshop })).toHaveAttribute('href', '/taller');
    // Torneos joined them (plan «temporadas como fichas», part 5).
    expect(within(zones).getByRole('link', { name: l.zone.tournaments })).toHaveAttribute('href', '/torneos');
    expect(within(zones).getAllByRole('link')).toHaveLength(7);
  });
});

// Plan «lote 1.1», PR1: the chip opens the relic's whole sheet (the card in 3D and every power), not a list of text.
test('cada reliquia lleva un chip con sus poderes, que abre su ficha completa con lo que hace cada uno', async () => {
  const i = copy.hangar.skillInfo;
  const s = copy.hangar.sheet;
  mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view({ loadout: [galaxy(), null] })) });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  const slot = await screen.findByRole('group', { name: copy.hangar.slot(1) });
  // One chip: the passive and how many more.
  const chip = within(slot).getByRole('button', { name: i.open('Kathra') });
  expect(chip).toHaveTextContent(copy.hangar.families.blades);
  expect(chip).toHaveTextContent('+2');
  fireEvent.click(chip);
  const sheet = await screen.findByRole('dialog', { name: s.title('Kathra') });
  expect(within(sheet).getByRole('region', { name: s.card })).toBeInTheDocument();
  const powers = within(within(sheet).getByRole('region', { name: s.powers })).getAllByRole('listitem');
  for (const text of [i.family.blades, i.element.burn, i.phenomenon.pulsar, i.power]) expect(powers.some((r) => r.textContent?.includes(text)), text).toBe(true);
  // Only to look at: no «Equipar».
  expect(within(sheet).queryByRole('button', { name: s.equip })).toBeNull();
});

// The sheet of an equipped relic is told with the loadout it is in (its sets, its stacking), not as if it were alone.
test('la ficha que abre el chip cuenta con el resto del equipo: sus conjuntos y sin el aviso de reliquia única', async () => {
  const s = copy.hangar.sheet;
  const a = galaxy({ id: 'a', traits: { galaxy_type: 'spiral', arms: '4', size: 'large', inclination: 'tilted', core: 'quasar', star_density: 'dense', palette: 'solar_gold', background: 'starfield', phenomenon: 'pulsar' } });
  const b = galaxy({ id: 'b', name: 'Orvel', tier: 'rare', finish: 'normal', traits: { galaxy_type: 'barred_spiral', arms: '2', size: 'medium', inclination: 'face_on', core: 'bright', star_density: 'normal', palette: 'solar_gold', background: 'cmb', phenomenon: 'satellite_galaxy' } });
  const sets = activeSets([relicInput(a), relicInput(b)], DEFAULT_CONTENT).filter((x) => x.members.includes('a'));
  expect(sets.length).toBeGreaterThan(0);
  mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view({ loadout: [a, b] })) });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  const slot = await screen.findByRole('group', { name: copy.hangar.slot(1) });
  fireEvent.click(within(slot).getByRole('button', { name: copy.hangar.skillInfo.open('Kathra') }));
  const sheet = await screen.findByRole('dialog', { name: s.title('Kathra') });
  for (const set of sets) expect(sheet).toHaveTextContent(set.name);
  expect(sheet).not.toHaveTextContent(s.setsNone);
  expect(sheet).not.toHaveTextContent(s.alone);
});

// Plan «rareza Mítica» M2: a mythic's own power, «Singularidad», is one more row of the same chip, with its time from
// the live content.
test('una mítica suma su Singularidad al chip de poderes, con el tiempo de la configuración', async () => {
  const i = copy.hangar.skillInfo;
  mockApi({ 'GET /galaxy/api/hangar': () => jsonResponse(200, view({ loadout: [galaxy({ tier: 'mythic', finish: 'prismatic' }), null] })) });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  const slot = await screen.findByRole('group', { name: copy.hangar.slot(1) });
  const chip = within(slot).getByRole('button', { name: i.open('Kathra') });
  expect(chip).toHaveTextContent('+3');
  fireEvent.click(chip);
  const info = await screen.findByRole('dialog', { name: copy.hangar.sheet.title('Kathra') });
  const rows = within(within(info).getByRole('region', { name: copy.hangar.sheet.powers })).getAllByRole('listitem');
  const mythic = rows.find((r) => r.textContent?.includes(i.mythicName))!;
  expect(mythic).toHaveTextContent(i.kinds.mythic);
  expect(mythic).toHaveTextContent(i.singularity(DEFAULT_CONTENT.relics.singularity.cooldown));
  expect(mythic).toHaveTextContent(i.from.mythic);
});

// Review of PR #180: a browser that cached the content before the deploy keeps a body without
// `relics.singularity`. With a mythic equipped, the Hangar must still show (its time takes the built-in default),
// not unmount the whole app.
test('con un contenido guardado de antes de la Singularidad, una mítica equipada se sigue viendo con su poder', async () => {
  const i = copy.hangar.skillInfo;
  const { singularity: _gone, ...relics } = DEFAULT_CONTENT.relics;
  const old = { ...DEFAULT_CONTENT, relics };
  mockApi({
    'GET /galaxy/api/hangar': () => jsonResponse(200, view({ loadout: [galaxy({ tier: 'mythic', finish: 'prismatic' }), null] })),
    'GET /galaxy/api/content': () => jsonResponse(200, { version: 7, content: old }),
  });
  renderAt('/incursion', { '/incursion': <HangarScreen /> });
  const slot = await screen.findByRole('group', { name: copy.hangar.slot(1) });
  await waitFor(() => expect(within(slot).getByRole('button', { name: i.open('Kathra') })).toBeInTheDocument());
  fireEvent.click(within(slot).getByRole('button', { name: i.open('Kathra') }));
  const info = await screen.findByRole('dialog', { name: copy.hangar.sheet.title('Kathra') });
  expect(info).toHaveTextContent(i.singularity(DEFAULT_CONTENT.relics.singularity.cooldown));
});
