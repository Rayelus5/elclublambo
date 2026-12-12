import { EventEmitter } from 'node:events';
import type { LiveEvent } from '@galaxy/shared';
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

test('el socket de más de una cuenta cierra el más antiguo con 4008', () => {
  const socks = Array.from({ length: LIVE_SOCKETS_PER_ACCOUNT + 1 }, sock);
  for (const s of socks) join(s, 'a');
  expect(socks[0]!.closed).toBe(4008);
  expect(socks.slice(1).every((s) => s.closed === null)).toBe(true);
  expect(hub.size()).toBe(LIVE_SOCKETS_PER_ACCOUNT);
});
