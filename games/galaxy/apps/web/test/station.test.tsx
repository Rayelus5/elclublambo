import type { StationView } from '@galaxy/shared';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { copy } from '../src/copy/es';
import { playPerkins } from '../src/perkins/perkins-sfx';
import { setPrefs } from '../src/settings/prefs';
import { isStationCelebrating } from '../src/station/celebrating';
import { playPowerUp } from '../src/station/sfx';
import { StationScreen } from '../src/station/StationScreen';
import { playLevelUp } from '../src/workshop/sfx';
import { jsonResponse, mockApi, renderAt } from './render';

// The station (GDD §10): the rooms as the menu, the broken ones in sight, the refinery and the antenna in their panels,
// every action sent once with its key and answered with the new view.

vi.mock('../src/perkins/perkins-sfx', () => ({ playPerkins: vi.fn() }));
vi.mock('../src/workshop/sfx', () => ({ playLevelUp: vi.fn(), playEquip: vi.fn(), playLaunch: vi.fn() }));
vi.mock('../src/station/sfx', () => ({ playPowerUp: vi.fn(), playLightOn: vi.fn() }));

const t = copy.station;

const view = (over: Partial<StationView> = {}): StationView => ({
  rooms: [
    { id: 'scanner', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'planetarium', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'lab', state: 'future', level: 0, maxLevel: 0, next: null },
    { id: 'hangar', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'collider', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'comms', state: 'working', level: 1, maxLevel: 1, next: null },
    { id: 'refinery', state: 'working', level: 1, maxLevel: 5, next: { cost: { components: 40, coins: 500 } } },
    { id: 'antenna', state: 'broken', level: 0, maxLevel: 5, next: { cost: { components: 30, coins: 0 } } },
    { id: 'archive', state: 'future', level: 0, maxLevel: 0, next: null },
    { id: 'trophies', state: 'future', level: 0, maxLevel: 0, next: null },
  ],
  refinery: { level: 1, rate: 20, capacity: 100, queue: 30, ready: 20, nextAt: '2026-11-07T11:03:00.000Z' },
  antenna: { level: 0, rate: 0, capHours: 8, accrued: 0, fullAt: null },
  wallet: { coins: 300, dust: 10, signal: 4, material: 45, components: 12 },
  ...over,
});

function open(v = view(), routes: Record<string, (b: unknown) => Response> = {}) {
  const fetch = mockApi({ 'GET /galaxy/api/station': () => jsonResponse(200, v), ...routes });
  renderAt('/estacion', { '/estacion': <StationScreen /> });
  return fetch;
}
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  setPrefs({ motion: 'system' });
});
/** Pins the browser clock (local time) without faking timers, so queries and waits still run. */
const at = (local: string) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(local));
};
const sent = (fetch: ReturnType<typeof mockApi>, path: string) => fetch.mock.calls.filter(([url, init]) => url === `/galaxy/api/station/${path}` && init?.method === 'POST');

test('las diez salas: las que funcionan llevan a su pantalla y las de más adelante dicen «En reparación»', async () => {
  open();
  const deck = await screen.findByRole('list', { name: t.title });
  expect(within(deck).getAllByRole('listitem')).toHaveLength(10);
  // The hangar room is the probes' Taller.
  expect(within(deck).getByRole('link', { name: new RegExp(t.rooms.hangar) })).toHaveAttribute('href', '/taller');
  expect(within(deck).getByRole('link', { name: new RegExp(t.rooms.scanner) })).toHaveAttribute('href', '/escaner');
  expect(within(deck).getByRole('link', { name: new RegExp(t.rooms.planetarium) })).toHaveAttribute('href', '/planetario');
  expect(within(deck).getByRole('link', { name: new RegExp(t.rooms.collider) })).toHaveAttribute('href', '/coleccion');
  for (const id of ['lab', 'archive', 'trophies'] as const) {
    const item = within(deck).getByText(t.rooms[id]).closest('li')!;
    expect(item).toHaveTextContent(t.repairing);
    expect(within(item).queryByRole('button')).toBeNull();
    expect(within(item).queryByRole('link')).toBeNull();
  }
  // Each room plays its Aseprite strip: the antenna broken, the refinery at its level.
  expect(within(deck).getByText(t.rooms.antenna).closest('li')!.querySelector('.room-art')).toHaveAttribute('data-sheet', 'antenna-broken');
  expect(within(deck).getByText(t.rooms.refinery).closest('li')!.querySelector('.room-art')).toHaveAttribute('data-sheet', 'refinery-1');
  expect(within(deck).getByText(t.rooms.lab).closest('li')!.querySelector('.room-art')).toHaveAttribute('data-sheet', 'lab-broken');
  // Raw material and components in the bar, read as sentences; material opens the refinery.
  expect(screen.getByRole('button', { name: new RegExp(t.resource.material(45)) })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: t.resource.components(12) })).toBeInTheDocument();
});

test('la Antena rota se repara con componentes: sin los suficientes, el botón está desactivado', async () => {
  open();
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.antenna) }));
  const dialog = screen.getByRole('dialog', { name: t.rooms.antenna });
  expect(dialog).toHaveTextContent(t.antenna.broken);
  // The repair says its cost in its name (the chips show it with icons).
  expect(within(dialog).getByRole('button', { name: `${t.repair}: ${t.cost(30, 0)}` })).toBeDisabled();
  // And it says what is missing: 12 of 30 components.
  expect(dialog).toHaveTextContent(t.missing(18, 0));
});

test('reparar la Antena envía la mejora con su clave y enseña la vista nueva', async () => {
  const repaired = view({
    rooms: view().rooms.map((r) => (r.id === 'antenna' ? { ...r, state: 'working', level: 1, next: { cost: { components: 40, coins: 400 } } } : r)),
    antenna: { level: 1, rate: 0.125, capHours: 8, accrued: 0, fullAt: '2026-11-07T18:00:00.000Z' },
    wallet: { ...view().wallet, components: 0 },
  });
  // Without motion the new view is there at once (with motion the room shows it when its lights come on).
  setPrefs({ motion: 'reduced' });
  const fetch = open(view({ wallet: { ...view().wallet, components: 30 } }), { 'POST /galaxy/api/station/rooms/antenna/upgrade': () => jsonResponse(200, repaired) });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.antenna) }));
  fireEvent.click(within(screen.getByRole('dialog', { name: t.rooms.antenna })).getByRole('button', { name: new RegExp(t.repair) }));
  await waitFor(() => expect(screen.getByText(t.rooms.antenna).closest('li')!).toHaveTextContent(t.level(1)));
  // The panel closes so the room can be seen; opened again, it says what it waits for.
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: new RegExp(t.rooms.antenna) }));
  expect(screen.getByRole('dialog', { name: t.rooms.antenna })).toHaveTextContent(t.antenna.accrued(0));
  const call = sent(fetch, 'rooms/antenna/upgrade')[0]!;
  expect((call[1]!.headers as Record<string, string>)['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  // It says which level it expects, so a stale view never buys the next one.
  expect(JSON.parse(String(call[1]!.body))).toEqual({ level: 1 });
});

test('la refinería: su ritmo, su cola, cargar lo que cabe, recoger lo listo y mejorar con su coste', async () => {
  const fetch = open(view(), {
    'POST /galaxy/api/station/refinery/load': () => jsonResponse(200, view({ refinery: { ...view().refinery, queue: 75 }, wallet: { ...view().wallet, material: 0 } })),
    'POST /galaxy/api/station/refinery/collect': () => jsonResponse(200, view({ refinery: { ...view().refinery, ready: 0 }, wallet: { ...view().wallet, components: 32 } })),
  });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.refinery) }));
  const dialog = screen.getByRole('dialog', { name: t.rooms.refinery });
  expect(dialog).toHaveTextContent(t.refinery.rate(20));
  expect(within(dialog).getByRole('progressbar', { name: t.refinery.queue })).toHaveAttribute('aria-valuenow', '30');
  // By default all the material that fits: 45 in hand, 70 free in the queue; the presets pick a share of it.
  const slider = within(dialog).getByRole('slider', { name: t.refinery.amount });
  expect(slider).toHaveValue('45');
  fireEvent.click(within(dialog).getByRole('button', { name: t.refinery.half }));
  expect(slider).toHaveValue('22');
  fireEvent.click(within(dialog).getByRole('button', { name: t.refinery.all }));
  fireEvent.click(within(dialog).getByRole('button', { name: t.refinery.loadN(45) }));
  await waitFor(() => expect(within(dialog).getByRole('progressbar', { name: t.refinery.queue })).toHaveAttribute('aria-valuenow', '75'));
  // Nothing left in hand: the loader goes away.
  expect(within(dialog).queryByRole('slider')).toBeNull();
  expect(JSON.parse(String(sent(fetch, 'refinery/load')[0]![1]!.body))).toEqual({ amount: 45 });
  expect(within(dialog).getByRole('button', { name: `${t.upgrade(2)}: ${t.cost(40, 500)}` })).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: t.refinery.collect(20) }));
  // Collecting closes the panel (the components fly from the room to the bar) and the bar counts them in.
  expect(await screen.findByRole('img', { name: t.resource.components(32) }, { timeout: 3000 })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('un error del servidor se dice en el panel', async () => {
  open(view(), { 'POST /galaxy/api/station/refinery/load': () => jsonResponse(409, { error: 'refinery_full' }) });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.refinery) }));
  const dialog = screen.getByRole('dialog', { name: t.rooms.refinery });
  fireEvent.click(within(dialog).getByRole('button', { name: t.refinery.loadN(45) }));
  expect(await within(dialog).findByText(copy.errors.refinery_full)).toBeInTheDocument();
});

test('la Antena funcionando: lo que espera, su ritmo, cuándo se llena y recoger', async () => {
  at('2026-11-07T12:00:00');
  const fullAt = new Date('2026-11-07T18:00:00').toISOString();
  const working = view({
    rooms: view().rooms.map((r) => (r.id === 'antenna' ? { ...r, state: 'working', level: 1, next: { cost: { components: 40, coins: 400 } } } : r)),
    antenna: { level: 1, rate: 0.125, capHours: 8, accrued: 3, fullAt },
  });
  const fetch = open(working, {
    'POST /galaxy/api/station/antenna/collect': () => jsonResponse(200, { ...working, antenna: { ...working.antenna, accrued: 0 }, wallet: { ...working.wallet, signal: 7 } }),
  });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.antenna) }));
  const dialog = screen.getByRole('dialog', { name: t.rooms.antenna });
  expect(dialog).toHaveTextContent(t.antenna.accrued(3));
  expect(dialog).toHaveTextContent(t.antenna.rate(0.125));
  expect(dialog).toHaveTextContent(t.antenna.fullAt('18:00', 'today'));
  expect(within(dialog).getByRole('progressbar', { name: t.antenna.fill })).toHaveAttribute('aria-valuenow', '1');
  fireEvent.click(within(dialog).getByRole('button', { name: t.antenna.collectN(3) }));
  expect(await screen.findByRole('link', { name: new RegExp(copy.hub.resource.signal(7)) }, { timeout: 3000 })).toBeInTheDocument();
  expect(sent(fetch, 'antenna/collect')).toHaveLength(1);
});

test('el panel se lleva el foco, Escape lo cierra y el foco vuelve a la sala', async () => {
  open();
  const room = await screen.findByRole('button', { name: new RegExp(t.rooms.refinery) });
  room.focus();
  fireEvent.click(room);
  const dialog = screen.getByRole('dialog', { name: t.rooms.refinery });
  expect(dialog.contains(document.activeElement)).toBe(true);
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(room).toHaveFocus();
});

test('la Antena llena dice que ya está llena, y si se llena otro día dice cuál', async () => {
  const working = (fullAt: string, accrued: number) =>
    view({
      rooms: view().rooms.map((r) => (r.id === 'antenna' ? { ...r, state: 'working', level: 1, next: { cost: { components: 40, coins: 400 } } } : r)),
      antenna: { level: 1, rate: 0.125, capHours: 24, accrued, fullAt: new Date(fullAt).toISOString() },
    });
  // Came back the next evening: it filled up this morning.
  at('2026-11-08T20:00:00');
  open(working('2026-11-08T06:00:00', 3));
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.antenna) }));
  let dialog = screen.getByRole('dialog', { name: t.rooms.antenna });
  expect(dialog).toHaveTextContent(t.antenna.full);
  expect(dialog).not.toHaveTextContent(/Se llena (a las|mañana|el )/);
  // How long it takes to fill is live config.
  expect(dialog).toHaveTextContent(t.antenna.lead(24));
  fireEvent.keyDown(dialog, { key: 'Escape' });
  cleanup();
  // Collected late at night: it fills tomorrow.
  at('2026-11-08T22:00:00');
  open(working('2026-11-09T06:30:00', 0));
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.antenna) }));
  dialog = screen.getByRole('dialog', { name: t.rooms.antenna });
  expect(dialog).toHaveTextContent(t.antenna.fullAt('06:30', 'tomorrow'));
});

test('el Laboratorio roto abre su panel con Reparar y su coste; arreglado, lleva a su pantalla (M4b-2)', async () => {
  const broken = view({
    rooms: view().rooms.map((r) => (r.id === 'lab' ? { id: 'lab', state: 'broken', level: 0, maxLevel: 1, next: { cost: { components: 50, coins: 500 } } } : r)),
  });
  open(broken);
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.lab) }));
  const dialog = screen.getByRole('dialog', { name: t.rooms.lab });
  expect(dialog).toHaveTextContent(t.labLead);
  expect(within(dialog).getByRole('button', { name: `${t.repair}: ${t.cost(50, 500)}` })).toBeInTheDocument();
});

test('el Laboratorio arreglado es un enlace a /laboratorio', async () => {
  open(view({ rooms: view().rooms.map((r) => (r.id === 'lab' ? { id: 'lab', state: 'working', level: 1, maxLevel: 1, next: null } : r)) }));
  const deck = await screen.findByRole('list', { name: t.title });
  expect(within(deck).getByRole('link', { name: new RegExp(t.rooms.lab) })).toHaveAttribute('href', '/laboratorio');
});

test('una máquina con algo que recoger lo dice en su placa (pulido de M8)', async () => {
  open();
  const deck = await screen.findByRole('list', { name: t.title });
  expect(within(deck).getByText(t.rooms.refinery).closest('li')!).toHaveTextContent(t.ready);
  expect(within(deck).getByText(t.rooms.antenna).closest('li')!).not.toHaveTextContent(t.ready);
});

test('la mejora compara lo de ahora con el siguiente nivel', async () => {
  const withGives = view({ rooms: view().rooms.map((r) => (r.id === 'refinery' ? { ...r, next: { cost: { components: 40, coins: 500 }, gives: { rate: 30, capacity: 150 } } } : r)) });
  open(withGives);
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.refinery) }));
  const dialog = screen.getByRole('dialog', { name: t.rooms.refinery });
  expect(dialog).toHaveTextContent(`${t.refinery.rateLabel}${t.refinery.rate(20)}${t.refinery.rate(30)}`);
  expect(dialog).toHaveTextContent(`${t.refinery.capacityLabel}100150`);
});

test('Comunicaciones abre su panel con Mercado, Trueques, Buzón, Comunidad y Clanes', async () => {
  open();
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.comms) }));
  const dialog = screen.getByRole('dialog', { name: t.rooms.comms });
  expect(within(dialog).getByRole('link', { name: new RegExp(t.comms.market) })).toHaveAttribute('href', '/mercado');
  expect(within(dialog).getByRole('link', { name: new RegExp(t.comms.trades) })).toHaveAttribute('href', '/mercado?pestana=trueques');
  expect(within(dialog).getByRole('button', { name: new RegExp(t.comms.mail) })).toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: new RegExp(t.comms.community) })).toBeInTheDocument();
  expect(within(dialog).getByRole('link', { name: new RegExp(t.comms.clans) })).toHaveAttribute('href', '/clanes');
});

// Station effects (lote 1.1, PR8; the approved demo): a repair is celebrated (the room lights up light by light,
// confetti, a banner, PERKINS pleased, a power-up and the level-up's chord), what the refinery and the antenna give
// flies to the bar, which counts it in as it lands, and an upgrade is a smaller celebration with its new level.
// Reduced motion: only the banner and the sound. The amounts come from the answer, never written by hand.

const repairedAntenna = (base: StationView) =>
  ({
    ...base,
    rooms: base.rooms.map((r) => (r.id === 'antenna' ? { ...r, state: 'working', level: 1, next: { cost: { components: 40, coins: 400 } } } : r)),
    antenna: { level: 1, rate: 0.125, capHours: 8, accrued: 0, fullAt: '2026-11-07T18:00:00.000Z' },
    wallet: { ...base.wallet, components: base.wallet['components']! - 30 },
  }) as StationView;
const plate = (id: keyof typeof t.rooms) => screen.getByText(t.rooms[id]).closest('li')!;
const roomEl = (id: string) => document.querySelector<HTMLElement>(`[data-room="${id}"]`)!;

async function repairAntenna(routes: Record<string, (b: unknown) => Response> = {}) {
  const before = view({ wallet: { ...view().wallet, components: 30 } });
  open(before, { 'POST /galaxy/api/station/rooms/antenna/upgrade': () => jsonResponse(200, repairedAntenna(before)), ...routes });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.antenna) }));
  fireEvent.click(within(screen.getByRole('dialog', { name: t.rooms.antenna })).getByRole('button', { name: new RegExp(t.repair) }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

test('la barra de la estación está marcada con data-wallet: lo recogido vuela a ella', async () => {
  open();
  await screen.findByRole('list', { name: t.title });
  expect(document.querySelector('.station-wallet[data-wallet] .res.components')).not.toBeNull();
});

test('reparar la Antena se celebra: se enciende luz a luz, después el cartel, el confeti y PERKINS contento', async () => {
  await repairAntenna();
  // The lights coming on: the room in the spotlight, still as it was (broken) until the flash, and the power-up.
  expect(roomEl('antenna')).toHaveClass('repair-focus');
  expect(document.querySelector('.repair-veil.on')).not.toBeNull();
  expect(document.querySelector('.repair-lightup')).not.toBeNull();
  expect(plate('antenna')).toHaveTextContent(t.broken);
  expect(playPowerUp).toHaveBeenCalledTimes(1);
  expect(playLevelUp).not.toHaveBeenCalled();
  expect(isStationCelebrating()).toBe(true);
  // The flash: the room works, the banner says so over confetti, the level-up's chord.
  const banner = await screen.findByRole('status', {}, { timeout: 4000 });
  expect(banner).toHaveTextContent(`${t.fx.repaired.antenna}${t.fx.repairedSub.antenna}`);
  expect(plate('antenna')).toHaveTextContent(t.level(1));
  expect(roomEl('antenna')).toHaveClass('repair-lit');
  expect(document.querySelector('.repair-confetti')).not.toBeNull();
  expect(playLevelUp).toHaveBeenCalledTimes(1);
  // Then PERKINS, pleased, with his line.
  await waitFor(() => expect(document.querySelector('.repair-pk .sr-only')).toHaveTextContent(t.fx.perkins.antenna!), { timeout: 3000 });
  expect(document.querySelector('.repair-pk .pk-face')).not.toBeNull();
}, 10_000);

test('con movimiento reducido, reparar solo enseña el cartel y suena', async () => {
  setPrefs({ motion: 'reduced' });
  await repairAntenna();
  expect(await screen.findByRole('status')).toHaveTextContent(t.fx.repaired.antenna);
  expect(plate('antenna')).toHaveTextContent(t.level(1));
  expect(playLevelUp).toHaveBeenCalledTimes(1);
  expect(document.querySelector('.repair-veil.on, .repair-lightup, .repair-confetti, .repair-pk, .celebrate-sparks')).toBeNull();
  expect(roomEl('antenna')).not.toHaveClass('repair-focus');
});

test('durante el tutorial, la reparación se celebra sin la tarjeta de PERKINS (ya habla el tutorial)', async () => {
  await repairAntenna({
    'GET /galaxy/api/tutorial': () => jsonResponse(200, { status: 'active', chapter: 'station', gift: 30, step: 'station-repair', rush: true, tips: [], stationOffer: false, replay: null }),
  });
  await screen.findByRole('status', {}, { timeout: 4000 });
  await new Promise((r) => setTimeout(r, 900));
  expect(document.querySelector('.repair-pk')).toBeNull();
}, 10_000);

test('reparar el Laboratorio lo celebra con su propio cartel', async () => {
  setPrefs({ motion: 'reduced' });
  const broken = view({
    rooms: view().rooms.map((r) => (r.id === 'lab' ? { id: 'lab', state: 'broken', level: 0, maxLevel: 1, next: { cost: { components: 50, coins: 300 } } } : r)),
    wallet: { ...view().wallet, components: 50 },
  });
  const fixed = view({ rooms: view().rooms.map((r) => (r.id === 'lab' ? { id: 'lab', state: 'working', level: 1, maxLevel: 1, next: null } : r)), wallet: { ...view().wallet, components: 0, coins: 0 } });
  open(broken, { 'POST /galaxy/api/station/rooms/lab/upgrade': () => jsonResponse(200, fixed) });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.lab) }));
  fireEvent.click(within(screen.getByRole('dialog', { name: t.rooms.lab })).getByRole('button', { name: new RegExp(t.repair) }));
  expect(await screen.findByRole('status')).toHaveTextContent(`${t.fx.repaired.lab}${t.fx.repairedSub.lab}`);
});

test('recoger en la refinería: el panel se cierra, los componentes vuelan de la sala a la barra y cuentan al llegar', async () => {
  // The panel said 5, but the refinery made one more since: the answer says 6.
  const before = view({ refinery: { ...view().refinery, ready: 5 }, wallet: { ...view().wallet, components: 12 } });
  open(before, { 'POST /galaxy/api/station/refinery/collect': () => jsonResponse(200, view({ refinery: { ...view().refinery, ready: 0 }, wallet: { ...view().wallet, components: 18 } })) });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.refinery) }));
  fireEvent.click(within(screen.getByRole('dialog', { name: t.rooms.refinery })).getByRole('button', { name: t.refinery.collect(5) }));
  await waitFor(() => expect(document.querySelectorAll('.claim-chip.components')).toHaveLength(6));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(roomEl('refinery')).toHaveClass('st-fx-pulse');
  expect(playPerkins).toHaveBeenCalledWith('fly');
  // The bar keeps its number until the first chip lands, then counts them in.
  expect(screen.getByRole('img', { name: t.resource.components(12) })).toBeInTheDocument();
  expect(playPerkins).not.toHaveBeenCalledWith('collect');
  expect(await screen.findByRole('img', { name: t.resource.components(18) }, { timeout: 3000 })).toBeInTheDocument();
  expect(playPerkins).toHaveBeenCalledWith('collect');
});

test('recoger en la Antena hace volar las señales a su ticket', async () => {
  const working = view({
    rooms: view().rooms.map((r) => (r.id === 'antenna' ? { ...r, state: 'working', level: 1, next: { cost: { components: 40, coins: 400 } } } : r)),
    antenna: { level: 1, rate: 0.125, capHours: 8, accrued: 3, fullAt: '2026-11-07T18:00:00.000Z' },
  });
  open(working, { 'POST /galaxy/api/station/antenna/collect': () => jsonResponse(200, { ...working, antenna: { ...working.antenna, accrued: 0 }, wallet: { ...working.wallet, signal: 7 } }) });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.antenna) }));
  fireEvent.click(within(screen.getByRole('dialog', { name: t.rooms.antenna })).getByRole('button', { name: t.antenna.collectN(3) }));
  await waitFor(() => expect(document.querySelectorAll('.claim-chip.signal').length).toBeGreaterThan(0));
  expect(document.querySelector('.claim-chip.components')).toBeNull();
});

test('con movimiento reducido, recoger no hace volar nada: suena y la barra cambia', async () => {
  setPrefs({ motion: 'reduced' });
  open(view(), { 'POST /galaxy/api/station/refinery/collect': () => jsonResponse(200, view({ refinery: { ...view().refinery, ready: 0 }, wallet: { ...view().wallet, components: 32 } })) });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.refinery) }));
  fireEvent.click(within(screen.getByRole('dialog', { name: t.rooms.refinery })).getByRole('button', { name: t.refinery.collect(20) }));
  expect(await screen.findByRole('img', { name: t.resource.components(32) })).toBeInTheDocument();
  expect(document.querySelector('.claim-chip')).toBeNull();
  expect(playPerkins).toHaveBeenCalledWith('collect');
});

test('mejorar la refinería es una celebración pequeña: chispas y su nivel nuevo sobre la sala, sin cartel', async () => {
  const before = view({ wallet: { ...view().wallet, components: 40, coins: 500 } });
  const after = view({
    rooms: view().rooms.map((r) => (r.id === 'refinery' ? { ...r, level: 2, next: { cost: { components: 90, coins: 1200 } } } : r)),
    refinery: { ...view().refinery, level: 2, rate: 30, capacity: 150 },
    wallet: { ...view().wallet, components: 0, coins: 0 },
  });
  open(before, { 'POST /galaxy/api/station/rooms/refinery/upgrade': () => jsonResponse(200, after) });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.refinery) }));
  fireEvent.click(within(screen.getByRole('dialog', { name: t.rooms.refinery })).getByRole('button', { name: new RegExp(t.upgrade(2)) }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(roomEl('refinery')).toHaveClass('st-fx-zap');
  expect(playLevelUp).toHaveBeenCalledTimes(1);
  expect(await screen.findByText(t.level(2), { selector: '.st-fx-pop b' })).toBeInTheDocument();
  expect(document.querySelector('.st-fx-sparks')).not.toBeNull();
  expect(screen.queryByRole('status')).toBeNull();
  expect(playPowerUp).not.toHaveBeenCalled();
});

// Beta 1.2, M2: the celebration hung on the panel, so closing it while the request was on its way lost it. It belongs to
// the station: the answer is celebrated even with the panel closed.
/** A route whose answer waits until the test gives it. */
function held(): { route: (b: unknown) => Response; answer: (r: Response) => void } {
  let answer: (r: Response) => void = () => {};
  const pending = new Promise<Response>((r) => (answer = r));
  return { route: (() => pending) as unknown as (b: unknown) => Response, answer: (r) => answer(r) };
}

test('si cierras el panel a media reparación, la reparación se celebra igual al llegar la respuesta', async () => {
  setPrefs({ motion: 'reduced' });
  const before = view({ wallet: { ...view().wallet, components: 30 } });
  const late = held();
  open(before, { 'POST /galaxy/api/station/rooms/antenna/upgrade': late.route });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.antenna) }));
  const dialog = screen.getByRole('dialog', { name: t.rooms.antenna });
  fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(t.repair) }));
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  late.answer(jsonResponse(200, repairedAntenna(before)));
  expect(await screen.findByRole('status')).toHaveTextContent(t.fx.repaired.antenna);
  expect(playLevelUp).toHaveBeenCalledTimes(1);
});

test('si cierras la refinería mientras recoges, lo recogido llega igual', async () => {
  setPrefs({ motion: 'reduced' });
  const late = held();
  open(view(), { 'POST /galaxy/api/station/refinery/collect': late.route });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.refinery) }));
  const dialog = screen.getByRole('dialog', { name: t.rooms.refinery });
  fireEvent.click(within(dialog).getByRole('button', { name: t.refinery.collect(20) }));
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  late.answer(jsonResponse(200, view({ refinery: { ...view().refinery, ready: 0 }, wallet: { ...view().wallet, components: 32 } })));
  await waitFor(() => expect(playPerkins).toHaveBeenCalledWith('collect'));
});

test('si sales de la estación a media petición, no se celebra después', async () => {
  setPrefs({ motion: 'reduced' });
  const before = view({ wallet: { ...view().wallet, components: 30 } });
  const late = held();
  open(before, { 'POST /galaxy/api/station/rooms/antenna/upgrade': late.route });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.antenna) }));
  fireEvent.click(within(screen.getByRole('dialog', { name: t.rooms.antenna })).getByRole('button', { name: new RegExp(t.repair) }));
  cleanup();
  late.answer(jsonResponse(200, repairedAntenna(before)));
  await new Promise((r) => setTimeout(r, 50));
  expect(playLevelUp).not.toHaveBeenCalled();
  expect(isStationCelebrating()).toBe(false);
});

// Beta 1.2, M2: the rooms' loops (their strips, the «Listo» glow) stop while the page is hidden.
test('con la página oculta, las animaciones de la estación se paran', async () => {
  open();
  await screen.findByRole('list', { name: t.title });
  const hull = document.querySelector('.station-hull')!;
  expect(hull).not.toHaveClass('station-paused');
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  try {
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(hull).toHaveClass('station-paused'));
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(hull).not.toHaveClass('station-paused'));
  } finally {
    hidden.mockRestore();
  }
});

// Leaving the station mid-moment takes its timers with it: nothing sounds, counts or celebrates once it is gone.
test('si sales de la estación a media reparación, ni suena el acorde ni se queda celebrando', async () => {
  await repairAntenna();
  expect(isStationCelebrating()).toBe(true);
  cleanup();
  expect(isStationCelebrating()).toBe(false);
  await new Promise((r) => setTimeout(r, 2300));
  expect(playLevelUp).not.toHaveBeenCalled();
});

test('si sales de la estación con los componentes en el aire, no suena su llegada', async () => {
  open(view(), { 'POST /galaxy/api/station/refinery/collect': () => jsonResponse(200, view({ refinery: { ...view().refinery, ready: 0 }, wallet: { ...view().wallet, components: 32 } })) });
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(t.rooms.refinery) }));
  fireEvent.click(within(screen.getByRole('dialog', { name: t.rooms.refinery })).getByRole('button', { name: t.refinery.collect(20) }));
  await waitFor(() => expect(playPerkins).toHaveBeenCalledWith('fly'));
  cleanup();
  await new Promise((r) => setTimeout(r, 1300));
  expect(playPerkins).not.toHaveBeenCalledWith('collect');
  expect(document.querySelector('.claim-chip')).toBeNull();
});
