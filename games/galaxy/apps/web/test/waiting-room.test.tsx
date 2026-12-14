import { RECONNECT_NOW, type AdmissionEvent } from '@galaxy/shared';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { playTurn } from '../src/admission/sfx';
import { CLAIM_EVERY_MS, ENTER_DELAY_MS, WaitingRoom } from '../src/admission/WaitingRoom';
import { copy } from '../src/copy/es';
import { useUi } from '../src/state/ui';
import { FakeSocket } from './fake-socket';
import { jsonResponse, LocationProbe, locationOf, mockApi, renderAt } from './render';

// The waiting room's screen (scaling spec, step 3; the owner's mock-up B, the radar): the position and the wait from
// the queue socket, the VIP pill for the VIP lane, the tips in straight quotes, and the turn: claim, sound, enter.

vi.mock('../src/admission/sfx', () => ({ playTurn: vi.fn() }));

const T = copy.waitingRoom;
const CLAIM = 'POST /galaxy/api/admission/claim';

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.last = null;
  vi.stubGlobal('WebSocket', FakeSocket);
  useUi.setState({ queued: true });
  vi.mocked(playTurn).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
const send = (ws: FakeSocket, e: AdmissionEvent) => act(() => ws.onmessage?.({ data: JSON.stringify(e) }));

async function open(routes: Record<string, (b: unknown) => Response> = {}) {
  const fetch = mockApi({ [CLAIM]: () => jsonResponse(409, { error: 'queue' }), ...routes });
  const view = renderAt('/', { '/': <WaitingRoom />, '/entrar': <LocationProbe /> });
  await flush();
  const ws = FakeSocket.last!;
  act(() => ws.open());
  return { fetch, ws, view, claims: () => fetch.mock.calls.filter(([u, i]) => `${i?.method} ${u}` === CLAIM).length };
}

test('escucha la cola por su socket', async () => {
  const { ws } = await open();
  expect(ws.url).toMatch(/\/galaxy\/api\/admission\/ws$/);
});

test('enseña tu puesto y el tiempo', async () => {
  const { ws } = await open();
  send(ws, { type: 'position', position: 128, lane: 'normal', etaMinutes: 4 });
  expect(screen.getByRole('heading', { name: T.title })).toBeTruthy();
  expect(screen.getByText(T.lead)).toBeTruthy();
  expect(screen.getByText(T.position)).toBeTruthy();
  expect(screen.getByText('128')).toBeTruthy();
  expect(screen.getByText('Unos 4 minutos')).toBeTruthy();
  expect(screen.getByText(T.bell)).toBeTruthy();
  expect(screen.queryByText(T.vip)).toBeNull();
});

test('con la fila VIP enseña la prioridad', async () => {
  const { ws } = await open();
  send(ws, { type: 'position', position: 3, lane: 'vip', etaMinutes: 1 });
  expect(screen.getByText('VIP, tienes prioridad')).toBeTruthy();
  expect(screen.getByText('Un minuto o menos')).toBeTruthy();
});

test('sin tiempo calculado no enseña la píldora', async () => {
  const { ws } = await open();
  send(ws, { type: 'position', position: 40, lane: 'normal', etaMinutes: null });
  expect(screen.getByText('40')).toBeTruthy();
  expect(screen.queryByText(/minuto|hora/)).toBeNull();
});

test('el tiempo se dice en minutos, y pasada la hora sin cifra', () => {
  expect(T.eta(1)).toBe('Un minuto o menos');
  expect(T.eta(4)).toBe('Unos 4 minutos');
  expect(T.eta(59)).toBe('Unos 59 minutos');
  expect(T.eta(60)).toBe('Más de una hora');
});

test('los consejos van entre comillas rectas', async () => {
  const { view } = await open();
  expect(screen.getByText('Consejos')).toBeTruthy();
  const tips = T.tips.map((tip) => screen.getByText(`"${tip}"`));
  expect(tips).toHaveLength(5);
  expect(T.tips[0]).toBe('Muévete y deja que tu sonda dispare');
  expect(view.container.textContent).not.toMatch(/[«»]/);
});

test('cuando te toca reclama, suena y entra', async () => {
  const { ws, claims } = await open({ [CLAIM]: () => jsonResponse(200, { admitted: true }) });
  send(ws, { type: 'admit' });
  await flush();
  expect(claims()).toBe(1);
  expect(screen.getByText(T.entering)).toBeTruthy();
  expect(screen.getByRole('status').textContent).toBe(T.announce);
  expect(playTurn).toHaveBeenCalledTimes(1);
  expect(useUi.getState().queued).toBe(true);
  await act(async () => void (await vi.advanceTimersByTimeAsync(ENTER_DELAY_MS)));
  expect(useUi.getState().queued).toBe(false);
});

test('reclama cada minuto mientras espera', async () => {
  const { claims } = await open();
  expect(CLAIM_EVERY_MS).toBe(60_000);
  await act(async () => void (await vi.advanceTimersByTimeAsync(2 * CLAIM_EVERY_MS)));
  expect(claims()).toBe(2);
  expect(useUi.getState().queued).toBe(true);
});

test('con 4409 reclama y vuelve a conectar', async () => {
  const { ws, claims } = await open();
  act(() => ws.onclose?.({ code: 4409 }));
  await flush();
  expect(claims()).toBe(1);
  expect(FakeSocket.last).not.toBe(ws);
});

test('si se corta vuelve a conectar sin reclamar', async () => {
  const { ws, claims } = await open();
  act(() => ws.onclose?.({ code: 1006 }));
  await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
  expect(FakeSocket.last).not.toBe(ws);
  expect(claims()).toBe(0);
});

test('salir de la cola cierra la sesión y lleva a Entrar', async () => {
  const { fetch, ws } = await open({ 'POST /galaxy/api/auth/logout': () => jsonResponse(204) });
  fireEvent.click(screen.getByRole('button', { name: T.leave }));
  await flush();
  expect(fetch).toHaveBeenCalledWith('/galaxy/api/auth/logout', expect.objectContaining({ method: 'POST' }));
  expect(locationOf(screen.getByTestId('location')).pathname).toBe('/entrar');
  expect(useUi.getState().queued).toBe(false);
  expect(ws.readyState).toBe(3);
});

test('la pestaña dice la sala de espera y, al tocarte, que te toca', async () => {
  const { ws } = await open({ [CLAIM]: () => jsonResponse(200, { admitted: true }) });
  expect(document.title).toBe('Sala de espera | Galaxy Survivor');
  send(ws, { type: 'admit' });
  await flush();
  expect(document.title).toBe('¡Te toca! | Galaxy Survivor');
});

test('si la sesión caduca al reclamar, lleva a Entrar', async () => {
  const { view } = await open({ [CLAIM]: () => jsonResponse(401, { error: 'unauthenticated' }) });
  view.client.setQueryData(['station'], { stale: true });
  await act(async () => void (await vi.advanceTimersByTimeAsync(CLAIM_EVERY_MS)));
  expect(locationOf(screen.getByTestId('location')).pathname).toBe('/entrar');
  expect(useUi.getState().queued).toBe(false);
  expect(view.client.getQueryData(['station'])).toBeUndefined();
});

test('con 4409 y la reclamación fallida espera antes de volver a conectar', async () => {
  const { ws } = await open({ [CLAIM]: () => jsonResponse(500, { error: 'internal' }) });
  act(() => ws.onclose?.({ code: 4409 }));
  await flush();
  expect(FakeSocket.last).toBe(ws);
  await act(async () => void (await vi.advanceTimersByTimeAsync(1000)));
  expect(FakeSocket.last).not.toBe(ws);
});

// Blue/green deploys (scaling step 4b): the old server hands its queue sockets to the new one; the signed ticket keeps
// the place, so the screen just listens again at once.
test('si el servidor dice reconecta ya, la cola vuelve a conectar en un momento sin reclamar', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  const { ws, claims } = await open();
  act(() => ws.onclose?.({ code: RECONNECT_NOW }));
  await flush();
  expect(FakeSocket.last).toBe(ws);
  act(() => vi.advanceTimersByTime(1_000));
  expect(FakeSocket.last).not.toBe(ws);
  expect(claims()).toBe(0);
});

test('si la cola oye reconecta ya dos veces seguidas, la segunda espera como tras cualquier corte', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const { ws } = await open();
  act(() => ws.onclose?.({ code: RECONNECT_NOW }));
  act(() => vi.advanceTimersByTime(0));
  const again = FakeSocket.last!;
  expect(again).not.toBe(ws);
  act(() => again.onopen?.());
  act(() => again.onclose?.({ code: RECONNECT_NOW }));
  act(() => vi.advanceTimersByTime(0));
  expect(FakeSocket.last).toBe(again);
});
