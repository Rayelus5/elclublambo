import { randomUUID } from 'node:crypto';
import { type AdminRunElsewhere, PROBE_TEST, type RoomView } from '@galaxy/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createConfigService } from '../../src/config/service';
import type { CoopRun } from '../../src/coop/relay';
import { CoopService } from '../../src/coop/service';
import { createServerBeat, type ServerBeat } from '../../src/servers';
import { createAdminViaCli, get, post, put, sessionCookie, testApp, totpNow, uniqueName } from '../helpers';

// Blue/green minors (M10 and M11, 2026-12-15): each server beats in galaxy.servers and each group run names its
// server, so the other color pays a stale run only once that server stopped beating; and the panel lists the runs
// that play on the other color, with its color while it beats.

let ctx: Awaited<ReturnType<typeof testApp>>;
let coop: CoopService;
let server: ServerBeat;
beforeAll(async () => {
  ctx = await testApp({ configOverrides: { coop: { maxRooms: 500 } } });
  coop = (ctx.app as unknown as { galaxyCoop: CoopService }).galaxyCoop;
  server = (ctx.app as unknown as { galaxyServer: ServerBeat }).galaxyServer;
});
afterAll(() => ctx.close());

async function player() {
  const username = uniqueName('srv');
  const res = await post(ctx.app, '/galaxy/api/auth/register', { username, password: 'una-clave-larga' });
  const cookie = sessionCookie(res);
  await put(ctx.app, '/galaxy/api/tutorial', { action: 'skip' }, { cookie });
  await post(ctx.app, '/galaxy/api/probe-test', { answers: PROBE_TEST.questions.map((q) => q.answers.indexOf('lumen' as never)) }, { cookie });
  return { cookie, username, id: (res.json() as { id: string }).id };
}
type P = Awaited<ReturnType<typeof player>>;
const act = (p: P, path: string, body?: unknown) => post(ctx.app, `/galaxy/api/rooms${path}`, body, { cookie: p.cookie });

/** A two-player run started here and then lost by this process (still «running» in the database). */
async function lostRun() {
  const players = [await player(), await player()];
  const room = (await act(players[0]!, '', { kind: 'private', sector: 'outer-nebula' })).json() as RoomView;
  expect((await act(players[1]!, '/join', { code: room.code })).statusCode).toBe(200);
  await act(players[1]!, '/ready', { ready: true });
  const started = await act(players[0]!, '/start');
  expect(started.statusCode, started.body).toBe(200);
  const runId = (started.json() as RoomView).run!.id;
  await coop.forget(runId);
  return { runId, room, players };
}

test('un servidor late, se actualiza, borra a los que llevan un día callados y al parar borra su fila', async () => {
  const t0 = new Date('2026-12-15T01:00:00Z');
  let now = t0;
  const beat = createServerBeat({ db: ctx.db, color: 'green', now: () => now });
  const old = randomUUID();
  await ctx.db.insertInto('galaxy.servers').values({ id: old, color: 'blue', started_at: new Date(t0.getTime() - 3 * 86_400_000), beat_at: new Date(t0.getTime() - 2 * 86_400_000) }).execute();
  await beat.beat();
  now = new Date(t0.getTime() + 15_000);
  await beat.beat();
  const row = await ctx.db.selectFrom('galaxy.servers').selectAll().where('id', '=', beat.id).executeTakeFirstOrThrow();
  expect(row.color).toBe('green');
  expect(row.started_at.toISOString()).toBe(t0.toISOString());
  expect(row.beat_at.toISOString()).toBe(now.toISOString());
  expect(await ctx.db.selectFrom('galaxy.servers').select('id').where('id', '=', old).executeTakeFirst()).toBeUndefined();
  await beat.stop();
  expect(await ctx.db.selectFrom('galaxy.servers').select('id').where('id', '=', beat.id).executeTakeFirst()).toBeUndefined();
});

test('la partida lleva su servidor, y el otro color no la paga mientras ese servidor late', async () => {
  const { runId } = await lostRun();
  const row = await ctx.db.selectFrom('galaxy.coop_runs').select(['server_id', 'state']).where('id', '=', runId).executeTakeFirstOrThrow();
  expect(row.server_id).toBe(server.id);
  const later = new Date(Date.now() + 120_000);
  await ctx.db.insertInto('galaxy.servers').values({ id: server.id, color: 'blue', started_at: later, beat_at: later }).execute();
  const other = new CoopService({ db: ctx.db, config: createConfigService(ctx.db), serverId: randomUUID() });
  try {
    expect(await other.recover(later)).not.toContain(runId);
    // It stops beating: a minute later the other color pays it.
    await ctx.db.updateTable('galaxy.servers').set({ beat_at: new Date(later.getTime() - 61_000) }).where('id', '=', server.id).execute();
    expect(await other.recover(later)).toContain(runId);
    expect((await ctx.db.selectFrom('galaxy.coop_runs').select('state').where('id', '=', runId).executeTakeFirstOrThrow()).state).toBe('interrupted');
  } finally {
    await ctx.db.deleteFrom('galaxy.servers').where('id', '=', server.id).execute();
  }
});

test('el panel enseña las partidas que juega el otro color, con su color mientras late', async () => {
  const { runId, room, players } = await lostRun();
  const otherId = randomUUID();
  // The run plays on the other color (blue), which beats.
  await ctx.db.insertInto('galaxy.servers').values({ id: otherId, color: 'blue' }).execute();
  await ctx.db.updateTable('galaxy.coop_runs').set({ server_id: otherId }).where('id', '=', runId).execute();
  const { username, password, totpSecret } = await createAdminViaCli(ctx.db, 'moderator');
  const login = await post(ctx.app, '/galaxy/api/auth/login', { username, password });
  const staff = sessionCookie(await post(ctx.app, '/galaxy/api/auth/totp', { challenge: login.json().challenge, code: totpNow(totpSecret) }));
  try {
    const list = (await get(ctx.app, '/galaxy/api/admin/rooms', { cookie: staff })).json() as { elsewhere: AdminRunElsewhere[] };
    expect(list.elsewhere.find((r) => r.runId === runId)).toMatchObject({ code: room.code, sector: 'outer-nebula', players: players.map((p) => p.username), color: 'blue' });
    // Its server goes quiet: still listed, nothing to watch.
    await ctx.db.updateTable('galaxy.servers').set({ beat_at: new Date(Date.now() - 61_000) }).where('id', '=', otherId).execute();
    const quiet = (await get(ctx.app, '/galaxy/api/admin/rooms', { cookie: staff })).json() as { elsewhere: AdminRunElsewhere[] };
    expect(quiet.elsewhere.find((r) => r.runId === runId)?.color).toBeNull();
  } finally {
    await ctx.db.deleteFrom('galaxy.servers').where('id', '=', otherId).execute();
  }
});

test('una partida que este servidor pierde mientras late se suelta, y el otro color la paga sin esperar', async () => {
  const players = [await player(), await player()];
  const room = (await act(players[0]!, '', { kind: 'private', sector: 'outer-nebula' })).json() as RoomView;
  expect((await act(players[1]!, '/join', { code: room.code })).statusCode).toBe(200);
  await act(players[1]!, '/ready', { ready: true });
  const started = await act(players[0]!, '/start');
  expect(started.statusCode, started.body).toBe(200);
  const runId = (started.json() as RoomView).run!.id;
  const later = new Date(Date.now() + 120_000);
  await ctx.db.insertInto('galaxy.servers').values({ id: server.id, color: 'blue', started_at: later, beat_at: later }).execute();
  try {
    // Its referee breaks (a draining color no longer recovers its own runs): it is dropped, not paid.
    (coop.get(runId) as CoopRun).pump = () => {
      throw new Error('roto');
    };
    const until = Date.now() + 8000;
    while (coop.get(runId) && Date.now() < until) await new Promise((r) => setTimeout(r, 30));
    expect(coop.get(runId)).toBeNull();
    let row = await ctx.db.selectFrom('galaxy.coop_runs').select(['server_id', 'state']).where('id', '=', runId).executeTakeFirstOrThrow();
    for (let i = 0; i < 100 && row.server_id !== null; i++) {
      await new Promise((r) => setTimeout(r, 30));
      row = await ctx.db.selectFrom('galaxy.coop_runs').select(['server_id', 'state']).where('id', '=', runId).executeTakeFirstOrThrow();
    }
    expect(row).toEqual({ server_id: null, state: 'running' });
    // This server still beats, yet the other color pays it on its next pass.
    const other = new CoopService({ db: ctx.db, config: createConfigService(ctx.db), serverId: randomUUID() });
    expect(await other.recover(later)).toContain(runId);
  } finally {
    await ctx.db.deleteFrom('galaxy.servers').where('id', '=', server.id).execute();
  }
});
