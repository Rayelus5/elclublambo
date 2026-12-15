import { EventEmitter } from 'node:events';
import { type LiveEvent, RECONNECT_NOW } from '@galaxy/shared';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { WebSocket } from 'ws';
import { LIVE_SOCKETS_PER_ACCOUNT, LiveHub } from '../../src/realtime/live-hub';

// The live socket stays honest (plan «amigos en vivo», 2026-12-12): a socket that stopped answering (a laptop that
// slept, a network that changed) is dropped instead of swallowing the events meant for its player, and the client can
// ask «are you there?» at any moment and hear back.

class FakeSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  sent: string[] = [];
  pings = 0;
  closed: number | null = null;
  terminated = false;
  send(data: string) {
    this.sent.push(data);
  }
  ping() {
    this.pings += 1;
  }
  close(code: number) {
    this.closed = code;
    this.readyState = 3;
  }
  terminate() {
    this.terminated = true;
    this.readyState = 3;
    this.emit('close');
  }
  events(): LiveEvent[] {
    return this.sent.map((s) => JSON.parse(s) as LiveEvent);
  }
}

const sock = () => new FakeSocket();
const asWs = (s: FakeSocket) => s as unknown as WebSocket;

let friends: Record<string, string[]>;
let hub: LiveHub;

beforeEach(() => {
  vi.useFakeTimers();
  friends = { a: ['b'], b: ['a'] };
  hub = new LiveHub({ friendsOf: async (id) => friends[id] ?? [], showsStatus: async () => true });
});
afterEach(() => vi.useRealTimers());

const join = (s: FakeSocket, id: string, onMessage: (raw: string) => void = () => undefined) =>
  hub.add(asWs(s), { accountId: id, username: id.toUpperCase(), sessionId: `s-${id}` }, onMessage);

test('un socket que deja de contestar tres rondas seguidas se cierra y su jugador sale de conectados tras la gracia', async () => {
  const a = sock();
  const b = sock();
  join(a, 'a');
  join(b, 'b');
  // First round: both are pinged; only b answers.
  vi.advanceTimersByTime(25_000);
  expect(a.pings).toBe(1);
  expect(b.pings).toBe(1);
  b.emit('pong');
  // Two silent rounds are forgiven (pongs lost on the way, a hidden tab asking once a minute): a is pinged again.
  for (const round of [2, 3]) {
    vi.advanceTimersByTime(25_000);
    expect(a.terminated).toBe(false);
    expect(a.pings).toBe(round);
    b.emit('pong');
  }
  // Fourth round: a never answered three times in a row, so it is dropped; b is pinged again.
  vi.advanceTimersByTime(25_000);
  expect(a.terminated).toBe(true);
  expect(b.terminated).toBe(false);
  expect(b.pings).toBe(4);
  expect(hub.size()).toBe(1);
  // a is still online during the grace (a reload does not flicker), then its friend hears it went offline.
  expect(hub.isOnline('a')).toBe(true);
  b.sent = [];
  await vi.advanceTimersByTimeAsync(8_000);
  expect(hub.isOnline('a')).toBe(false);
  expect(b.events()).toContainEqual({ type: 'presence', username: 'A', presence: { status: 'offline' } });
});

test('una pestaña oculta que solo pregunta una vez por minuto nunca se cae aunque se pierdan los pongs del protocolo', () => {
  const a = sock();
  join(a, 'a');
  // Its own «are you there?» once a minute (a hidden tab's throttled timer), never a protocol pong: ten minutes. Just
  // before a round, the worst moment: the next two rounds hear nothing.
  for (let s = 0; s < 600; s += 5) {
    if (s % 60 === 20) a.emit('message', JSON.stringify({ type: 'ping' }));
    vi.advanceTimersByTime(5_000);
  }
  expect(a.terminated).toBe(false);
  expect(hub.size()).toBe(1);
});

test('un mensaje del cliente también cuenta como señal de vida', () => {
  const a = sock();
  join(a, 'a');
  vi.advanceTimersByTime(25_000);
  a.emit('message', JSON.stringify({ type: 'activity', activity: 'hub' }));
  vi.advanceTimersByTime(25_000);
  expect(a.terminated).toBe(false);
});

test('el cliente pregunta si sigue conectado y el servidor le contesta al momento, sin pasarlo a las rutas', () => {
  const a = sock();
  const heard: string[] = [];
  join(a, 'a', (raw) => heard.push(raw));
  a.emit('message', JSON.stringify({ type: 'ping' }));
  expect(a.events()).toEqual([{ type: 'pong' }]);
  expect(heard).toEqual([]);
});

test('si todas sus pestañas están igual, la cuarta de una cuenta cierra la más antigua con 4008', () => {
  const socks = Array.from({ length: LIVE_SOCKETS_PER_ACCOUNT + 1 }, sock);
  for (const s of socks) join(s, 'a');
  expect(socks[0]!.closed).toBe(4008);
  expect(socks.slice(1).every((s) => s.closed === null)).toBe(true);
  expect(hub.size()).toBe(LIVE_SOCKETS_PER_ACCOUNT);
});

// Plan «pulir los detalles» (2026-12-12): a fourth tab never closes the one in use if another is a better pick: first
// one that stopped answering, then a hidden tab (its own pings say so), then the one heard from longest ago.
const HIDDEN_PING = JSON.stringify({ type: 'ping', hidden: true });
const PLAIN_PING = JSON.stringify({ type: 'ping' });

test('el cuarto socket cierra primero el que ha dejado de contestar, aunque no sea el más antiguo', () => {
  const socks = Array.from({ length: LIVE_SOCKETS_PER_ACCOUNT }, sock);
  for (const s of socks) join(s, 'a');
  vi.advanceTimersByTime(25_000);
  socks[0]!.emit('pong');
  socks[2]!.emit('pong');
  const fourth = sock();
  join(fourth, 'a');
  expect(socks[1]!.closed).toBe(4008);
  expect([socks[0], socks[2], fourth].every((s) => s!.closed === null)).toBe(true);
});

test('si todos contestan, el cuarto socket cierra una pestaña oculta antes que la que se usa', () => {
  const socks = Array.from({ length: LIVE_SOCKETS_PER_ACCOUNT }, sock);
  for (const s of socks) join(s, 'a');
  vi.advanceTimersByTime(5_000);
  socks[0]!.emit('message', PLAIN_PING);
  socks[1]!.emit('message', HIDDEN_PING);
  socks[2]!.emit('message', PLAIN_PING);
  join(sock(), 'a');
  expect(socks[1]!.closed).toBe(4008);
  expect(socks[0]!.closed).toBeNull();
  // Its «are you there?» is answered all the same.
  expect(socks[1]!.sent).toContain(JSON.stringify({ type: 'pong' }));
});

test('si ninguna está oculta, el cuarto socket cierra la que hace más que no se oye', () => {
  const socks = Array.from({ length: LIVE_SOCKETS_PER_ACCOUNT }, sock);
  for (const s of socks) join(s, 'a');
  vi.advanceTimersByTime(5_000);
  socks[0]!.emit('message', PLAIN_PING);
  vi.advanceTimersByTime(1_000);
  socks[2]!.emit('message', PLAIN_PING);
  join(sock(), 'a');
  expect(socks[1]!.closed).toBe(4008);
  expect(socks[0]!.closed).toBeNull();
  expect(socks[2]!.closed).toBeNull();
});

test('una pestaña que estuvo oculta y vuelve deja de ser la que se cierra', () => {
  const socks = Array.from({ length: LIVE_SOCKETS_PER_ACCOUNT }, sock);
  for (const s of socks) join(s, 'a');
  vi.advanceTimersByTime(5_000);
  socks[0]!.emit('message', HIDDEN_PING);
  socks[0]!.emit('message', PLAIN_PING);
  socks[1]!.emit('message', HIDDEN_PING);
  socks[2]!.emit('message', PLAIN_PING);
  join(sock(), 'a');
  expect(socks[1]!.closed).toBe(4008);
  expect(socks[0]!.closed).toBeNull();
});

test('si la base de datos falla al avisar a los amigos de que alguien se va, el servidor sigue en pie', async () => {
  const errors: string[] = [];
  hub = new LiveHub({
    friendsOf: async () => ['b'],
    showsStatus: () => Promise.reject(new Error('timeout exceeded when trying to connect')),
    log: { error: (_o, m) => errors.push(m) },
  });
  const unhandled: unknown[] = [];
  const onUnhandled = (e: unknown) => unhandled.push(e);
  process.on('unhandledRejection', onUnhandled);
  try {
    const a = sock();
    join(a, 'a');
    a.emit('close');
    await vi.advanceTimersByTimeAsync(10_000);
    vi.useRealTimers();
    await new Promise((r) => setTimeout(r, 20));
    expect(unhandled).toEqual([]);
    expect(errors).toContain('presence_failed');
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

// Blue/green deploys (scaling step 4b): the draining color sends every live socket to the new one with «reconnect
// now». Its players are not leaving, so their friends hear nothing; a socket that still reaches it is moved too.
test('mover los sockets los cierra con el código de reconectar ya y no avisa a los amigos de que te has ido', async () => {
  const friendsOf = vi.fn(async (id: string) => friends[id] ?? []);
  hub = new LiveHub({ friendsOf, showsStatus: async () => true });
  const a = sock();
  const b = sock();
  join(a, 'a');
  join(b, 'b');
  await vi.advanceTimersByTimeAsync(0);
  const asked = friendsOf.mock.calls.length;
  hub.moveAll();
  expect(a.closed).toBe(RECONNECT_NOW);
  expect(b.closed).toBe(RECONNECT_NOW);
  a.emit('close');
  b.emit('close');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(friendsOf.mock.calls.length).toBe(asked);
  expect(hub.isOnline('a')).toBe(false);
});

test('un socket que llega después de mover también se cierra con ese código', () => {
  hub.moveAll();
  const late = sock();
  join(late, 'a');
  expect(late.closed).toBe(RECONNECT_NOW);
  expect(hub.isOnline('a')).toBe(false);
});

test('el código de reconectar ya es 4012', () => {
  expect(RECONNECT_NOW).toBe(4012);
});

// Review of 2026-12-15: signing out frees the waiting room's seat at once, so the account leaves «online» at once too
// (no grace: it chose to go), unless another of its devices is still connected.
test('cerrar sesión saca a la cuenta de conectados al momento y sus amigos lo oyen ya', async () => {
  const a = sock();
  const b = sock();
  hub.add(asWs(a), { accountId: 'a', username: 'A', sessionId: 's-a' }, () => undefined);
  join(b, 'b');
  await vi.advanceTimersByTimeAsync(0);
  b.sent.length = 0;
  hub.dropSession('s-a');
  expect(hub.onlineIds().has('a')).toBe(false);
  await vi.advanceTimersByTimeAsync(0);
  expect(b.events()).toContainEqual({ type: 'presence', username: 'A', presence: { status: 'offline' } });
});

test('cerrar sesión en un dispositivo no saca a la cuenta si sigue en otro', async () => {
  const a1 = sock();
  const a2 = sock();
  hub.add(asWs(a1), { accountId: 'a', username: 'A', sessionId: 's-1' }, () => undefined);
  hub.add(asWs(a2), { accountId: 'a', username: 'A', sessionId: 's-2' }, () => undefined);
  hub.dropSession('s-1');
  expect(hub.onlineIds().has('a')).toBe(true);
  expect(a2.closed).toBeNull();
});

// Blue/green deploys' minors (M3, 2026-12-15): once the old color has moved its sockets, what it still tells (a room's
// chat during a handover) goes to the active color through Postgres, and the active one hands it to its sockets.
const FRIENDS: LiveEvent = { type: 'friends', reason: 'request', username: 'c' };

test('tras mover los sockets, lo que el color viejo avisa se reenvía al color activo', () => {
  const forwarded: [string[], LiveEvent][] = [];
  hub = new LiveHub({ friendsOf: async () => [], showsStatus: async () => true, forward: (to, e) => forwarded.push([to, e]) });
  const a = sock();
  join(a, 'a');
  hub.send('a', FRIENDS);
  expect(a.events()).toEqual([FRIENDS]);
  expect(forwarded).toEqual([]);
  hub.moveAll();
  hub.sendMany(['a', 'b', 'a'], FRIENDS);
  expect(forwarded).toEqual([[['a', 'b'], FRIENDS]]);
});

test('lo que llega del color viejo se entrega a los sockets de aquí, y un color que también se movió no lo reenvía', () => {
  const forwarded: unknown[] = [];
  hub = new LiveHub({ friendsOf: async () => [], showsStatus: async () => true, forward: (...x) => forwarded.push(x) });
  const a = sock();
  join(a, 'a');
  hub.deliver(['a'], FRIENDS);
  expect(a.events()).toEqual([FRIENDS]);
  hub.moveAll();
  hub.deliver(['a'], FRIENDS);
  expect(forwarded).toEqual([]);
});

test('un color que ya movió sus sockets no anuncia presencia: sus jugadores siguen conectados en el activo', async () => {
  const forwarded: [string[], LiveEvent][] = [];
  hub = new LiveHub({ friendsOf: async (id) => friends[id] ?? [], showsStatus: async () => true, forward: (to, e) => forwarded.push([to, e]) });
  const a = sock();
  join(a, 'a');
  await vi.advanceTimersByTimeAsync(0);
  hub.moveAll();
  a.emit('close');
  // A room change or a run's end on this color still asks to announce its members.
  await hub.announce('a');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(forwarded.filter(([, e]) => e.type === 'presence')).toEqual([]);
});
