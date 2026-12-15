import { COOP_SUM_EVERY, type CoopServerMessage, PROBE_TEST, type RoomsView, type RoomView } from '@galaxy/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type WebSocket from 'ws';
import type { CoopService } from '../../src/coop/service';
import type { RefereePool } from '../../src/referee/pool';
import { buildRefereeWorker } from '../referee-bundle';
import { createAdminViaCli, get, ORIGIN, post, put, sessionCookie, testApp, totpNow, uniqueName } from '../helpers';

// Scaling step 4a: a group run refereed in a worker thread plays and pays like one on the main thread, a run the server
// lost is paid by replaying its log in the replay thread, and its log is saved on shutdown. The thread is the real bundle (test/referee-bundle.ts), with its own clock.

let ctx: Awaited<ReturnType<typeof testApp>>;
let coop: CoopService;
beforeAll(async () => {
  ctx = await testApp({ configOverrides: { coop: { maxRooms: 500 } }, referees: { workers: 1, url: await buildRefereeWorker() } });
  coop = (ctx.app as unknown as { galaxyCoop: CoopService }).galaxyCoop;
}, 60_000);
afterAll(() => ctx.close());

async function player() {
  const username = uniqueName('hil');
  const res = await post(ctx.app, '/galaxy/api/auth/register', { username, password: 'una-clave-larga' });
  const cookie = sessionCookie(res);
  await put(ctx.app, '/galaxy/api/tutorial', { action: 'skip' }, { cookie });
  await post(ctx.app, '/galaxy/api/probe-test', { answers: PROBE_TEST.questions.map((q) => q.answers.indexOf('lumen' as never)) }, { cookie });
  return { cookie, username };
}
type P = Awaited<ReturnType<typeof player>>;
const act = (p: P, path: string, body?: unknown) => post(ctx.app, `/galaxy/api/rooms${path}`, body, { cookie: p.cookie });
const settle = (ms = 150) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (ok: () => boolean, ms = 8000) => {
  const until = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > until) throw new Error('timed out');
    await settle(30);
  }
};

async function launched(): Promise<{ players: P[]; room: RoomView }> {
  const players = await Promise.all([player(), player()]);
  const room = (await act(players[0]!, '', { kind: 'private', sector: 'outer-nebula' })).json() as RoomView;
  expect((await act(players[1]!, '/join', { code: room.code })).statusCode).toBe(200);
  await act(players[1]!, '/ready', { ready: true });
  const res = await act(players[0]!, '/start');
  expect(res.statusCode, res.body).toBe(200);
  return { players, room: res.json() as RoomView };
}

async function play(p: P, runId: string) {
  const got: CoopServerMessage[] = [];
  const ws: WebSocket = await ctx.app.injectWS(`/galaxy/api/coop/play/ws?run=${runId}`, { headers: { origin: ORIGIN, cookie: `gs_sid=${p.cookie}` } });
  const closed = new Promise<number>((resolve) => ws.on('close', (code) => resolve(code)));
  ws.on('message', (data) => got.push(JSON.parse(String(data)) as CoopServerMessage));
  return { ws, got, closed, send: (m: unknown) => ws.send(JSON.stringify(m)) };
}

test('una partida en grupo en un hilo se juega y se paga', async () => {
  const { players, room } = await launched();
  const runId = room.run!.id;
  const [a, b] = [await play(players[0]!, runId), await play(players[1]!, runId)];
  await waitFor(() => a.got.some((m) => m.t === 'hello') && b.got.some((m) => m.t === 'hello'));
  // The countdown, then frames with the ticks closing.
  await waitFor(() => a.got.some((m) => m.t === 'f' && m.to > 30) && b.got.some((m) => m.t === 'f' && m.to > 30));
  a.send({ t: 'leave' });
  b.send({ t: 'leave' });
  await waitFor(() => a.got.some((m) => m.t === 'end') && b.got.some((m) => m.t === 'end'));
  const end = a.got.find((m) => m.t === 'end')!;
  if (end.t !== 'end') throw new Error('end');
  expect(end.outcome).toBe('died');
  expect(end.result?.outcome).toBe('abandoned');
  // The last frame came before the end.
  expect(a.got.findLastIndex((m) => m.t === 'f')).toBeLessThan(a.got.findIndex((m) => m.t === 'end'));
  const rows = await ctx.db.selectFrom('galaxy.runs').select(['outcome', 'finished_at']).where('coop_run_id', '=', runId).orderBy('slot').execute();
  expect(rows.map((r) => r.outcome)).toEqual(['abandoned', 'abandoned']);
  expect(rows.every((r) => r.finished_at !== null)).toBe(true);
  const inputs = await ctx.db.selectFrom('galaxy.coop_run_inputs').select('ticks').where('coop_run_id', '=', runId).executeTakeFirstOrThrow();
  expect(inputs.ticks).toBeGreaterThan(30);
  const mine = (await get(ctx.app, '/galaxy/api/rooms', { cookie: players[0]!.cookie })).json() as RoomsView;
  expect(mine.mine).toMatchObject({ state: 'lobby', run: null });
  expect(coop.liveStats()).toMatchObject({ runs: 0, workers: 1 });
}, 30_000);

test('una partida que el servidor pierde se paga repitiendo su registro en el hilo de repeticiones', async () => {
  const { players, room } = await launched();
  const runId = room.run!.id;
  // The run starts once both are in.
  const [a, b] = [await play(players[0]!, runId), await play(players[1]!, runId)];
  await waitFor(() => a.got.some((m) => m.t === 'f' && m.to > 30));
  // The server loses it without settling: the run stays «running» with its log saved.
  await coop.forget(runId);
  a.ws.terminate();
  b.ws.terminate();
  const later = new Date(Date.now() + 120_000);
  expect(await coop.recover(later)).toContain(runId);
  const rows = await ctx.db.selectFrom('galaxy.runs').select(['outcome', 'finished_at']).where('coop_run_id', '=', runId).execute();
  expect(rows.map((r) => r.outcome)).toEqual(['extracted', 'extracted']);
  expect(rows.every((r) => r.finished_at !== null)).toBe(true);
}, 30_000);

test('al apagar, el registro de la partida en un hilo se guarda', async () => {
  const { players, room } = await launched();
  const runId = room.run!.id;
  const [a, b] = [await play(players[0]!, runId), await play(players[1]!, runId)];
  await waitFor(() => a.got.some((m) => m.t === 'f' && m.to > 60));
  await coop.close();
  const inputs = await ctx.db.selectFrom('galaxy.coop_run_inputs').select('ticks').where('coop_run_id', '=', runId).executeTakeFirstOrThrow();
  expect(inputs.ticks).toBeGreaterThan(60);
  a.ws.terminate();
  b.ws.terminate();
}, 30_000);

// Scaling step 4a minors (2026-12-15): the service with a thread when the thread dies, when a world goes its own way and
// when staff watch.
test('si el hilo muere, la partida se corta para sus jugadores y después se paga', async () => {
  const { players, room } = await launched();
  const runId = room.run!.id;
  const [a, b] = [await play(players[0]!, runId), await play(players[1]!, runId)];
  await waitFor(() => a.got.some((m) => m.t === 'f' && m.to > 30));
  await settle(5200);
  (coop as unknown as { deps: { referees: RefereePool } }).deps.referees.kill(0);
  expect(await a.closed).toBe(1011);
  expect(await b.closed).toBe(1011);
  await waitFor(() => coop.liveStats().runs === 0);
  expect(await coop.recover(new Date(Date.now() + 120_000))).toContain(runId);
  const rows = await ctx.db.selectFrom('galaxy.runs').select('finished_at').where('coop_run_id', '=', runId).execute();
  expect(rows.every((r) => r.finished_at !== null)).toBe(true);
  // The thread is back for the next run.
  await waitFor(() => (coop as unknown as { deps: { referees: RefereePool } }).deps.referees.up());
}, 40_000);

test('una suma distinta en una partida en un hilo avisa al jugador de la desincronización', async () => {
  const { players, room } = await launched();
  const runId = room.run!.id;
  const [a, b] = [await play(players[0]!, runId), await play(players[1]!, runId)];
  // Over 5 s of play before the first sum is due: more than the default wait on a busy CI runner.
  await waitFor(() => a.got.some((m) => m.t === 'f' && m.to > COOP_SUM_EVERY + 10), 20_000);
  // A hash the schema takes (hex), never the world's: a message that fails the schema is dropped before the referee.
  a.send({ t: 'sum', tick: COOP_SUM_EVERY, h: 'deadbeef00' });
  await waitFor(() => a.got.some((m) => m.t === 'desync'));
  expect(a.got.find((m) => m.t === 'desync')).toEqual({ t: 'desync', tick: COOP_SUM_EVERY });
  expect(b.got.some((m) => m.t === 'desync')).toBe(false);
  a.send({ t: 'leave' });
  b.send({ t: 'leave' });
  await waitFor(() => a.got.some((m) => m.t === 'end'));
}, 45_000);

test('un moderador ve en directo una partida en un hilo, y lo que manda no llega', async () => {
  const { players, room } = await launched();
  const runId = room.run!.id;
  const { username, password, totpSecret } = await createAdminViaCli(ctx.db, 'moderator');
  const login = await post(ctx.app, '/galaxy/api/auth/login', { username, password });
  const staff = sessionCookie(await post(ctx.app, '/galaxy/api/auth/totp', { challenge: login.json().challenge, code: totpNow(totpSecret) }));
  const got: CoopServerMessage[] = [];
  const w: WebSocket = await ctx.app.injectWS(`/galaxy/api/admin/coop/watch/ws?run=${runId}`, { headers: { origin: ORIGIN, cookie: `gs_sid=${staff}` } });
  w.on('message', (data) => got.push(JSON.parse(String(data)) as CoopServerMessage));
  await waitFor(() => got.some((m) => m.t === 'hello'));
  const [a, b] = [await play(players[0]!, runId), await play(players[1]!, runId)];
  await waitFor(() => got.some((m) => m.t === 'f' && m.to > 30));
  w.send(JSON.stringify({ t: 'leave' }));
  await settle(300);
  expect(coop.liveStats().runs).toBeGreaterThan(0);
  a.send({ t: 'leave' });
  b.send({ t: 'leave' });
  await waitFor(() => got.some((m) => m.t === 'end'));
  w.terminate();
}, 30_000);
