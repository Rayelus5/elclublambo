import type { FriendsView, LiveEvent, MeResponse } from '@galaxy/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { copy } from '../src/copy/es';
import { LiveConnection, useLive } from '../src/live/LiveConnection';
import { FriendsHost } from '../src/social/FriendsPanel';
import { LiveToasts } from '../src/live/Toasts';
import { useUi } from '../src/state/ui';
import { jsonResponse, mockApi, renderAt } from './render';

// Friends (multiplayer plan, phase 3): the sheet (online first with what they do, requests, add, remove and block
// asked first, privacy) and the live socket (hello, presence, a request as a toast that can be accepted).
const t = copy.friends;
const me: MeResponse = { id: 'a1', username: 'sonda_rayo', roles: [], mfa: false, level: 3 };
const view = (over: Partial<FriendsView> = {}): FriendsView => ({
  friends: [
    { username: 'vega', level: 7, clan: 'ECN', presence: { status: 'offline' }, since: '2026-11-01T00:00:00Z' },
    { username: 'lyra', level: 4, clan: null, presence: { status: 'online', activity: 'run', layer: 3 }, since: '2026-11-02T00:00:00Z' },
  ],
  incoming: [{ username: 'deneb', level: 2, at: '2026-11-09T10:00:00Z' }],
  outgoing: [],
  blocked: [],
  prefs: { invites: 'friends', showStatus: true, notices: 'sound' },
  max: 200,
  ...over,
});

class FakeSocket {
  static last: FakeSocket | null = null;
  static OPEN = 1;
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(data);
  }
  closed = false;
  close() {
    this.closed = true;
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  push(event: LiveEvent) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }
}

beforeEach(() => {
  FakeSocket.last = null;
  vi.stubGlobal('WebSocket', FakeSocket);
  useLive.setState({ toasts: [], run: null, connected: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  act(() => useUi.getState().closeFriends());
});

const shell = { '/': (
  <>
    <FriendsHost />
    <LiveToasts />
    <LiveConnection />
  </>
) };

test('la hoja enseña primero a los conectados con lo que hacen, y las solicitudes con su número', async () => {
  mockApi({ 'GET /galaxy/api/auth/me': () => jsonResponse(200, me), 'GET /galaxy/api/friends': () => jsonResponse(200, view({ incoming: [] })) });
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  act(() => useUi.getState().openFriends());
  const sheet = await screen.findByRole('dialog', { name: t.title });
  await within(sheet).findByText('lyra');
  const rows = within(within(sheet).getByRole('tabpanel')).getAllByRole('listitem');
  expect(rows[0]).toHaveTextContent('lyra');
  expect(rows[0]).toHaveTextContent(t.presence.run(3));
  expect(rows[1]).toHaveTextContent(t.presence.offline);
  expect(sheet).toHaveTextContent(t.online(1));
});

test('aceptar una solicitud desde la pestaña Solicitudes', async () => {
  const fetch = mockApi({
    'GET /galaxy/api/auth/me': () => jsonResponse(200, me),
    'GET /galaxy/api/friends': () => jsonResponse(200, view()),
    'POST /galaxy/api/friends/deneb/accept': () => jsonResponse(200, view({ incoming: [] })),
  });
  const user = userEvent.setup();
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  act(() => useUi.getState().openFriends());
  const sheet = await screen.findByRole('dialog', { name: t.title });
  await user.click(within(sheet).getByRole('tab', { name: new RegExp(t.tabs.requests) }));
  await user.click(await within(sheet).findByRole('button', { name: t.accept }));
  await waitFor(() => expect(fetch.mock.calls.some(([url]) => url === '/galaxy/api/friends/deneb/accept')).toBe(true));
  expect(await within(sheet).findByText(t.noRequests)).toBeInTheDocument();
});

test('añadir por nombre envía la solicitud y lo dice', async () => {
  const fetch = mockApi({
    'GET /galaxy/api/auth/me': () => jsonResponse(200, me),
    'GET /galaxy/api/friends': () => jsonResponse(200, view({ incoming: [] })),
    'POST /galaxy/api/friends/requests': () => jsonResponse(200, view({ incoming: [], outgoing: [{ username: 'orion', level: 1, at: '2026-11-09T11:00:00Z' }] })),
  });
  const user = userEvent.setup();
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  act(() => useUi.getState().openFriends());
  const sheet = await screen.findByRole('dialog', { name: t.title });
  await user.type(await within(sheet).findByLabelText(t.addLabel), 'orion');
  await user.click(within(sheet).getByRole('button', { name: t.send }));
  expect(await within(sheet).findByText(t.sent('orion'))).toBeInTheDocument();
  const call = fetch.mock.calls.find(([url]) => url === '/galaxy/api/friends/requests');
  expect(JSON.parse(String(call![1]!.body))).toEqual({ username: 'orion' });
});

test('quitar y bloquear piden confirmación antes de hacer nada', async () => {
  const fetch = mockApi({
    'GET /galaxy/api/auth/me': () => jsonResponse(200, me),
    'GET /galaxy/api/friends': () => jsonResponse(200, view({ incoming: [] })),
    'POST /galaxy/api/friends/vega/block': () => jsonResponse(200, view({ incoming: [], friends: [view().friends[1]!], blocked: [{ username: 'vega', at: '2026-11-09T12:00:00Z' }] })),
  });
  const user = userEvent.setup();
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  act(() => useUi.getState().openFriends());
  const sheet = await screen.findByRole('dialog', { name: t.title });
  await user.click(await within(sheet).findByRole('button', { name: `${t.block} vega` }));
  const confirm = await screen.findByRole('alertdialog', { name: t.blockTitle('vega') });
  expect(fetch.mock.calls.some(([url]) => String(url).includes('/block'))).toBe(false);
  await user.click(within(confirm).getByRole('button', { name: t.block }));
  await waitFor(() => expect(fetch.mock.calls.some(([url]) => url === '/galaxy/api/friends/vega/block')).toBe(true));
});

test('el socket vivo saluda con la lista, cambia la presencia y avisa de una solicitud que se puede aceptar', async () => {
  const fetch = mockApi({
    'GET /galaxy/api/auth/me': () => jsonResponse(200, me),
    'GET /galaxy/api/friends': () => jsonResponse(200, view({ incoming: [] })),
    'POST /galaxy/api/friends/orion/accept': () => jsonResponse(200, view({ incoming: [] })),
  });
  const user = userEvent.setup();
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  const ws = FakeSocket.last!;
  act(() => ws.open());
  // It says what I am doing as soon as it opens.
  expect(JSON.parse(ws.sent[0]!)).toEqual({ type: 'activity', activity: 'hub' });
  act(() => ws.push({ type: 'hello', friends: view({ incoming: [] }) }));
  act(() => ws.push({ type: 'presence', username: 'vega', presence: { status: 'online', activity: 'hangar' } }));
  act(() => useUi.getState().openFriends());
  const sheet = await screen.findByRole('dialog', { name: t.title });
  await waitFor(() => expect(sheet.textContent).toContain(t.presence.hangar));
  act(() => ws.push({ type: 'friends', reason: 'request', username: 'orion' }));
  const toast = await screen.findByText(t.toastRequest('orion'));
  await user.click(within(toast.closest('li')!).getByRole('button', { name: t.accept }));
  await waitFor(() => expect(fetch.mock.calls.some(([url]) => url === '/galaxy/api/friends/orion/accept')).toBe(true));
});

test('quien envió la solicitud ve al nuevo amigo sin recargar, aunque detrás llegue su presencia', async () => {
  const withOrion = view({ incoming: [], friends: [...view().friends, { username: 'orion', level: 5, clan: null, presence: { status: 'online', activity: 'hub' }, since: '2026-11-12T08:00:00Z' }] });
  const fetch = mockApi({ 'GET /galaxy/api/auth/me': () => jsonResponse(200, me), 'GET /galaxy/api/friends': () => jsonResponse(200, withOrion) });
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  const ws = FakeSocket.last!;
  act(() => ws.open());
  // The sheet is closed: nothing on screen reads the list when orion accepts.
  act(() => ws.push({ type: 'hello', friends: view({ incoming: [] }) }));
  act(() => ws.push({ type: 'friends', reason: 'accepted', username: 'orion' }));
  act(() => ws.push({ type: 'presence', username: 'orion', presence: { status: 'online', activity: 'hub' } }));
  await waitFor(() => expect(fetch.mock.calls.filter(([url]) => url === '/galaxy/api/friends').length).toBeGreaterThan(0));
  act(() => useUi.getState().openFriends());
  const sheet = await screen.findByRole('dialog', { name: t.title });
  expect(await within(sheet).findByText('orion')).toBeInTheDocument();
});

// Friends live (plan «amigos en vivo», 2026-12-12): whoever sent the request hears the answer, yes or no, at once; a
// connection that went quiet comes back by itself; a tab replaced by a newer one comes back when it is used again.

const pings = (ws: FakeSocket) => ws.sent.filter((m) => m === JSON.stringify({ type: 'ping' })).length;

test('quien envió la solicitud se entera de que se la rechazan', async () => {
  mockApi({ 'GET /galaxy/api/auth/me': () => jsonResponse(200, me), 'GET /galaxy/api/friends': () => jsonResponse(200, view({ incoming: [] })) });
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  const ws = FakeSocket.last!;
  act(() => ws.open());
  act(() => ws.push({ type: 'hello', friends: view({ incoming: [] }) }));
  act(() => ws.push({ type: 'friends', reason: 'declined', username: 'orion' }));
  expect(await screen.findByText(t.toastDeclined('orion'))).toBeInTheDocument();
});

test('una solicitud que ya no existe deja de ofrecerse: la cancelan o la contesto yo en la hoja', async () => {
  mockApi({
    'GET /galaxy/api/auth/me': () => jsonResponse(200, me),
    'GET /galaxy/api/friends': () => jsonResponse(200, view()),
    'POST /galaxy/api/friends/deneb/accept': () => jsonResponse(200, view({ incoming: [] })),
  });
  const user = userEvent.setup();
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  const ws = FakeSocket.last!;
  act(() => ws.open());
  // orion asks and then cancels: his toast goes.
  act(() => ws.push({ type: 'friends', reason: 'request', username: 'orion' }));
  expect(await screen.findByText(t.toastRequest('orion'))).toBeInTheDocument();
  act(() => ws.push({ type: 'friends', reason: 'removed', username: 'orion' }));
  await waitFor(() => expect(screen.queryByText(t.toastRequest('orion'))).not.toBeInTheDocument());
  // deneb asks and I accept in the sheet: his toast goes too.
  act(() => ws.push({ type: 'friends', reason: 'request', username: 'deneb' }));
  expect(await screen.findByText(t.toastRequest('deneb'))).toBeInTheDocument();
  act(() => useUi.getState().openFriends());
  const sheet = await screen.findByRole('dialog', { name: t.title });
  await user.click(within(sheet).getByRole('tab', { name: new RegExp(t.tabs.requests) }));
  await user.click(await within(sheet).findByRole('button', { name: t.accept }));
  await waitFor(() => expect(screen.queryByText(t.toastRequest('deneb'))).not.toBeInTheDocument());
});

test('una conexión que se queda muda vuelve sola y saluda con la lista al día', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const withOrion = view({ incoming: [], friends: [...view().friends, { username: 'orion', level: 5, clan: null, presence: { status: 'online', activity: 'hub' }, since: '2026-11-12T08:00:00Z' }] });
  mockApi({ 'GET /galaxy/api/auth/me': () => jsonResponse(200, me), 'GET /galaxy/api/friends': () => jsonResponse(200, withOrion) });
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  const first = FakeSocket.last!;
  act(() => first.open());
  act(() => first.push({ type: 'hello', friends: view({ incoming: [] }) }));
  // Every 20 s it asks «are you there?»; an answer keeps it.
  act(() => vi.advanceTimersByTime(20_000));
  expect(pings(first)).toBe(1);
  act(() => first.push({ type: 'pong' }));
  act(() => vi.advanceTimersByTime(20_000));
  expect(pings(first)).toBe(2);
  expect(FakeSocket.last).toBe(first);
  // No answer this time: it is dropped and a new one opens a moment later.
  act(() => vi.advanceTimersByTime(10_000));
  expect(first.closed).toBe(true);
  expect(useLive.getState().dropped).toBe(true);
  act(() => vi.advanceTimersByTime(1_000));
  const second = FakeSocket.last!;
  expect(second).not.toBe(first);
  act(() => second.open());
  act(() => second.push({ type: 'hello', friends: withOrion }));
  act(() => useUi.getState().openFriends());
  const sheet = await screen.findByRole('dialog', { name: t.title });
  expect(await within(sheet).findByText('orion')).toBeInTheDocument();
});

test('al volver a la pestaña comprueba la conexión al momento', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mockApi({ 'GET /galaxy/api/auth/me': () => jsonResponse(200, me), 'GET /galaxy/api/friends': () => jsonResponse(200, view()) });
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  const ws = FakeSocket.last!;
  act(() => ws.open());
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(pings(ws)).toBe(1);
  // While it waits for that answer it does not ask again.
  act(() => window.dispatchEvent(new Event('online')));
  expect(pings(ws)).toBe(1);
  act(() => ws.push({ type: 'pong' }));
  act(() => window.dispatchEvent(new Event('online')));
  expect(pings(ws)).toBe(2);
});

test('una pestaña sustituida por otra más nueva calla y vuelve cuando se usa otra vez', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mockApi({ 'GET /galaxy/api/auth/me': () => jsonResponse(200, me), 'GET /galaxy/api/friends': () => jsonResponse(200, view()) });
  let state: DocumentVisibilityState = 'hidden';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state);
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  const ws = FakeSocket.last!;
  act(() => ws.open());
  act(() => ws.onclose?.({ code: 4008 }));
  act(() => vi.advanceTimersByTime(60_000));
  expect(FakeSocket.last).toBe(ws);
  expect(useLive.getState().dropped).toBe(false);
  // Still hidden: nothing.
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(FakeSocket.last).toBe(ws);
  // The player comes back to it: it connects again.
  state = 'visible';
  act(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(FakeSocket.last).not.toBe(ws);
});

test('si la lista ya se estaba pidiendo cuando llega un cambio, manda la respuesta nueva', async () => {
  const withOrion = view({ incoming: [], friends: [...view().friends, { username: 'orion', level: 5, clan: null, presence: { status: 'online', activity: 'hub' }, since: '2026-11-12T08:00:00Z' }] });
  let answerOld: (r: Response) => void = () => undefined;
  const old = new Promise<Response>((resolve) => {
    answerOld = resolve;
  });
  let calls = 0;
  mockApi({
    'GET /galaxy/api/auth/me': () => jsonResponse(200, me),
    // The first read hangs (it started before orion accepted); the next one already has him.
    'GET /galaxy/api/friends': (() => (++calls === 1 ? old : jsonResponse(200, withOrion))) as unknown as () => Response,
  });
  renderAt('/', shell);
  await waitFor(() => expect(FakeSocket.last).not.toBeNull());
  const ws = FakeSocket.last!;
  act(() => ws.open());
  act(() => ws.push({ type: 'hello', friends: view({ incoming: [] }) }));
  act(() => ws.push({ type: 'friends', reason: 'request', username: 'deneb' }));
  await waitFor(() => expect(calls).toBe(1));
  act(() => ws.push({ type: 'friends', reason: 'accepted', username: 'orion' }));
  await waitFor(() => expect(calls).toBe(2));
  await act(async () => answerOld(jsonResponse(200, view({ incoming: [] }))));
  act(() => useUi.getState().openFriends());
  const sheet = await screen.findByRole('dialog', { name: t.title });
  expect(await within(sheet).findByText('orion')).toBeInTheDocument();
});
