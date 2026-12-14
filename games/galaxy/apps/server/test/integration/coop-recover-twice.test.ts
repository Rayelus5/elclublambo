import { type CoopServerMessage, PROBE_TEST, type RoomView } from '@galaxy/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type WebSocket from 'ws';
import { createConfigService } from '../../src/config/service';
import { CoopService } from '../../src/coop/service';
import { ORIGIN, post, put, sessionCookie, testApp, uniqueName } from '../helpers';

// Blue/green deploys (scaling step 4b): while the new color starts, the old one may still run its recovery pass, so two
// processes can find the same orphan run at once. Each seat's payment is an operation with its own key (settle.ts), so
// it is paid once whoever gets there first.

let ctx: Awaited<ReturnType<typeof testApp>>;
let coop: CoopService;
beforeAll(async () => {
  ctx = await testApp({ configOverrides: { coop: { maxRooms: 500 } } });
  coop = (ctx.app as unknown as { galaxyCoop: CoopService }).galaxyCoop;
});
afterAll(() => ctx.close());

async function player() {
  const username = uniqueName('dob');
  const res = await post(ctx.app, '/galaxy/api/auth/register', { username, password: 'una-clave-larga' });
  const cookie = sessionCookie(res);
  await put(ctx.app, '/galaxy/api/tutorial', { action: 'skip' }, { cookie });
  await post(ctx.app, '/galaxy/api/probe-test', { answers: PROBE_TEST.questions.map((q) => q.answers.indexOf('lumen' as never)) }, { cookie });
  return { cookie, id: (res.json() as { id: string }).id };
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

async function play(p: P, runId: string) {
  const got: CoopServerMessage[] = [];
  const ws: WebSocket = await ctx.app.injectWS(`/galaxy/api/coop/play/ws?run=${runId}`, { headers: { origin: ORIGIN, cookie: `gs_sid=${p.cookie}` } });
  ws.on('message', (data) => got.push(JSON.parse(String(data)) as CoopServerMessage));
  return { ws, got };
}

test('dos servidores recuperan a la vez la misma partida huérfana y cada plaza se paga una sola vez', async () => {
  const players = await Promise.all([player(), player()]);
  const room = (await act(players[0]!, '', { kind: 'private', sector: 'outer-nebula' })).json() as RoomView;
  expect((await act(players[1]!, '/join', { code: room.code })).statusCode).toBe(200);
  await act(players[1]!, '/ready', { ready: true });
  const started = await act(players[0]!, '/start');
  expect(started.statusCode, started.body).toBe(200);
  const runId = (started.json() as RoomView).run!.id;
  const [a, b] = [await play(players[0]!, runId), await play(players[1]!, runId)];
  await waitFor(() => a.got.some((m) => m.t === 'f' && m.to > 30));
  // The server loses it without settling: the run stays «running» with its log saved.
  await coop.forget(runId);
  a.ws.terminate();
  b.ws.terminate();

  // The other color: the same database, its own service.
  const other = new CoopService({ db: ctx.db, config: createConfigService(ctx.db) });
  const later = new Date(Date.now() + 120_000);
  const [mine, theirs] = await Promise.all([coop.recover(later), other.recover(later)]);
  expect([...mine, ...theirs].filter((id) => id === runId).length).toBeGreaterThanOrEqual(1);

  const ids = players.map((p) => p.id);
  const ops = await ctx.db.selectFrom('galaxy.operations').select(['account_id', 'key']).where('key', '=', `coop:${runId}`).execute();
  expect(ops.map((o) => o.account_id).sort()).toEqual([...ids].sort());
  const rows = await ctx.db.selectFrom('galaxy.runs').select(['account_id', 'outcome', 'finished_at']).where('coop_run_id', '=', runId).execute();
  expect(rows.map((r) => r.account_id).sort()).toEqual([...ids].sort());
  expect(rows.every((r) => r.finished_at !== null)).toBe(true);
  // One payout per seat: every ledger line of this run belongs to that seat's one operation, and no currency is paid twice.
  const paid = await ctx.db.selectFrom('galaxy.ledger').select(['account_id', 'currency', 'reason']).where('operation_key', '=', `coop:${runId}`).execute();
  for (const id of ids) {
    const lines = paid.filter((l) => l.account_id === id).map((l) => `${l.reason}:${l.currency}`);
    expect(lines.length, id).toBe(new Set(lines).size);
  }
  expect((await ctx.db.selectFrom('galaxy.coop_runs').select('state').where('id', '=', runId).executeTakeFirstOrThrow()).state).toBe('interrupted');
  // A later pass from either one pays nothing more.
  expect([...(await coop.recover(later)), ...(await other.recover(later))]).not.toContain(runId);
}, 30_000);
