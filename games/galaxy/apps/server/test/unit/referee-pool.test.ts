import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { COOP_SUM_EVERY, coopRulesOf, parseConfig } from '@galaxy/shared';
import { DEFAULT_CONTENT, stateHash } from '@galaxy/sim';
import { afterEach, expect, test } from 'vitest';
import { CoopRun, type PlaySocket, type RunEnding, type RunSnapshot } from '../../src/coop/relay';
import { RefereePool, refereeWorkers, type RunHandlers } from '../../src/referee/pool';
import type { RunInit } from '../../src/referee/protocol';
import { buildRefereeWorker } from '../referee-bundle';

// Scaling step 4a: the group runs' referees spread over worker threads. How many threads, each run on the least busy
// one, the same scripted run giving the same frames, hashes and pay on the main thread and in a thread, a dead thread's
// runs dropped (recover() pays them) and the thread back, and nothing left hanging on close.

const T0 = 1_000_000;
const STEP = 16;
let pools: RefereePool[] = [];
afterEach(async () => {
  await Promise.all(pools.map((p) => p.close()));
  pools = [];
});

function init(id: string, n = 2): RunInit {
  const players = Array.from({ length: n }, (_, i) => ({ username: `p${i}`, probe: 'lumen', relics: [], bonuses: [], variant: null }));
  const base = { id, seed: '424242', sector: 'outer-nebula', anomaly: null, content: DEFAULT_CONTENT, contentVersion: 0, rules: coopRulesOf(parseConfig('coop', {})), players, startedAt: new Date(T0).toISOString() };
  const slots = players.map((p, i) => ({ accountId: `a${i}`, username: p.username, runRowId: `row${i}` }));
  return { id, roomId: `room-${id}`, base, slots, t0: T0, gate: { waitMs: 0, countdownMs: 0 } };
}

const socket = () => ({ readyState: 1, sent: [] as string[], send(d: string) { this.sent.push(d); }, close() { this.readyState = 3; } });

/** Handlers that note what they hear, and a promise for the end. */
function listen() {
  let done!: (e: RunEnding) => void;
  const ended = new Promise<RunEnding>((r) => (done = r));
  const heard = { dropped: [] as (RunSnapshot | null)[], errs: [] as (string | null)[], desync: [] as [number, number][] };
  const h: RunHandlers = {
    ended: (e) => done(e),
    dropped: (s, err) => {
      heard.dropped.push(s);
      heard.errs.push(err);
    },
    desync: (slot, tick) => heard.desync.push([slot, tick]),
  };
  return { h, ended, heard };
}

async function pool(size: number) {
  const p = new RefereePool({ size, url: await buildRefereeWorker(), manual: true });
  pools.push(p);
  return p;
}

const until = async (ok: () => boolean, ms = 10_000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

/** The sealed events a socket got in its frames. */
const frames = (s: ReturnType<typeof socket>) => s.sent.map((d) => JSON.parse(d) as { t: string; ev?: number[] }).filter((m) => m.t === 'f').flatMap((m) => m.ev!);

test('cuántos hilos', () => {
  expect(refereeWorkers(undefined, 4)).toBe(2);
  expect(refereeWorkers(undefined, 2)).toBe(1);
  expect(refereeWorkers('', 16)).toBe(14);
  expect(refereeWorkers('0', 8)).toBe(0);
  expect(refereeWorkers('3', 8)).toBe(3);
  expect(refereeWorkers('x', 4)).toBe(2);
  expect(refereeWorkers('-1', 4)).toBe(2);
  expect(refereeWorkers('1.5', 4)).toBe(2);
});

test('cada partida va al hilo con menos partidas', async () => {
  const p = await pool(2);
  for (const id of ['a', 'b', 'c']) p.start(init(id), listen().h);
  expect([...p.load()].sort()).toEqual([1, 2]);
});

test('la misma partida guionizada da lo mismo en el hilo principal y en un hilo', { timeout: 60_000 }, async () => {
  // The script: inputs at fixed turns, a dash, the clients' sums and everyone leaving.
  type Engine = { attach(slot: number, s: PlaySocket, now: number): void; input(slot: number, mx: number, my: number, aim: number): void; dash(slot: number, a: number): void; sum(slot: number, tick: number, h: string): void; leave(slot: number): void; pump(now: number): void };
  const hashes = new Map<number, string>();
  const script = (e: Engine, s0: PlaySocket, s1: PlaySocket, turns: number) => {
    e.attach(0, s0, T0);
    e.attach(1, s1, T0);
    for (let k = 0; k < turns; k++) {
      if (k === 10) e.input(0, 1, 0, -1);
      if (k === 200) e.input(1, 0, 1, 0.5);
      if (k === 300) e.dash(0, 1.2);
      if (k === 330) e.sum(0, COOP_SUM_EVERY, hashes.get(COOP_SUM_EVERY)!);
      if (k === 450) e.input(0, -1, -1, 2);
      if (k === 650) e.sum(1, 2 * COOP_SUM_EVERY, hashes.get(2 * COOP_SUM_EVERY)!);
      if (k === 700) e.input(1, 0, 0, -1);
      if (k === 900) {
        e.leave(0);
        e.leave(1);
      }
      e.pump(T0 + k * STEP);
    }
  };

  // On the main thread, as with REFEREE_WORKERS=0.
  const inline = new CoopRun('r', 'room-r', init('r').base, init('r').slots, T0, { waitMs: 0, countdownMs: 0 });
  let inlineEnd: RunEnding | null = null;
  const a0 = socket();
  script(
    {
      attach: (slot, s, now) => inline.attach(slot, s, now),
      input: (slot, mx, my, aim) => inline.input(slot, mx, my, aim),
      dash: (slot, a) => inline.dash(slot, a),
      sum: (slot, tick, h) => expect(inline.sum(slot, tick, h)).toBe('ok'),
      leave: (slot) => inline.leave(slot),
      pump: (now) => {
        if (inline.ended) return;
        if (inline.pump(now)) inlineEnd = inline.ending();
        if (inline.referee.tick % COOP_SUM_EVERY === 0) hashes.set(inline.referee.tick, stateHash(inline.referee));
      },
    },
    a0,
    socket(),
    1000,
  );
  expect(inlineEnd).not.toBeNull();

  // In a thread.
  const p = await pool(1);
  const { h, ended, heard } = listen();
  const remote = p.start(init('r'), h);
  const b0 = socket();
  script(
    {
      attach: (slot, s, now) => remote.attach(slot, s, now),
      input: (slot, mx, my, aim) => remote.input(slot, mx, my, aim),
      dash: (slot, a) => remote.dash(slot, a),
      sum: (slot, tick, hash) => remote.sum(slot, tick, hash),
      leave: (slot) => remote.leave(slot),
      pump: (now) => p.tick(now),
    },
    b0,
    socket(),
    1000,
  );
  const end = await ended;
  expect(frames(a0).length).toBeGreaterThan(5 * 6);
  expect(frames(b0)).toEqual(frames(a0));
  expect(end.view).toEqual(inlineEnd!.view);
  expect(end.log).toEqual(inlineEnd!.log);
  expect(end.gone).toEqual(inlineEnd!.gone);
  expect(end.playersByLayer).toEqual(inlineEnd!.playersByLayer);
  expect(end.idle).toEqual(inlineEnd!.idle);
  expect(heard.desync).toEqual([]);
  expect(remote.ended).toBe(true);
});

test('si un hilo muere, sus partidas se dan por caídas y el hilo vuelve', { timeout: 30_000 }, async () => {
  const p = await pool(2);
  const one = listen();
  const two = listen();
  const runs = [p.start(init('uno'), one.h), p.start(init('dos'), two.h)];
  // Both threads answer (they had started: a death after that brings the thread back at once).
  await Promise.all(runs.map((r) => r.snapshot()));
  const victim = p.workerOf('uno');
  p.kill(victim);
  await until(() => one.heard.dropped.length === 1);
  expect(one.heard.dropped).toEqual([null]);
  expect(two.heard.dropped).toEqual([]);
  expect(p.size()).toBe(2);
  // The thread is back: a new run plays on it.
  const three = listen();
  const run = p.start(init('tres'), three.h);
  expect(p.workerOf('tres')).toBe(victim);
  const s = socket();
  run.attach(0, s, T0);
  await until(() => s.sent.length > 0);
  expect(JSON.parse(s.sent[0]!)).toMatchObject({ t: 'hello' });
});

test('al cerrar, nada se queda colgado', async () => {
  const p = await pool(1);
  const run = p.start(init('r'), listen().h);
  const snap = expect(run.snapshot()).rejects.toThrow('closed');
  await p.close();
  await snap;
  await expect(run.snapshot()).rejects.toThrow();
});

test('el hilo principal pide el registro de una partida en un hilo', { timeout: 30_000 }, async () => {
  const p = await pool(1);
  const run = p.start(init('r'), listen().h);
  run.attach(0, socket(), T0);
  for (let k = 0; k < 120; k++) p.tick(T0 + k * STEP);
  const snap = await run.snapshot();
  expect(snap.closed).toBeGreaterThan(100);
  expect(snap.log).toBeInstanceOf(Uint8Array);
});

let fakes = 0;
/** A worker of our own making, to play a thread that hangs or never starts. */
function fake(code: string): URL {
  const file = path.join(tmpdir(), `referee-fake-${process.pid}-${fakes++}.mjs`);
  writeFileSync(file, code);
  return pathToFileURL(file);
}

test('un hilo que arranca avisa de que está listo', { timeout: 30_000 }, async () => {
  const p = await pool(1);
  await until(() => p.up());
});

test('un hilo que se cuelga se da por muerto y sus partidas se cortan', { timeout: 30_000 }, async () => {
  const url = fake(`import { parentPort } from 'node:worker_threads';
parentPort.postMessage([{ t: 'ready' }]);
parentPort.on('message', () => { for (;;) {} });`);
  const errors: string[] = [];
  const p = new RefereePool({ size: 1, url, hangMs: 400, log: { error: (_o, m) => errors.push(m) } });
  pools.push(p);
  await until(() => p.up());
  const one = listen();
  p.start(init('uno'), one.h);
  await until(() => one.heard.dropped.length === 1, 5000);
  expect(one.heard.dropped).toEqual([null]);
  expect(errors).toContain('referee_thread_hung');
});

test('un hilo que trabaja no se da por colgado', { timeout: 30_000 }, async () => {
  const p = new RefereePool({ size: 1, url: await buildRefereeWorker(), hangMs: 2500 });
  pools.push(p);
  await until(() => p.up());
  const one = listen();
  const run = p.start(init('uno'), one.h);
  run.attach(0, socket(), Date.now());
  await new Promise((r) => setTimeout(r, 4000));
  expect(one.heard.dropped).toEqual([]);
});

test('un hilo que no arranca se reintenta cada vez más despacio', { timeout: 30_000 }, async () => {
  const errors: string[] = [];
  const p = new RefereePool({ size: 1, url: fake(`throw new Error('roto');`), log: { error: (_o, m) => errors.push(m) } });
  pools.push(p);
  await new Promise((r) => setTimeout(r, 1800));
  const died = errors.filter((m) => m === 'referee_thread_died').length;
  expect(died).toBeGreaterThanOrEqual(1);
  expect(died).toBeLessThanOrEqual(3);
  expect(p.up()).toBe(false);
});

test('un mensaje que no se puede pasar al hilo aparta solo su partida, con su log', { timeout: 30_000 }, async () => {
  const errors: { o: object; m: string }[] = [];
  const p = new RefereePool({ size: 1, url: await buildRefereeWorker(), manual: true, log: { error: (o, m) => errors.push({ o, m }) } });
  pools.push(p);
  await until(() => p.up());
  const one = listen();
  const two = listen();
  const bad = p.start(init('uno'), one.h);
  const good = p.start(init('dos'), two.h);
  const s = socket();
  // A function cannot cross to a thread (DataCloneError); it travels in the same batch as the good run's message.
  bad.input(0, (() => 1) as never, 0, 0);
  good.attach(0, s, T0);
  await until(() => one.heard.dropped.length === 1);
  expect(one.heard.errs).toEqual(['DataCloneError']);
  expect(errors.map((e) => e.m)).toContain('referee_post_failed');
  await until(() => s.sent.length > 0);
  expect(JSON.parse(s.sent[0]!)).toMatchObject({ t: 'hello' });
  expect(two.heard.dropped).toEqual([]);
  expect(p.size()).toBe(1);
});

test('si un hilo muere deja un solo log con su error, y sus partidas caen sin el suyo', { timeout: 30_000 }, async () => {
  const errors: { o: Record<string, unknown>; m: string }[] = [];
  const p = new RefereePool({ size: 1, url: await buildRefereeWorker(), manual: true, log: { error: (o, m) => errors.push({ o: o as Record<string, unknown>, m }) } });
  pools.push(p);
  const one = listen();
  const two = listen();
  const runs = [p.start(init('uno'), one.h), p.start(init('dos'), two.h)];
  await Promise.all(runs.map((r) => r.snapshot()));
  p.kill(0);
  await until(() => one.heard.dropped.length === 1 && two.heard.dropped.length === 1);
  expect([...one.heard.errs, ...two.heard.errs]).toEqual([null, null]);
  const died = errors.filter((e) => e.m === 'referee_thread_died');
  expect(died).toHaveLength(1);
  expect(died[0]!.o).toMatchObject({ thread: 0, runs: 2, err: 'exit 1' });
});

test('una partida que falla en su hilo pasa su error', { timeout: 30_000 }, async () => {
  const p = await pool(1);
  const one = listen();
  const broken = init('mala');
  p.start({ ...broken, base: { ...broken.base, content: undefined as never } }, one.h);
  await until(() => one.heard.dropped.length === 1);
  expect(one.heard.errs).toEqual(['TypeError']);
});

test('la foto al apagar deja la partida quieta en su hilo', { timeout: 30_000 }, async () => {
  const p = await pool(1);
  const run = p.start(init('r'), listen().h);
  const s = socket();
  run.attach(0, s, T0);
  for (let k = 0; k < 60; k++) p.tick(T0 + k * STEP);
  const snap = await run.snapshot(true);
  expect(snap.closed).toBeGreaterThan(30);
  const sent = s.sent.length;
  for (let k = 60; k < 120; k++) p.tick(T0 + k * STEP);
  await new Promise((r) => setTimeout(r, 200));
  expect(s.sent.length).toBe(sent);
});
