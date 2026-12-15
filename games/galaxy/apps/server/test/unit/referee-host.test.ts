import { COOP_SUM_EVERY, coopRulesOf, parseConfig } from '@galaxy/shared';
import { DEFAULT_CONTENT, MOVE } from '@galaxy/sim';
import { afterEach, expect, test, vi } from 'vitest';
import { CoopRun } from '../../src/coop/relay';
import { RefereeHost } from '../../src/referee/host';
import type { RefereeIn, RefereeOut, RunInit } from '../../src/referee/protocol';

// Scaling step 4a: the referee of a group run inside a worker thread. The same CoopRun plays there, with sockets that
// only note what they send; what they send leaves in one batch per turn, and the main thread asks for logs and hears
// how runs end, fail and desync.

const T0 = 1_000_000;

function init(id: string, n = 2): RunInit {
  const players = Array.from({ length: n }, (_, i) => ({ username: `p${i}`, probe: 'lumen', relics: [], bonuses: [], variant: null }));
  const base = { id, seed: '424242', sector: 'outer-nebula', anomaly: null, content: DEFAULT_CONTENT, contentVersion: 0, rules: coopRulesOf(parseConfig('coop', {})), players, startedAt: new Date(T0).toISOString() };
  const slots = players.map((p, i) => ({ accountId: `a${i}`, username: p.username, runRowId: `row${i}` }));
  return { id, roomId: `room-${id}`, base, slots, t0: T0, gate: { waitMs: 0, countdownMs: 0 } };
}

function host() {
  const batches: RefereeOut[][] = [];
  const h = new RefereeHost((b) => batches.push(b), { manual: true });
  const out = () => batches.flat();
  const send = (...msgs: RefereeIn[]) => h.handle(msgs);
  /** Pumps every 16 ms from `from` to `to`; returns the next time. */
  const pump = (from: number, to: number) => {
    let t = from;
    for (; t <= to; t += 16) send({ t: 'pump', now: t });
    return t;
  };
  const to = (sock: number) => out().flatMap((m) => (m.t === 'send' && m.socks.includes(sock) ? [JSON.parse(m.data) as { t: string } & Record<string, unknown>] : []));
  return { h, batches, out, send, pump, to };
}

/** Two players in, both attached (sockets 1 and 2). */
function twoIn(id = 'r1') {
  const x = host();
  x.send({ t: 'start', run: init(id) }, { t: 'attach', run: id, slot: 0, sock: 1, now: T0 }, { t: 'attach', run: id, slot: 1, sock: 2, now: T0 });
  return x;
}

afterEach(() => vi.restoreAllMocks());

test('al entrar un jugador recibe el hola de la partida', () => {
  const x = host();
  x.send({ t: 'start', run: init('r1') }, { t: 'attach', run: 'r1', slot: 0, sock: 1, now: T0 });
  expect(x.to(1)[0]).toMatchObject({ t: 'hello', to: 0 });
  // One batch for the whole turn.
  expect(x.batches).toHaveLength(1);
});

test('las entradas se sellan y salen en lotes', () => {
  const x = twoIn();
  x.send({ t: 'msg', run: 'r1', slot: 1, m: { t: 'in', mx: 1, my: 0, aim: -1 }, now: T0 });
  x.pump(T0, T0 + 1000);
  const ev = x.to(1).filter((m) => m.t === 'f').flatMap((m) => m.ev as number[]);
  const moves = [];
  for (let i = 0; i + 5 < ev.length; i += 6) if (ev[i + 2] === MOVE) moves.push(ev.slice(i, i + 6));
  expect(moves).toEqual([[1, 1, MOVE, 1, 0, -1]]);
});

test('un mismo envío a varios sockets sale una vez', () => {
  const x = twoIn();
  x.pump(T0, T0 + 500);
  const frames = x.out().filter((m) => m.t === 'send' && (JSON.parse(m.data) as { t: string }).t === 'f');
  expect(frames.length).toBeGreaterThan(0);
  for (const f of frames) expect(f.t === 'send' && [...f.socks].sort()).toEqual([1, 2]);
});

test('si todos se van, la partida termina con su vista y su registro', () => {
  const x = twoIn();
  let t = x.pump(T0, T0 + 500);
  x.send({ t: 'leave', run: 'r1', slot: 0 }, { t: 'leave', run: 'r1', slot: 1 });
  t = x.pump(t, t + 500);
  const end = x.out().find((m) => m.t === 'end');
  expect(end).toMatchObject({ t: 'end', run: 'r1' });
  if (end?.t !== 'end') throw new Error('no end');
  expect(end.ending.view.status).toBe('dead');
  expect(end.ending.closed).toBeGreaterThan(0);
  // The last frames went out before the end, in the same order.
  const out = x.out();
  const lastFrame = out.map((m) => m.t === 'send' && (JSON.parse(m.data) as { t: string }).t === 'f').lastIndexOf(true);
  expect(lastFrame).toBeLessThan(out.indexOf(end));
  expect(() => x.send({ t: 'msg', run: 'r1', slot: 0, m: { t: 'in', mx: 1, my: 0, aim: -1 }, now: t })).not.toThrow();
  expect(x.out().filter((m) => m.t === 'end')).toHaveLength(1);
});

test('una partida que falla al avanzar se aparta sin tirar las demás', () => {
  const pump = CoopRun.prototype.pump;
  vi.spyOn(CoopRun.prototype, 'pump').mockImplementation(function (this: CoopRun, now: number) {
    if (this.id === 'bad' && now > T0 + 200) throw new Error('boom');
    return pump.call(this, now);
  });
  const x = twoIn('good');
  x.send({ t: 'start', run: init('bad') }, { t: 'attach', run: 'bad', slot: 0, sock: 3, now: T0 });
  x.pump(T0, T0 + 600);
  const dropped = x.out().filter((m) => m.t === 'dropped');
  expect(dropped).toHaveLength(1);
  expect(dropped[0]).toMatchObject({ t: 'dropped', run: 'bad', err: 'Error' });
  if (dropped[0]?.t !== 'dropped') throw new Error('no drop');
  expect(dropped[0].snap?.closed).toBeGreaterThan(0);
  const before = x.to(1).length;
  x.pump(T0 + 608, T0 + 900);
  expect(x.to(1).length).toBeGreaterThan(before);
});

test('una suma distinta avisa de la desincronización', () => {
  const x = twoIn();
  const t = x.pump(T0, T0 + (COOP_SUM_EVERY + 20) * (1000 / 60));
  x.send({ t: 'msg', run: 'r1', slot: 0, m: { t: 'sum', tick: COOP_SUM_EVERY, h: 'otro' }, now: t });
  expect(x.out().find((m) => m.t === 'desync')).toEqual({ t: 'desync', run: 'r1', slot: 0, tick: COOP_SUM_EVERY });
  expect(x.to(1).filter((m) => m.t === 'desync')).toEqual([{ t: 'desync', tick: COOP_SUM_EVERY }]);
});

test('el hilo principal puede pedir el registro', () => {
  const x = twoIn();
  x.pump(T0, T0 + 500);
  x.send({ t: 'snapshot', id: 7, run: 'r1' }, { t: 'snapshot', id: 8, run: 'nadie' });
  const snaps = x.out().filter((m) => m.t === 'snapshot');
  expect(snaps[0]).toMatchObject({ t: 'snapshot', id: 7 });
  if (snaps[0]?.t !== 'snapshot') throw new Error('no snapshot');
  expect(snaps[0].snap?.closed).toBeGreaterThan(20);
  expect(snaps[0].snap?.log).toBeInstanceOf(Uint8Array);
  expect(snaps[1]).toEqual({ t: 'snapshot', id: 8, snap: null });
});

test('al olvidar una partida deja de avanzar', () => {
  const x = twoIn();
  const t = x.pump(T0, T0 + 200);
  x.send({ t: 'forget', run: 'r1' });
  const before = x.out().length;
  x.pump(t, t + 500);
  expect(x.out().length).toBe(before);
});

test('las cifras salen cada segundo', () => {
  const x = twoIn();
  x.pump(T0, T0 + 1100);
  const stats = x.out().filter((m) => m.t === 'stats');
  expect(stats).toHaveLength(1);
  if (stats[0]?.t !== 'stats') throw new Error('no stats');
  expect(stats[0].runs).toEqual([{ run: 'r1', coreShare: expect.any(Number), p99: expect.any(Number) }]);
});

test('una partida que no puede empezar se aparta sin tirar el hilo', () => {
  const x = twoIn('good');
  const bad = init('bad');
  expect(() => x.send({ t: 'start', run: { ...bad, base: { ...bad.base, sector: 'no-existe' } } })).not.toThrow();
  expect(x.out().find((m) => m.t === 'dropped')).toMatchObject({ t: 'dropped', run: 'bad', snap: null });
  const before = x.to(1).length;
  x.pump(T0, T0 + 300);
  expect(x.to(1).length).toBeGreaterThan(before);
});

test('un mensaje que no se entiende no tira el hilo', () => {
  const x = twoIn();
  expect(() => x.send({ t: 'start', run: null } as unknown as RefereeIn)).not.toThrow();
  const before = x.to(1).length;
  x.pump(T0, T0 + 300);
  expect(x.to(1).length).toBeGreaterThan(before);
});

test('el final dice quién se fue de la partida según el árbitro', () => {
  const x = twoIn();
  const t = x.pump(T0, T0 + 300);
  x.send({ t: 'leave', run: 'r1', slot: 1 }, { t: 'leave', run: 'r1', slot: 0 });
  x.pump(t, t + 2000);
  const end = x.out().find((m) => m.t === 'end');
  if (end?.t !== 'end') throw new Error('no end');
  expect(end.ending.left).toEqual([true, true]);
});

test('al apagar, la foto deja la partida quieta en su hilo', () => {
  const x = twoIn();
  const t = x.pump(T0, T0 + 500);
  x.send({ t: 'snapshot', id: 9, run: 'r1', stop: true });
  const snap = x.out().find((m) => m.t === 'snapshot');
  if (snap?.t !== 'snapshot') throw new Error('no snapshot');
  expect(snap.snap?.closed).toBeGreaterThan(20);
  const frames = x.to(1).length;
  x.pump(t, t + 500);
  expect(x.to(1).length).toBe(frames);
  x.send({ t: 'snapshot', id: 10, run: 'r1' });
  expect(x.out().filter((m) => m.t === 'snapshot')[1]).toEqual({ t: 'snapshot', id: 10, snap: null });
});
