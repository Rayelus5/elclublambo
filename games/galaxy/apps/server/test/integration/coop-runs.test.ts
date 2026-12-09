import { type CoopServerMessage, type LiveEvent, type MeResponse, PROBE_TEST, type RoomView, type RoomsView } from '@galaxy/shared';
import { decodeLog, fromBase64, MOVE } from '@galaxy/sim';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type WebSocket from 'ws';
import type { CoopService } from '../../src/coop/service';
import { createAdminViaCli, get, ORIGIN, post, put, sessionCookie, testApp, totpNow, uniqueName } from '../helpers';

// Co-op runs (multiplayer plan, phase 6): the leader launches, every player's socket gets the run and the same sealed
// inputs, a player who goes is out for good, the run ends when nobody is left, each player is paid once (with the
// group's factors), the room waits again; a launch is never doubled and a run a restart left behind is paid.
let ctx: Awaited<ReturnType<typeof testApp>>;
let coop: CoopService;
beforeAll(async () => {
  // Every test here opens a room and many stay open (the default limit is 10).
  ctx = await testApp({ configOverrides: { coop: { maxRooms: 500 } } });
  coop = (ctx.app as unknown as { galaxyCoop: CoopService }).galaxyCoop;
});
afterAll(() => ctx.close());

async function player() {
  const username = uniqueName('cop');
  const res = await post(ctx.app, '/galaxy/api/auth/register', { username, password: 'una-clave-larga' });
  const cookie = sessionCookie(res);
  await put(ctx.app, '/galaxy/api/tutorial', { action: 'skip' }, { cookie });
  // The probe test gives the probe a run needs.
  await post(ctx.app, '/galaxy/api/probe-test', { answers: PROBE_TEST.questions.map((q) => q.answers.indexOf('lumen' as never)) }, { cookie });
  return { cookie, username };
}
type P = Awaited<ReturnType<typeof player>>;
const act = (p: P, path: string, body?: unknown) => post(ctx.app, `/galaxy/api/rooms${path}`, body, { cookie: p.cookie });
const settle = (ms = 150) => new Promise((r) => setTimeout(r, ms));

/** A room of `n` players, everyone ready, launched by the first. */
async function launched(n = 2): Promise<{ players: P[]; room: RoomView }> {
  const players = await Promise.all(Array.from({ length: n }, () => player()));
  const room = (await act(players[0]!, '', { kind: 'private', sector: 'outer-nebula' })).json() as RoomView;
  for (const p of players.slice(1)) {
    expect((await act(p, '/join', { code: room.code })).statusCode).toBe(200);
    await act(p, '/ready', { ready: true });
  }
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

/** Every sealed event a player has received (its hello's log, then the frames), and the tick closed so far. */
function received(got: CoopServerMessage[]): { events: number[]; to: number } {
  const events: number[] = [];
  let to = 0;
  for (const m of got) {
    if (m.t === 'hello') {
      events.push(...decodeLog(fromBase64(m.log)).events);
      to = m.to;
    } else if (m.t === 'f') {
      events.push(...m.ev);
      to = m.to;
    }
  }
  return { events, to };
}

const waitFor = async (ok: () => boolean, ms = 4000) => {
  const until = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > until) throw new Error('timed out');
    await settle(30);
  }
};

describe('despegar y jugar', () => {
  test('el líder despega: la sala juega su partida y cada uno recibe la suya con su sitio', async () => {
    const { players, room } = await launched(2);
    expect(room.state).toBe('running');
    expect(room.run?.id).toBeTruthy();
    const [a, b] = [await play(players[0]!, room.run!.id), await play(players[1]!, room.run!.id)];
    await waitFor(() => a.got.some((m) => m.t === 'hello') && b.got.some((m) => m.t === 'hello'));
    const ha = a.got.find((m) => m.t === 'hello')!;
    const hb = b.got.find((m) => m.t === 'hello')!;
    if (ha.t !== 'hello' || hb.t !== 'hello') throw new Error('hello');
    expect([ha.start.slot, hb.start.slot]).toEqual([0, 1]);
    expect(ha.start.players.map((p) => p.username)).toEqual(players.map((p) => p.username));
    expect(ha.start.seed).toBe(hb.start.seed);
    expect(ha.start.rules.pickSeconds).toBe(15);
    // A sends a move: both get it sealed on the same tick, and the ticks keep closing.
    a.send({ t: 'in', mx: 127, my: 0, aim: -1 });
    await waitFor(() => {
      const ra = received(a.got);
      const rb = received(b.got);
      return ra.events.some((_, i) => i % 6 === 0 && ra.events[i + 1] === 0 && ra.events[i + 2] === MOVE && ra.events[i + 3] === 127) && rb.to >= ra.to && rb.to > 0;
    });
    await settle(200);
    const ra = received(a.got);
    const rb = received(b.got);
    const upTo = Math.min(ra.to, rb.to);
    const until = (ev: number[]) => ev.filter((_, i) => ev[i - (i % 6)]! <= upTo);
    expect(until(ra.events)).toEqual(until(rb.events));
    // While it plays nobody joins, and it is not launched twice.
    expect((await act(players[1]!, '/start')).json()).toMatchObject({ error: 'room_not_leader' });
    expect((await act(players[0]!, '/start')).json()).toMatchObject({ error: 'room_started' });
    a.ws.terminate();
    b.ws.terminate();
    await coop.abandon(room.run!.id);
  });

  test('la salida espera a que entren todos y luego cuenta atrás a la vez para todos (2026-11-17)', async () => {
    const { players, room } = await launched(2);
    const runId = room.run!.id;
    const a = await play(players[0]!, runId);
    await waitFor(() => a.got.some((m) => m.t === 'hello'));
    const hello = a.got.find((m) => m.t === 'hello')!;
    if (hello.t !== 'hello') throw new Error('hello');
    // Only A is in: it waits, and A hears so.
    expect(hello.gate).toEqual({ connected: [true, false], startsIn: null });
    expect(hello.to).toBe(0);
    const b = await play(players[1]!, runId);
    // Both in: the countdown starts, and both hear when the first tick is due.
    const counting = (got: CoopServerMessage[]) => got.some((m) => m.t === 'gate' && m.startsIn !== null);
    await waitFor(() => counting(a.got) && counting(b.got));
    for (const got of [a.got, b.got]) {
      const g = got.filter((m) => m.t === 'gate' && m.startsIn !== null).at(-1)!;
      if (g.t !== 'gate') throw new Error('gate');
      expect(g.connected).toEqual([true, true]);
      expect(g.startsIn).toBeGreaterThan(2000);
      expect(g.startsIn).toBeLessThanOrEqual(3000);
    }
    a.ws.terminate();
    b.ws.terminate();
    await coop.abandon(runId);
  });

  test('dos «Despegar» a la vez lanzan una sola partida', async () => {
    const players = await Promise.all([player(), player()]);
    const room = (await act(players[0]!, '', { kind: 'private', sector: 'outer-nebula' })).json() as RoomView;
    await act(players[1]!, '/join', { code: room.code });
    await act(players[1]!, '/ready', { ready: true });
    const [r1, r2] = await Promise.all([act(players[0]!, '/start'), act(players[0]!, '/start')]);
    expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 409]);
    const runs = await ctx.db.selectFrom('galaxy.coop_runs').select('id').where('room_code', '=', room.code).execute();
    expect(runs).toHaveLength(1);
    await coop.abandon(runs[0]!.id);
  });

  test('cada jugador guarda en su fila el nivel de cuenta con el que despega (beta 1.2, Equilibrio)', async () => {
    const [a, b] = await Promise.all([player(), player()]);
    const bId = (await ctx.db.selectFrom('galaxy.accounts').select('id').where('username', '=', b.username).executeTakeFirstOrThrow()).id;
    // Every threshold passed: the top level, whatever the live `account.levels` holds.
    await ctx.db.insertInto('galaxy.account_xp').values({ account_id: bId, xp: 100_000_000 }).execute();
    const room = (await act(a, '', { kind: 'private', sector: 'outer-nebula' })).json() as RoomView;
    expect((await act(b, '/join', { code: room.code })).statusCode).toBe(200);
    await act(b, '/ready', { ready: true });
    const res = await act(a, '/start');
    expect(res.statusCode, res.body).toBe(200);
    const runId = (res.json() as RoomView).run!.id;
    const rows = await ctx.db.selectFrom('galaxy.runs').select(['slot', 'account_level']).where('coop_run_id', '=', runId).orderBy('slot').execute();
    const level = async (p: P) => ((await get(ctx.app, '/galaxy/api/auth/me', { cookie: p.cookie })).json() as MeResponse).level;
    expect(rows.map((r) => r.account_level)).toEqual([await level(a), await level(b)]);
    expect(rows[0]!.account_level).toBe(1);
    expect(rows[1]!.account_level).toBeGreaterThan(1);
    await coop.abandon(runId);
  });

  test('quien no juega en la partida no entra en su socket', async () => {
    // A group run needs two (2026-11-17): the smallest one.
    const { room } = await launched(2);
    const other = await player();
    const c = await play(other, room.run!.id);
    expect(await c.closed).toBe(4403);
    await coop.abandon(room.run!.id);
  });

  test('si se van todos, la partida acaba; cada uno cobra una vez con el factor del grupo y la sala vuelve a esperar', async () => {
    const { players, room } = await launched(2);
    const runId = room.run!.id;
    const [a, b] = [await play(players[0]!, runId), await play(players[1]!, runId)];
    await waitFor(() => a.got.some((m) => m.t === 'hello') && b.got.some((m) => m.t === 'hello'));
    await settle(400);
    a.send({ t: 'leave' });
    b.send({ t: 'leave' });
    await waitFor(() => a.got.some((m) => m.t === 'end') && b.got.some((m) => m.t === 'end'), 8000);
    const end = a.got.find((m) => m.t === 'end')!;
    if (end.t !== 'end') throw new Error('end');
    expect(end.outcome).toBe('died');
    expect(end.result?.outcome).toBe('abandoned');
    const rows = await ctx.db
      .selectFrom('galaxy.runs')
      .select(['slot', 'party_size', 'points_factor', 'outcome', 'finished_at'])
      .where('coop_run_id', '=', runId)
      .orderBy('slot')
      .execute();
    expect(rows.map((r) => [r.slot, r.party_size, r.outcome])).toEqual([
      [0, 2, 'abandoned'],
      [1, 2, 'abandoned'],
    ]);
    expect(rows.every((r) => r.finished_at !== null && Math.abs(r.points_factor - 0.85) < 1e-6)).toBe(true);
    const kept = await ctx.db.selectFrom('galaxy.coop_runs').select(['state', 'outcome']).where('id', '=', runId).executeTakeFirstOrThrow();
    expect(kept).toEqual({ state: 'ended', outcome: 'died' });
    // A group run counts for the group missions and achievements (phase 7): «partidas en grupo» goes up for each one.
    const grouped = await ctx.db
      .selectFrom('galaxy.achievement_progress as p')
      .innerJoin('galaxy.accounts as a', 'a.id', 'p.account_id')
      .select(['a.username', 'p.progress'])
      .where('p.achievement', '=', 'a-group10')
      .where('a.username', 'in', players.map((p) => p.username))
      .execute();
    expect(grouped.map((g) => Number(g.progress))).toEqual([1, 1]);
    const inputs = await ctx.db.selectFrom('galaxy.coop_run_inputs').select('ticks').where('coop_run_id', '=', runId).executeTakeFirstOrThrow();
    expect(inputs.ticks).toBeGreaterThan(0);
    // Paying again changes nothing.
    const ids = (await ctx.db.selectFrom('galaxy.runs').select('id').where('coop_run_id', '=', runId).execute()).map((r) => r.id);
    const entries = async () =>
      (await ctx.db.selectFrom('galaxy.ledger').select(sql<number>`count(*)::int`.as('n')).where(sql<string>`ref->>'run'`, 'in', ids).executeTakeFirstOrThrow()).n;
    const before = await entries();
    await coop.settleAgain(runId);
    expect(await entries()).toBe(before);
    const mine = (await get(ctx.app, '/galaxy/api/rooms', { cookie: players[0]!.cookie })).json() as RoomsView;
    expect(mine.mine).toMatchObject({ state: 'lobby', run: null });
    expect(mine.mine?.members.every((m) => !m.ready)).toBe(true);
  });
});

describe('quien abandona (fase 6c)', () => {
  test('quien se fue recibe su resultado por el socket en vivo cuando la partida acaba; quien sigue, por el de juego', async () => {
    const { players, room } = await launched(2);
    const runId = room.run!.id;
    const liveA: LiveEvent[] = [];
    const liveB: LiveEvent[] = [];
    const sockA: WebSocket = await ctx.app.injectWS('/galaxy/api/live/ws', { headers: { origin: ORIGIN, cookie: `gs_sid=${players[0]!.cookie}` } });
    sockA.on('message', (d) => liveA.push(JSON.parse(String(d)) as LiveEvent));
    const sockB: WebSocket = await ctx.app.injectWS('/galaxy/api/live/ws', { headers: { origin: ORIGIN, cookie: `gs_sid=${players[1]!.cookie}` } });
    sockB.on('message', (d) => liveB.push(JSON.parse(String(d)) as LiveEvent));
    const [a, b] = [await play(players[0]!, runId), await play(players[1]!, runId)];
    await waitFor(() => a.got.some((m) => m.t === 'hello') && b.got.some((m) => m.t === 'hello'));
    await settle(300);
    // A abandons: says so and closes its play socket (the arena goes back to the lobby).
    a.send({ t: 'leave' });
    await settle(100);
    a.ws.terminate();
    await settle(200);
    b.send({ t: 'leave' });
    await waitFor(() => b.got.some((m) => m.t === 'end') && liveA.some((e) => e.type === 'coopResult'), 8000);
    const mine = liveA.find((e) => e.type === 'coopResult')!;
    if (mine.type !== 'coopResult') throw new Error('coopResult');
    expect(mine.outcome).toBe('died');
    expect(mine.result.outcome).toBe('abandoned');
    expect(liveB.some((e) => e.type === 'coopResult')).toBe(false);
    sockA.terminate();
    sockB.terminate();
  });
});

describe('abandonos (fase 6c)', () => {
  test('dejar la partida queda anotado en la fila del jugador; que la cierren por todos, no', async () => {
    const { players, room } = await launched(2);
    const runId = room.run!.id;
    const [a, b] = [await play(players[0]!, runId), await play(players[1]!, runId)];
    await waitFor(() => a.got.some((m) => m.t === 'hello') && b.got.some((m) => m.t === 'hello'));
    await settle(300);
    a.send({ t: 'leave' });
    const leftAt = async () => (await ctx.db.selectFrom('galaxy.runs').select('left_at').where('coop_run_id', '=', runId).where('slot', '=', 0).executeTakeFirstOrThrow()).left_at;
    for (let i = 0; i < 50 && (await leftAt()) === null; i++) await settle(100);
    await coop.abandon(runId);
    const rows = await ctx.db.selectFrom('galaxy.runs').select(['slot', 'left_at']).where('coop_run_id', '=', runId).orderBy('slot').execute();
    expect(rows[0]!.left_at).not.toBeNull();
    expect(rows[1]!.left_at).toBeNull();
    a.ws.terminate();
    b.ws.terminate();
  });
});

describe('ver en directo (fase 7)', () => {
  test('un moderador ve la partida en directo sin jugar en ella; a un jugador se le cierra', async () => {
    const { players, room } = await launched(2);
    const runId = room.run!.id;
    const { username, password, totpSecret } = await createAdminViaCli(ctx.db, 'moderator');
    const login = await post(ctx.app, '/galaxy/api/auth/login', { username, password });
    const staff = sessionCookie(await post(ctx.app, '/galaxy/api/auth/totp', { challenge: login.json().challenge, code: totpNow(totpSecret) }));
    const watch = async (cookie: string) => {
      const got: CoopServerMessage[] = [];
      const ws: WebSocket = await ctx.app.injectWS(`/galaxy/api/admin/coop/watch/ws?run=${runId}`, { headers: { origin: ORIGIN, cookie: `gs_sid=${cookie}` } });
      const closed = new Promise<number>((resolve) => ws.on('close', (code) => resolve(code)));
      ws.on('message', (data) => got.push(JSON.parse(String(data)) as CoopServerMessage));
      return { ws, got, closed, send: (m: unknown) => ws.send(JSON.stringify(m)) };
    };
    // A player of the run (or anyone without a staff session) is refused.
    expect(await (await watch(players[0]!.cookie)).closed).toBe(4403);
    const w = await watch(staff);
    await waitFor(() => w.got.some((m) => m.t === 'hello'));
    const hello = w.got.find((m) => m.t === 'hello')!;
    if (hello.t !== 'hello') throw new Error('hello');
    expect(hello.start.players.map((x) => x.username)).toEqual(players.map((x) => x.username));
    // The watcher sees what the players do, and what it sends never reaches the run.
    const [a, b] = [await play(players[0]!, runId), await play(players[1]!, runId)];
    await waitFor(() => a.got.some((m) => m.t === 'hello') && b.got.some((m) => m.t === 'hello'));
    w.send({ t: 'in', mx: -127, my: 0, aim: -1 });
    a.send({ t: 'in', mx: 127, my: 0, aim: -1 });
    await waitFor(() => received(w.got).events.length >= 6);
    await settle(200);
    const moves = (got: CoopServerMessage[]) => {
      const ev = received(got).events;
      const out: number[][] = [];
      for (let i = 0; i + 5 < ev.length; i += 6) if (ev[i + 2] === MOVE) out.push(ev.slice(i + 1, i + 4));
      return out;
    };
    expect(moves(w.got)).toEqual([[0, MOVE, 127]]);
    // When the run ends, the watcher hears it and its socket closes.
    a.send({ t: 'leave' });
    b.send({ t: 'leave' });
    await waitFor(() => w.got.some((m) => m.t === 'end'), 8000);
    expect(await w.closed).toBe(1000);
  });
});

describe('reinicios', () => {
  test('una partida que un reinicio dejó a medias se paga como extracción de lo que llevaba', async () => {
    const { players, room } = await launched(2);
    const runId = room.run!.id;
    const a = await play(players[0]!, runId);
    await waitFor(() => a.got.some((m) => m.t === 'hello'));
    await settle(300);
    // The server goes down without settling: the run stays «running» with its log saved.
    await coop.forget(runId);
    a.ws.terminate();
    const later = new Date(Date.now() + 120_000);
    const paid = await coop.recover(later);
    expect(paid).toContain(runId);
    const rows = await ctx.db.selectFrom('galaxy.runs').select(['outcome', 'finished_at']).where('coop_run_id', '=', runId).execute();
    expect(rows.map((r) => r.outcome)).toEqual(['extracted', 'extracted']);
    expect((await ctx.db.selectFrom('galaxy.coop_runs').select('state').where('id', '=', runId).executeTakeFirstOrThrow()).state).toBe('interrupted');
    // Recovering again pays nothing more.
    expect(await coop.recover(later)).not.toContain(runId);
  });
});
