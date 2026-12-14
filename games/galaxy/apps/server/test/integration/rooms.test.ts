import { randomUUID } from 'node:crypto';
import { type AdminLoadView, type LiveEvent, PROBE_TEST, RECONNECT_NOW, type RoomsView, type RoomView } from '@galaxy/shared';
import { SIM_VERSION } from '@galaxy/sim';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type WebSocket from 'ws';
import type { CoopService } from '../../src/coop/service';
import { createAdminViaCli, get, ORIGIN, post, put, sessionCookie, testApp, totpNow, uniqueName } from '../helpers';

// Rooms (multiplayer plan, phase 5): who may play in a group, public/private/friends rooms, Entrar rápido, the leader's
// powers, blocks, invites with privacy, who may launch, and the admin's live rooms. The limits (2026-11-17): rooms open
// at a time, nobody launches alone, and the ping the lobby measures.
let ctx: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => {
  // Many rooms here stay open (the default limit is 10); the limit itself has its own app below.
  ctx = await testApp({ configOverrides: { coop: { maxRooms: 500 } } });
});
afterAll(() => ctx.close());

async function player(tutorial = true) {
  const username = uniqueName('rom');
  const res = await post(ctx.app, '/galaxy/api/auth/register', { username, password: 'una-clave-larga' });
  const cookie = sessionCookie(res);
  if (tutorial) await put(ctx.app, '/galaxy/api/tutorial', { action: 'skip' }, { cookie });
  return { cookie, id: (res.json() as { id: string }).id, username };
}
type P = Awaited<ReturnType<typeof player>>;

const rooms = async (p: P) => (await get(ctx.app, '/galaxy/api/rooms', { cookie: p.cookie })).json() as RoomsView;
const act = (p: P, path: string, body?: unknown) => post(ctx.app, `/galaxy/api/rooms${path}`, body, { cookie: p.cookie });
const create = async (p: P, kind = 'public', sector = 'outer-nebula') => {
  const res = await act(p, '', { kind, sector });
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as RoomView;
};
const friends = async (x: P, y: P) => {
  await post(ctx.app, '/galaxy/api/friends/requests', { username: y.username }, { cookie: x.cookie });
  await post(ctx.app, `/galaxy/api/friends/${x.username}/accept`, undefined, { cookie: y.cookie });
};

async function live(p: P) {
  const events: LiveEvent[] = [];
  const ws: WebSocket = await ctx.app.injectWS('/galaxy/api/live/ws', { headers: { origin: ORIGIN, cookie: `gs_sid=${p.cookie}` } });
  ws.on('message', (data) => events.push(JSON.parse(String(data)) as LiveEvent));
  return { ws, events };
}
const settle = (ms = 150) => new Promise((r) => setTimeout(r, ms));

describe('quién puede', () => {
  test('sin acabar o saltar el tutorial no se juega en grupo', async () => {
    const p = await player(false);
    expect((await rooms(p)).reason).toBe('tutorial');
    expect((await act(p, '', { kind: 'public', sector: 'outer-nebula' })).json()).toMatchObject({ error: 'coop_tutorial' });
  });

  test('quien ha dejado varias partidas en grupo hace poco espera antes de volver (coop.abandon*)', async () => {
    const p = await player();
    const left = async (minutesAgo: number) =>
      ctx.db
        .insertInto('galaxy.runs')
        .values({ account_id: p.id, seed: '1', sector: 'outer-nebula', probe: 'lumen', relics: '[]', content_version: 0, sim_version: SIM_VERSION, start_key: randomUUID(), started_at: new Date(), left_at: new Date(Date.now() - minutesAgo * 60_000) })
        .execute();
    // Two in the last hour (the limit is 3), and an old one: still allowed.
    await left(2);
    await left(5);
    await left(300);
    expect((await rooms(p)).allowed).toBe(true);
    await left(1);
    const v = await rooms(p);
    expect(v).toMatchObject({ allowed: false, reason: 'abandons' });
    // 15 minutes after the last one.
    expect(Math.abs(new Date(v.waitUntil!).getTime() - (Date.now() + 14 * 60_000))).toBeLessThan(10_000);
    const res = await act(p, '', { kind: 'public', sector: 'outer-nebula' });
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ error: 'coop_wait', until: v.waitUntil });
    expect((await act(p, '/quick')).json()).toMatchObject({ error: 'coop_wait' });
  });

  test('un sector que el líder no tiene → sector_locked', async () => {
    const p = await player();
    expect((await act(p, '', { kind: 'public', sector: 'broken-forge' })).json()).toMatchObject({ error: 'sector_locked' });
  });
});

describe('salas', () => {
  test('crear una pública: sale en la lista, otro entra por código y los dos la ven', async () => {
    const [a, b] = [await player(), await player()];
    const room = await create(a);
    expect(room).toMatchObject({ kind: 'public', leader: a.username, state: 'lobby', max: 4 });
    expect((await rooms(b)).open.map((r) => r.code)).toContain(room.code);
    const sa = await live(a);
    await settle();
    const joined = (await act(b, '/join', { code: room.code.toLowerCase() })).json() as RoomView;
    expect(joined.members.map((m) => m.username)).toEqual([a.username, b.username]);
    await settle();
    expect(sa.events.some((e) => e.type === 'room' && e.room?.members.length === 2)).toBe(true);
    expect((await rooms(a)).mine?.code).toBe(room.code);
    expect((await act(b, '/join', { code: room.code })).json()).toMatchObject({ error: 'room_already' });
    sa.ws.terminate();
  });

  test('Entrar rápido entra en una pública abierta, o crea una', async () => {
    const [a, b, c] = [await player(), await player(), await player()];
    const room = await create(a);
    const quick = (await act(b, '/quick')).json() as RoomView;
    // Other tests' public rooms may exist: the fullest open one is taken, never a new one while one is open.
    expect(quick.members.length).toBeGreaterThanOrEqual(2);
    void room;
    await act(c, '/leave');
    expect(((await act(c, '/quick')).json() as RoomView).state).toBe('lobby');
  });

  test('solo amigos: entra el amigo del líder y nadie más', async () => {
    const [a, b, c] = [await player(), await player(), await player()];
    await friends(a, b);
    const room = await create(a, 'friends');
    expect((await act(c, '/join', { code: room.code })).json()).toMatchObject({ error: 'room_forbidden' });
    expect((await act(b, '/join', { code: room.code })).statusCode).toBe(200);
    expect((await rooms(c)).open.map((r) => r.code)).not.toContain(room.code);
  });

  test('quien tiene bloqueado a alguien de la sala no entra ni la ve', async () => {
    const [a, b] = [await player(), await player()];
    const room = await create(a);
    await post(ctx.app, `/galaxy/api/friends/${b.username}/block`, undefined, { cookie: a.cookie });
    expect((await act(b, '/join', { code: room.code })).json()).toMatchObject({ error: 'room_forbidden' });
    expect((await rooms(b)).open.map((r) => r.code)).not.toContain(room.code);
  });

  test('el líder cambia el sector (y nadie queda listo), expulsa y cede; solo él', async () => {
    const [a, b, c] = [await player(), await player(), await player()];
    const room = await create(a, 'private');
    await act(b, '/join', { code: room.code });
    await act(c, '/join', { code: room.code });
    await act(b, '/ready', { ready: true });
    expect((await act(b, '/sector', { sector: 'outer-nebula' })).json()).toMatchObject({ error: 'room_not_leader' });
    const changed = (await act(a, '/sector', { sector: 'outer-nebula' })).json() as RoomView;
    expect(changed.members.every((m) => !m.ready)).toBe(true);
    const sc = await live(c);
    await settle();
    const kicked = (await act(a, '/kick', { username: c.username })).json() as RoomView;
    expect(kicked.members.map((m) => m.username)).toEqual([a.username, b.username]);
    await settle();
    expect(sc.events).toContainEqual({ type: 'room', room: null, why: 'kicked' });
    const led = (await act(a, '/lead', { username: b.username })).json() as RoomView;
    expect(led.leader).toBe(b.username);
    sc.ws.terminate();
  });

  test('si el líder se va, lidera el siguiente; si se van todos, la sala se cierra', async () => {
    const [a, b] = [await player(), await player()];
    const room = await create(a, 'private');
    await act(b, '/join', { code: room.code });
    await act(a, '/leave');
    expect((await rooms(b)).mine?.leader).toBe(b.username);
    await act(b, '/leave');
    expect((await act(a, '/join', { code: room.code })).json()).toMatchObject({ error: 'room_not_found' });
  });

  test('despegar pide que todos estén listos y lo hace el líder (las partidas, en coop-runs.test)', async () => {
    const [a, b] = [await player(), await player()];
    const room = await create(a, 'private');
    // Alone in the room (2026-11-17, the owner): a group run needs company.
    expect(room.canStart).toBe(false);
    const alone = await act(a, '/start');
    expect(alone.statusCode).toBe(409);
    expect(alone.json()).toMatchObject({ error: 'room_alone' });
    await act(b, '/join', { code: room.code });
    expect((await act(a, '/start')).json()).toMatchObject({ error: 'room_not_ready' });
    await act(b, '/ready', { ready: true });
    expect((await act(b, '/start')).json()).toMatchObject({ error: 'room_not_leader' });
  });

  // An admin with TOTP may launch a group run alone, to try changes (the owner, 2026-11-27): the run starts as usual.
  test('un admin con TOTP despega solo en su sala; un moderador solo, no', async () => {
    const signIn = async (role: 'admin' | 'moderator') => {
      const { username, password, totpSecret } = await createAdminViaCli(ctx.db, role);
      const login = await post(ctx.app, '/galaxy/api/auth/login', { username, password });
      const cookie = sessionCookie(await post(ctx.app, '/galaxy/api/auth/totp', { challenge: login.json().challenge, code: totpNow(totpSecret) }));
      await put(ctx.app, '/galaxy/api/tutorial', { action: 'skip' }, { cookie });
      // Playing asks for the probe test first, as for any player.
      await post(ctx.app, '/galaxy/api/probe-test', { answers: PROBE_TEST.questions.map((q) => q.answers.indexOf('bastion')) }, { cookie });
      return { cookie, id: '', username };
    };
    const mod = await signIn('moderator');
    const modRoom = await create(mod, 'private');
    expect(modRoom.canStart).toBe(false);
    expect((await act(mod, '/start')).json()).toMatchObject({ error: 'room_alone' });
    await act(mod, '/leave');
    const admin = await signIn('admin');
    const room = await create(admin, 'private');
    expect(room.canStart).toBe(true);
    const res = await act(admin, '/start');
    expect(res.statusCode, res.body).toBe(200);
    expect((res.json() as RoomView).run).not.toBeNull();
  });

  test('quien cambia de sonda en el hangar la cambia en la sala, y los demás lo ven al momento', async () => {
    const [a, b] = [await player(), await player()];
    // b's test gives Bastión and Chispa is granted: b may fly either.
    await post(ctx.app, '/galaxy/api/probe-test', { answers: PROBE_TEST.questions.map((q) => q.answers.indexOf('bastion')) }, { cookie: b.cookie });
    await ctx.db.insertInto('galaxy.probe_grants').values({ account_id: b.id, probe: 'spark', created_at: new Date() }).execute();
    const room = await create(a, 'private');
    await act(b, '/join', { code: room.code });
    const probeOfB = (v: RoomView | null | undefined) => v?.members.find((m) => m.username === b.username)?.probe;
    expect(probeOfB((await rooms(a)).mine)).toBe('bastion');
    const sa = await live(a);
    await settle();
    expect((await put(ctx.app, '/galaxy/api/hangar/probe', { probe: 'spark' }, { cookie: b.cookie })).statusCode).toBe(200);
    await settle();
    // Without pressing Listo: the room shows the new probe, and a hears it on its live socket.
    expect(probeOfB((await rooms(a)).mine)).toBe('spark');
    expect(sa.events.some((e) => e.type === 'room' && probeOfB(e.room) === 'spark')).toBe(true);
    sa.ws.terminate();
  });
});

describe('límites del servidor', () => {
  test('la lista dice cuántas salas hay abiertas y cuántas caben', async () => {
    const p = await player();
    await create(p, 'private');
    const v = await rooms(p);
    expect(v.rooms.max).toBe(500);
    expect(v.rooms.count).toBeGreaterThanOrEqual(1);
  });

  test('con el servidor lleno, Entrar rápido entra en una sala con hueco; si no hay, room_limit', async () => {
    const full = await testApp({ configOverrides: { coop: { maxRooms: 1 } } });
    const reg = async () => {
      const res = await post(full.app, '/galaxy/api/auth/register', { username: uniqueName('lim'), password: 'una-clave-larga' });
      const cookie = sessionCookie(res);
      await put(full.app, '/galaxy/api/tutorial', { action: 'skip' }, { cookie });
      return cookie;
    };
    try {
      const [a, b, c] = [await reg(), await reg(), await reg()];
      expect((await post(full.app, '/galaxy/api/rooms', { kind: 'private', sector: 'outer-nebula' }, { cookie: a })).statusCode).toBe(200);
      // The only room is private: there is no room for b, and none may open.
      const quick = await post(full.app, '/galaxy/api/rooms/quick', undefined, { cookie: b });
      expect(quick.statusCode).toBe(503);
      expect(quick.json()).toMatchObject({ error: 'room_limit' });
      expect(((await get(full.app, '/galaxy/api/rooms', { cookie: c })).json() as RoomsView).rooms).toEqual({ count: 1, max: 1 });
      // When it closes, a place frees.
      await post(full.app, '/galaxy/api/rooms/leave', undefined, { cookie: a });
      expect((await post(full.app, '/galaxy/api/rooms/quick', undefined, { cookie: b })).statusCode).toBe(200);
    } finally {
      await full.close();
    }
  });

  test('el ping responde 204 al momento, sin sesión y sin caché', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/galaxy/api/ping' });
    expect(res.statusCode).toBe(204);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toBe('');
  });
});

describe('carga del servidor', () => {
  test('el personal ve la carga del servidor (salas, partidas, sockets, CPU, memoria); un jugador no', async () => {
    const p = await player();
    expect((await get(ctx.app, '/galaxy/api/admin/load', { cookie: p.cookie })).statusCode).toBe(403);
    await create(p, 'private');
    const { username, password, totpSecret } = await createAdminViaCli(ctx.db, 'moderator');
    const login = await post(ctx.app, '/galaxy/api/auth/login', { username, password });
    const staff = sessionCookie(await post(ctx.app, '/galaxy/api/auth/totp', { challenge: login.json().challenge, code: totpNow(totpSecret) }));
    const res = await get(ctx.app, '/galaxy/api/admin/load', { cookie: staff });
    expect(res.statusCode).toBe(200);
    const v = res.json() as AdminLoadView;
    expect(v.now.rooms.lobby).toBeGreaterThanOrEqual(1);
    expect(v.now.rooms.max).toBe(500);
    expect(v.now.players).toBeGreaterThanOrEqual(1);
    expect(v.now.memory.rss).toBeGreaterThan(0);
    expect(v.sampleMs).toBe(15_000);
    expect(Array.isArray(v.history)).toBe(true);
  });
});

describe('invitaciones', () => {
  test('a un amigo conectado le llega; a quien no acepta invitaciones o no está, no', async () => {
    const [a, b, c] = [await player(), await player(), await player()];
    await friends(a, b);
    await create(a, 'private');
    const sb = await live(b);
    await settle();
    expect((await act(a, '/invite', { username: b.username })).statusCode).toBe(200);
    await settle();
    expect(sb.events.some((e) => e.type === 'invite' && e.invite.from === a.username)).toBe(true);
    // C is not a friend and keeps the default (friends and clan only).
    expect((await act(a, '/invite', { username: c.username })).json()).toMatchObject({ error: 'invite_refused' });
    sb.ws.terminate();
    await settle(50);
    await put(ctx.app, '/galaxy/api/friends/prefs', { invites: 'everyone', showStatus: true }, { cookie: c.cookie });
    expect((await act(a, '/invite', { username: c.username })).json()).toMatchObject({ error: 'invite_offline' });
  });
});

describe('panel de admin', () => {
  test('un moderador ve las salas en vivo y cierra una, y a sus miembros se les dice', async () => {
    const a = await player();
    const room = await create(a, 'private');
    const sa = await live(a);
    await settle();
    const { username, password, totpSecret } = await createAdminViaCli(ctx.db, 'moderator');
    const login = await post(ctx.app, '/galaxy/api/auth/login', { username, password });
    const staff = sessionCookie(await post(ctx.app, '/galaxy/api/auth/totp', { challenge: login.json().challenge, code: totpNow(totpSecret) }));
    const list = (await get(ctx.app, '/galaxy/api/admin/rooms', { cookie: staff })).json() as { rooms: RoomView[] };
    expect(list.rooms.map((r) => r.code)).toContain(room.code);
    expect((await get(ctx.app, '/galaxy/api/admin/rooms', { cookie: a.cookie })).statusCode).toBe(403);
    const closed = await post(ctx.app, `/galaxy/api/admin/rooms/${room.code}/close`, { reason: 'Prueba de cierre' }, { cookie: staff });
    expect(closed.statusCode).toBe(200);
    await settle();
    expect(sa.events).toContainEqual({ type: 'room', room: null, why: 'closed' });
    expect((await rooms(a)).mine).toBeNull();
    sa.ws.terminate();
  });
});

// Blue/green deploys (scaling step 4b): the room cookie that keeps a player's room requests on the process that has
// the room. An app with a color sets and clears it; the default test app (no color) never does (checked above: no
// cookie test fails there, and the one below asserts it outright).
describe('la cookie de la sala con dos colores', () => {
  let blue: Awaited<ReturnType<typeof testApp>>;
  beforeAll(async () => {
    blue = await testApp({ env: { color: 'blue' }, configOverrides: { coop: { maxRooms: 500 } } });
  });
  afterAll(() => blue.close());

  async function bluePlayer() {
    const username = uniqueName('rcol');
    const res = await post(blue.app, '/galaxy/api/auth/register', { username, password: 'una-clave-larga' });
    const cookie = sessionCookie(res);
    await put(blue.app, '/galaxy/api/tutorial', { action: 'skip' }, { cookie });
    return { cookie, id: (res.json() as { id: string }).id, username };
  }
  const srv = (res: { headers: Record<string, unknown> }) => [res.headers['set-cookie']].flat().filter((c): c is string => typeof c === 'string' && c.startsWith('gs_srv='));
  const STICK = 'gs_srv=blue; Path=/galaxy/api; HttpOnly; Secure; SameSite=Strict';

  test('crear, unirse y entrar rápido dejan la cookie gs_srv con el color', async () => {
    const [a, b, c] = [await bluePlayer(), await bluePlayer(), await bluePlayer()];
    const made = await post(blue.app, '/galaxy/api/rooms', { kind: 'public', sector: 'outer-nebula' }, { cookie: a.cookie });
    expect(made.statusCode, made.body).toBe(200);
    expect(srv(made)).toEqual([STICK]);
    const joined = await post(blue.app, '/galaxy/api/rooms/join', { code: (made.json() as RoomView).code }, { cookie: b.cookie });
    expect(joined.statusCode, joined.body).toBe(200);
    expect(srv(joined)).toEqual([STICK]);
    const quick = await post(blue.app, '/galaxy/api/rooms/quick', undefined, { cookie: c.cookie });
    expect(quick.statusCode, quick.body).toBe(200);
    expect(srv(quick)).toEqual([STICK]);
  });

  test('salir de la sala borra gs_srv', async () => {
    const a = await bluePlayer();
    await post(blue.app, '/galaxy/api/rooms', { kind: 'private', sector: 'outer-nebula' }, { cookie: a.cookie });
    const left = await post(blue.app, '/galaxy/api/rooms/leave', undefined, { cookie: a.cookie });
    expect(srv(left)).toHaveLength(1);
    expect(srv(left)[0]).toMatch(/^gs_srv=; .*Path=\/galaxy\/api/);
  });

  test('la lista de salas borra gs_srv si ya no estás en ninguna y la pone si estás en una y te falta', async () => {
    const a = await bluePlayer();
    // In no room with a stale cookie (a room that closed, or a color that is gone): cleared.
    const none = await get(blue.app, '/galaxy/api/rooms', { cookie: a.cookie, headers: { cookie: `gs_sid=${a.cookie}; gs_srv=green` } });
    expect(none.statusCode, none.body).toBe(200);
    expect(srv(none)[0]).toMatch(/^gs_srv=; /);
    await post(blue.app, '/galaxy/api/rooms', { kind: 'private', sector: 'outer-nebula' }, { cookie: a.cookie });
    // In a room here without the cookie: set.
    expect(srv(await get(blue.app, '/galaxy/api/rooms', { cookie: a.cookie }))).toEqual([STICK]);
    // With it already: nothing.
    expect(srv(await get(blue.app, '/galaxy/api/rooms', { cookie: a.cookie, headers: { cookie: `gs_sid=${a.cookie}; gs_srv=blue` } }))).toEqual([]);
  });

  test('sin color no se pone ninguna cookie de sala', async () => {
    const p = await player();
    const made = await act(p, '', { kind: 'private', sector: 'outer-nebula' });
    expect(made.statusCode, made.body).toBe(200);
    expect(srv(made)).toEqual([]);
    expect(srv(await act(p, '/leave'))).toEqual([]);
  });
});

// Blue/green deploys (scaling step 4b): the old color drains. Its lobbies close with a reason, nobody opens or joins a
// room there any more, and a run that ends closes its room instead of sending it back to waiting.
describe('al drenar', () => {
  let green: Awaited<ReturnType<typeof testApp>>;
  beforeAll(async () => {
    green = await testApp({ env: { color: 'green' }, configOverrides: { coop: { maxRooms: 500 } } });
  });
  afterAll(() => green.close());

  async function greenPlayer() {
    const username = uniqueName('rdrn');
    const res = await post(green.app, '/galaxy/api/auth/register', { username, password: 'una-clave-larga' });
    const cookie = sessionCookie(res);
    await put(green.app, '/galaxy/api/tutorial', { action: 'skip' }, { cookie });
    // A group run needs the probe test done.
    await post(green.app, '/galaxy/api/probe-test', { answers: PROBE_TEST.questions.map((q) => q.answers.indexOf('lumen' as never)) }, { cookie });
    return { cookie, id: (res.json() as { id: string }).id, username };
  }
  async function liveOn(p: { cookie: string }) {
    const events: LiveEvent[] = [];
    let closed!: Promise<number>;
    await green.app.injectWS(
      '/galaxy/api/live/ws',
      { headers: { origin: ORIGIN, cookie: `gs_sid=${p.cookie}` } },
      {
        onInit: (socket) => {
          socket.on('message', (data) => events.push(JSON.parse(String(data)) as LiveEvent));
          closed = new Promise<number>((resolve) => socket.on('close', (code) => resolve(code)));
        },
      },
    );
    return { events, closed: () => closed };
  }
  const srv = (res: { headers: Record<string, unknown> }) => [res.headers['set-cookie']].flat().filter((c): c is string => typeof c === 'string' && c.startsWith('gs_srv='));

  test('una sala sin empezar se cierra con el aviso de que el servidor se ha actualizado, y el directo se va al otro color', async () => {
    const [a, b, c, d] = [await greenPlayer(), await greenPlayer(), await greenPlayer(), await greenPlayer()];
    // A run that plays keeps its room (and the drain waits for it); a lobby closes.
    const lobby = (await post(green.app, '/galaxy/api/rooms', { kind: 'private', sector: 'outer-nebula' }, { cookie: a.cookie })).json() as RoomView;
    await post(green.app, '/galaxy/api/rooms/join', { code: lobby.code }, { cookie: b.cookie });
    const playing = (await post(green.app, '/galaxy/api/rooms', { kind: 'private', sector: 'outer-nebula' }, { cookie: c.cookie })).json() as RoomView;
    await post(green.app, '/galaxy/api/rooms/join', { code: playing.code }, { cookie: d.cookie });
    await post(green.app, '/galaxy/api/rooms/ready', { ready: true }, { cookie: d.cookie });
    const started = await post(green.app, '/galaxy/api/rooms/start', undefined, { cookie: c.cookie });
    expect(started.statusCode, started.body).toBe(200);
    const runId = (started.json() as RoomView).run!.id;
    const [la, lb] = [await liveOn(a), await liveOn(b)];
    await settle();

    const drained = green.app.drain.start();
    await settle(300);
    expect(green.app.drain.draining()).toBe(true);
    for (const l of [la, lb]) {
      expect(l.events).toContainEqual({ type: 'room', room: null, why: 'updated' });
      expect(await l.closed()).toBe(RECONNECT_NOW);
    }
    const listed = await get(green.app, '/galaxy/api/rooms', { cookie: a.cookie, headers: { cookie: `gs_sid=${a.cookie}; gs_srv=green` } });
    expect((listed.json() as RoomsView).mine).toBeNull();
    expect(srv(listed)[0]).toMatch(/^gs_srv=; /);
    // The playing room is still there for its players.
    expect((await get(green.app, '/galaxy/api/rooms', { cookie: c.cookie })).json()).toMatchObject({ mine: { code: playing.code, state: 'running' } });

    // Its run ends: the room closes instead of waiting again, and with no run left the drain is over.
    await (green.app as unknown as { galaxyCoop: CoopService }).galaxyCoop.onRunEnded(playing.id, runId);
    expect((await get(green.app, '/galaxy/api/rooms', { cookie: c.cookie })).json()).toMatchObject({ mine: null });
    green.app.drain.hurry();
    expect(['empty', 'hurry']).toContain(await drained);
  });

  test('crear, unirse o entrar rápido responde server_updating y borra gs_srv', async () => {
    // A drain happens once: this one is the previous test's, or starts here if that one stopped early.
    const p = await greenPlayer();
    void green.app.drain.start();
    green.app.drain.hurry();
    await settle(100);
    for (const [path, body] of [
      ['', { kind: 'public', sector: 'outer-nebula' }],
      ['/join', { code: 'ABCDEF' }],
      ['/quick', undefined],
    ] as const) {
      const res = await post(green.app, `/galaxy/api/rooms${path}`, body, { cookie: p.cookie });
      expect(res.statusCode, path).toBe(503);
      expect(res.json()).toMatchObject({ error: 'server_updating' });
      expect(srv(res)[0]).toMatch(/^gs_srv=; /);
    }
  });
});
