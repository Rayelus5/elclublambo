import { randomBytes } from 'node:crypto';
import cookie from '@fastify/cookie';
import websocket from '@fastify/websocket';
import { type AdmissionEvent, type ConfigValue, RECONNECT_NOW } from '@galaxy/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type WebSocket from 'ws';
import { readPass, readTicket } from '../../src/admission/pass';
import { registerAdmissionRoutes } from '../../src/admission/routes';
import { registerAdmissionGate } from '../../src/admission/gate';
import { ADMISSION_COOKIE, type Admission, createAdmission, TICKET_COOKIE } from '../../src/admission/service';
import type { Lane } from '../../src/admission/pass';
import '../../src/auth/guards';
import type { ConfigReader } from '../../src/config/reader';
import { HttpError } from '../../src/errors';
import { createMetrics, type GalaxyMetrics, registerRequestMetrics } from '../../src/metrics';

// The waiting room's gate (scaling spec, step 3): a minimal app with the real gate and routes, a fake session from a
// test header, a fake clock driven by hand and the 1 s / 5 s clocks called directly.

const ORIGIN = 'https://galaxysurvivor.es';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const A = id(1);
const B = id(2);
const C = id(3);
const D = id(4);
const STAFF = id(9);
const MIN = 60_000;

interface Harness {
  app: FastifyInstance;
  admission: Admission;
  cfg: ConfigValue<'admission'>;
  clock: { at: number };
  vipCalls: string[];
  vips: Set<string>;
  vipFails: { on: boolean };
  online: Set<string>;
  admittedLanes: Lane[];
  jars: Map<string, Map<string, string>>;
  /** The queue sockets' handle (scaling step 4b: the drain moves them). */
  queue: { moveAll(): void };
  metrics: GalaxyMetrics;
  call(who: string, url: string, opts?: { method?: 'GET' | 'HEAD' | 'POST'; jarOf?: string; staff?: boolean }): Promise<{ status: number; body: unknown; set: Set<string> }>;
}

let open: FastifyInstance[] = [];
afterEach(async () => {
  await Promise.all(open.map((a) => a.close()));
  open = [];
});

async function harness(opts: { maxOnline?: number; warm?: boolean } = {}): Promise<Harness> {
  const clock = { at: 1_797_000_000_000 };
  const cfg: ConfigValue<'admission'> = { enabled: true, maxOnline: opts.maxOnline ?? 2 };
  const config = { get: async () => cfg, getVersioned: async () => ({ value: cfg, version: 1 }) } as unknown as ConfigReader;
  const vipCalls: string[] = [];
  const vips = new Set<string>();
  const vipFails = { on: false };
  const online = new Set<string>();
  const admittedLanes: Lane[] = [];
  let queue: { moveAll(): void } = { moveAll: () => {} };
  const admission = createAdmission({
    config,
    key: randomBytes(32),
    now: () => clock.at,
    online: () => online,
    isVip: async (who) => {
      vipCalls.push(who);
      if (vipFails.on) throw new Error('db down');
      return vips.has(who);
    },
    startedAt: opts.warm ? clock.at : clock.at - 10 * MIN,
    onAdmitted: (lane) => admittedLanes.push(lane),
  });
  const app = Fastify();
  await app.register(cookie);
  await app.register(websocket);
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.code });
    return reply.code(500).send({ error: 'internal' });
  });
  const metrics = createMetrics();
  await app.register(async (api) => {
    registerRequestMetrics(api, metrics);
    api.decorateRequest('session', null);
    api.addHook('preHandler', async (req) => {
      const who = req.headers['x-test-account'];
      if (typeof who !== 'string') return;
      const staff = req.headers['x-test-staff'] === '1';
      req.session = { sessionId: `s-${who}`, accountId: who, username: 'u', roles: staff ? ['admin'] : [], mfa: staff };
    });
    registerAdmissionGate(api, admission);
    queue = registerAdmissionRoutes(api, admission, [ORIGIN]);
    api.get('/galaxy/api/station', async () => ({ ok: true }));
    // A gated socket, like the live one: its upgrade goes through the gate without cookies back.
    api.get('/galaxy/api/live/ws', { websocket: true }, (socket) => socket.close(1000, 'ok'));
    api.get('/galaxy/api/health', async () => ({ ok: true }));
    api.get('/galaxy/api/auth/me', async () => ({ ok: true }));
    api.post('/galaxy/api/auth/login', async () => ({ ok: true }));
    // What the real logout adds for the waiting room (auth/routes.ts, onLogout).
    api.post('/galaxy/api/auth/logout', async (req, reply) => {
      if (req.session) admission.release(reply, req.session.accountId);
      return reply.code(204).send();
    });
  });
  await app.ready();
  open.push(app);
  const jars = new Map<string, Map<string, string>>();
  const jar = (who: string) => jars.get(who) ?? jars.set(who, new Map()).get(who)!;
  const call: Harness['call'] = async (who, url, o = {}) => {
    const cookies = Object.fromEntries(jar(o.jarOf ?? who));
    const res = await app.inject({
      method: o.method ?? 'GET',
      url,
      cookies,
      headers: { 'x-test-account': who, ...(o.staff ? { 'x-test-staff': '1' } : {}), origin: ORIGIN },
    });
    const set = new Set<string>();
    for (const c of res.cookies as { name: string; value: string }[]) {
      set.add(c.name);
      if (c.value === '') jar(who).delete(c.name);
      else jar(who).set(c.name, c.value);
    }
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null, set };
  };
  return { app, admission, cfg, clock, vipCalls, vips, vipFails, online, admittedLanes, jars, call, queue, metrics };
}

async function openQueue(h: Harness, who: string, origin = ORIGIN) {
  const events: AdmissionEvent[] = [];
  const cookies = h.jars.get(who) ?? new Map();
  const cookieHeader = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  // Listeners go on before the socket opens: the server speaks as soon as it accepts.
  let closed!: Promise<number>;
  const ws: WebSocket = await h.app.injectWS(
    '/galaxy/api/admission/ws',
    { headers: { origin, 'x-test-account': who, cookie: cookieHeader } },
    {
      onInit: (socket) => {
        socket.on('message', (data) => events.push(JSON.parse(String(data)) as AdmissionEvent));
        closed = new Promise<number>((resolve) => socket.on('close', (code) => resolve(code)));
      },
    },
  );
  return { ws, events, closed };
}

const settle = () => new Promise((r) => setTimeout(r, 30));

describe('la barrera de la sala de espera', () => {
  it('por debajo del tope entra y recibe su pase', async () => {
    const h = await harness();
    const r = await h.call(A, '/galaxy/api/station');
    expect(r.status).toBe(200);
    expect(r.set.has(ADMISSION_COOKIE)).toBe(true);
    expect(h.admission.store.inside()).toBe(1);
  });

  it('con el tope lleno responde 503 queue y apunta el puesto', async () => {
    const h = await harness();
    await h.call(A, '/galaxy/api/station');
    await h.call(B, '/galaxy/api/station');
    const r = await h.call(C, '/galaxy/api/station');
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ error: 'queue' });
    expect(r.set.has(TICKET_COOKIE)).toBe(true);
    expect(h.admission.store.position(C)).toEqual({ position: 1, lane: 'normal' });
  });

  it('quien trae pase entra aunque el tope esté lleno, y aunque lo bajen a 1', async () => {
    const h = await harness();
    await h.call(A, '/galaxy/api/station');
    await h.call(B, '/galaxy/api/station');
    h.cfg.maxOnline = 1;
    expect((await h.call(A, '/galaxy/api/station')).status).toBe(200);
    expect((await h.call(B, '/galaxy/api/station')).status).toBe(200);
    expect((await h.call(C, '/galaxy/api/station')).status).toBe(503);
  });

  it('un pase de otra cuenta no vale', async () => {
    const h = await harness();
    await h.call(A, '/galaxy/api/station');
    await h.call(B, '/galaxy/api/station');
    expect((await h.call(C, '/galaxy/api/station', { jarOf: A })).status).toBe(503);
  });

  it('un admin entra con el tope lleno y cualquiera puede iniciar sesión', async () => {
    const h = await harness();
    await h.call(A, '/galaxy/api/station');
    await h.call(B, '/galaxy/api/station');
    const admin = await h.call(STAFF, '/galaxy/api/station', { staff: true });
    expect(admin.status).toBe(200);
    expect(admin.set.has(ADMISSION_COOKIE)).toBe(true);
    expect((await h.call(C, '/galaxy/api/auth/login', { method: 'POST' })).status).toBe(200);
    expect((await h.call(C, '/galaxy/api/auth/me')).status).toBe(200);
    expect((await h.call(C, '/galaxy/api/health', { method: 'HEAD' })).status).toBe(200);
  });

  it('el 503 solo pregunta si es VIP la primera vez', async () => {
    const h = await harness();
    h.vips.add(C);
    await h.call(A, '/galaxy/api/station');
    await h.call(B, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    expect(h.vipCalls).toEqual([C]);
    expect(h.admission.store.position(C)).toEqual({ position: 1, lane: 'vip' });
  });

  // The web's heartbeat with credentials comes with the waiting room's screen; any request with a pass counts.
  it('una petición con pase cada poco mantiene la señal', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    for (let i = 0; i < 12; i++) {
      h.clock.at += 15_000;
      expect((await h.call(A, '/galaxy/api/health', { method: 'HEAD' })).status).toBe(200);
      await h.admission.tick();
    }
    expect(h.admission.store.inside()).toBe(1);
    expect((await h.call(B, '/galaxy/api/station')).status).toBe(503);
  });

  it('sin señales durante 2 min deja el sitio libre', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    h.clock.at += 2 * MIN + 1;
    await h.admission.tick();
    expect((await h.call(B, '/galaxy/api/station')).status).toBe(200);
  });

  it('el pase se renueva cuando le quedan menos de 15 min', async () => {
    const h = await harness();
    const start = h.clock.at;
    await h.call(A, '/galaxy/api/station');
    h.clock.at += 10 * MIN;
    expect((await h.call(A, '/galaxy/api/station')).set.has(ADMISSION_COOKIE)).toBe(false);
    h.clock.at += 6 * MIN;
    expect((await h.call(A, '/galaxy/api/station')).set.has(ADMISSION_COOKIE)).toBe(true);
    const pass = readPass(h.admission.key, h.jars.get(A)!.get(ADMISSION_COOKIE));
    expect(pass?.exp).toBe(start + 16 * MIN + 30 * MIN);
  });

  it('apagada, entra todo el mundo', async () => {
    const h = await harness({ maxOnline: 1 });
    h.cfg.enabled = false;
    for (const who of [A, B, C]) expect((await h.call(who, '/galaxy/api/station')).status).toBe(200);
  });

  it('quien ya está dentro entra desde otro dispositivo sin hacer cola', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    h.jars.delete(A);
    expect((await h.call(A, '/galaxy/api/station')).status).toBe(200);
  });

  it('los conectados al socket en vivo cuentan dentro', async () => {
    const h = await harness({ maxOnline: 1 });
    h.online.add(D);
    await h.admission.tick();
    expect((await h.call(A, '/galaxy/api/station')).status).toBe(503);
  });

  it('durante el calentamiento, nadie de la cola recibe turno y solo se entra directo hasta la mitad del tope', async () => {
    const h = await harness({ maxOnline: 4, warm: true });
    expect((await h.call(A, '/galaxy/api/station')).status).toBe(200);
    expect((await h.call(B, '/galaxy/api/station')).status).toBe(200);
    expect((await h.call(C, '/galaxy/api/station')).status).toBe(503);
    await h.admission.tick();
    expect(h.admission.store.admitted(C)).toBe(false);
    // Asking again keeps the place, which lives 60 s without the queue socket.
    h.clock.at += 50_000;
    expect((await h.call(C, '/galaxy/api/station')).status).toBe(503);
    h.clock.at += 41_000;
    await h.admission.tick();
    expect(h.admission.store.admitted(C)).toBe(true);
  });

  it('quien tiene turno y pide algo entra sin reclamarlo antes', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(B, '/galaxy/api/station');
    h.cfg.maxOnline = 2;
    await h.admission.tick();
    const r = await h.call(B, '/galaxy/api/station');
    expect(r.status).toBe(200);
    expect(r.set.has(ADMISSION_COOKIE)).toBe(true);
    expect(h.admittedLanes).toEqual(['normal']);
  });
});

describe('lo que arregló la revisión final', () => {
  const ticketOf = (h: Harness, who: string) => readTicket(h.admission.key, h.jars.get(who)?.get(TICKET_COOKIE));

  it('una subida a websocket no gasta el turno', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    h.cfg.maxOnline = 2;
    await h.admission.tick();
    const cookie = [...h.jars.get(C)!].map(([k, v]) => `${k}=${v}`).join('; ');
    await h.app.injectWS('/galaxy/api/live/ws', { headers: { origin: ORIGIN, 'x-test-account': C, cookie } }).then(
      (ws) => ws.terminate(),
      () => undefined,
    );
    expect(h.admission.store.admitted(C)).toBe(true);
    expect(h.admission.store.position(C)).toBeNull();
    const claim = await h.call(C, '/galaxy/api/admission/claim', { method: 'POST' });
    expect(claim.status).toBe(200);
    expect(claim.set.has(ADMISSION_COOKIE)).toBe(true);
  });

  it('quien ya está dentro reclama y recibe su pase', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    h.jars.delete(A);
    const claim = await h.call(A, '/galaxy/api/admission/claim', { method: 'POST' });
    expect(claim.status).toBe(200);
    expect(claim.set.has(ADMISSION_COOKIE)).toBe(true);
  });

  it('quien ya está dentro recibe admit en el socket de la cola', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    h.jars.delete(A);
    const q = await openQueue(h, A);
    expect(await q.closed).toBe(1000);
    expect(q.events).toEqual([{ type: 'admit' }]);
  });

  it('el 503 renueva el puesto sin cambiar su llegada', async () => {
    const h = await harness({ maxOnline: 1 });
    const t0 = h.clock.at;
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    h.clock.at += 2 * MIN;
    await h.call(C, '/galaxy/api/station');
    expect(ticketOf(h, C)).toMatchObject({ arrivedAt: t0, touchedAt: t0 + 2 * MIN });
  });

  it('un puesto sin renovar en 3 min cuenta como llegada nueva', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    h.clock.at += 3 * MIN + 1;
    await h.call(A, '/galaxy/api/station');
    await h.admission.tick();
    await h.call(C, '/galaxy/api/station');
    expect(ticketOf(h, C)).toMatchObject({ arrivedAt: h.clock.at, touchedAt: h.clock.at });
  });

  it('con un puesto caducado el socket se cierra con 4409', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    h.clock.at += 3 * MIN + 1;
    // By then the 1 s clock has dropped the place in memory: only the old cookie is left.
    await h.call(A, '/galaxy/api/station');
    await h.admission.tick();
    const q = await openQueue(h, C);
    expect(await q.closed).toBe(4409);
  });

  it('reclamar sin turno renueva el puesto', async () => {
    const h = await harness({ maxOnline: 1 });
    const t0 = h.clock.at;
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    h.clock.at += 2 * MIN;
    const claim = await h.call(C, '/galaxy/api/admission/claim', { method: 'POST' });
    expect(claim.status).toBe(409);
    expect(ticketOf(h, C)).toMatchObject({ arrivedAt: t0, touchedAt: t0 + 2 * MIN });
  });

  it('al entrar se borra el puesto', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    expect(h.jars.get(C)!.has(TICKET_COOKIE)).toBe(true);
    h.cfg.maxOnline = 2;
    h.clock.at += 61_000;
    await h.call(A, '/galaxy/api/station');
    await h.admission.tick();
    expect((await h.call(C, '/galaxy/api/station')).status).toBe(200);
    expect(h.jars.get(C)!.has(TICKET_COOKIE)).toBe(false);
  });

  it('reclamar sin puesto entra si hay hueco', async () => {
    const h = await harness({ maxOnline: 2 });
    const claim = await h.call(C, '/galaxy/api/admission/claim', { method: 'POST' });
    expect(claim.status).toBe(200);
    expect(claim.body).toEqual({ admitted: true });
    expect(claim.set.has(ADMISSION_COOKIE)).toBe(true);
  });

  it('reclamar sin puesto con el juego lleno da puesto nuevo', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    const claim = await h.call(C, '/galaxy/api/admission/claim', { method: 'POST' });
    expect(claim.status).toBe(409);
    expect(ticketOf(h, C)).toMatchObject({ arrivedAt: h.clock.at, touchedAt: h.clock.at, lane: 'normal' });
    expect(h.admission.store.position(C)).toEqual({ position: 1, lane: 'normal' });
  });

  it('si falla la consulta de VIP espera en la fila normal', async () => {
    const h = await harness({ maxOnline: 1 });
    h.vipFails.on = true;
    await h.call(A, '/galaxy/api/station');
    const r = await h.call(C, '/galaxy/api/station');
    expect(r.status).toBe(503);
    expect(r.body).toEqual({ error: 'queue' });
    expect(h.admission.store.position(C)).toEqual({ position: 1, lane: 'normal' });
  });

  it('sin cookie de puesto no pregunta otra vez si es VIP mientras sigue en la cola', async () => {
    const h = await harness({ maxOnline: 1 });
    h.vips.add(C);
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    h.jars.delete(C);
    h.clock.at += 1_000;
    await h.call(C, '/galaxy/api/station');
    expect(h.vipCalls).toEqual([C]);
    expect(h.admission.store.position(C)).toEqual({ position: 1, lane: 'vip' });
  });
});

describe('el socket de la cola y el turno', () => {
  it('el socket de la cola da el puesto al conectar', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    const q = await openQueue(h, C);
    await settle();
    expect(q.events[0]).toEqual({ type: 'position', position: 1, lane: 'normal', etaMinutes: null });
    q.ws.close();
  });

  it('cuando hay sitio llega admit y el turno da el pase', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    const q = await openQueue(h, C);
    await settle();
    h.cfg.maxOnline = 2;
    await h.admission.tick();
    await settle();
    expect(q.events.at(-1)).toEqual({ type: 'admit' });
    const claim = await h.call(C, '/galaxy/api/admission/claim', { method: 'POST' });
    expect(claim.status).toBe(200);
    expect(claim.body).toEqual({ admitted: true });
    expect(claim.set.has(ADMISSION_COOKIE)).toBe(true);
    expect(h.jars.get(C)!.has(TICKET_COOKIE)).toBe(false);
    expect(h.admittedLanes).toEqual(['normal']);
    expect((await h.call(C, '/galaxy/api/station')).status).toBe(200);
    q.ws.close();
  });

  it('las posiciones se repiten cada poco con el tiempo estimado', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    for (const who of [B, C]) await h.call(who, '/galaxy/api/station');
    const q = await openQueue(h, C);
    await settle();
    h.cfg.maxOnline = 2;
    await h.admission.tick();
    await h.call(B, '/galaxy/api/admission/claim', { method: 'POST' });
    h.admission.sendPositions();
    await settle();
    expect(q.events.at(-1)).toEqual({ type: 'position', position: 1, lane: 'normal', etaMinutes: 10 });
    q.ws.close();
  });

  it('reclamar sin turno con el juego lleno da 409', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    const r = await h.call(D, '/galaxy/api/admission/claim', { method: 'POST' });
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: 'queue' });
  });

  it('sin puesto el socket se cierra con 4409', async () => {
    const h = await harness();
    const q = await openQueue(h, D);
    expect(await q.closed).toBe(4409);
  });

  it('desde otro origen el socket se cierra con 4403', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    const q = await openQueue(h, C, 'https://otro.example');
    expect(await q.closed).toBe(4403);
  });

  it('quien ya tiene pase recibe admit y el socket se cierra', async () => {
    const h = await harness();
    await h.call(A, '/galaxy/api/station');
    const q = await openQueue(h, A);
    expect(await q.closed).toBe(1000);
    expect(q.events).toEqual([{ type: 'admit' }]);
  });
});

// Blue/green deploys (scaling step 4b): the draining color sends its queue sockets to the new one with «reconnect now»;
// the queued player's ticket is signed, so the new color keeps their place.
describe('al drenar', () => {
  it('mover los sockets de la cola los cierra con el código de reconectar ya, también los que llegan después', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    const q = await openQueue(h, C);
    await settle();
    h.queue.moveAll();
    expect(await q.closed).toBe(RECONNECT_NOW);
    const late = await openQueue(h, C);
    expect(await late.closed).toBe(RECONNECT_NOW);
  });
});

// Waiting room minors (2026-12-15).
describe('los detalles de la sala de espera', () => {
  it('ver si hay sitio no cuenta la cola por filas', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    const queued = vi.spyOn(h.admission.store, 'queued');
    h.cfg.maxOnline = 5;
    expect(h.admission.hasRoom(h.cfg, h.clock.at)).toBe(false);
    expect(queued).not.toHaveBeenCalled();
  });

  it('una cuenta tiene como mucho 3 sockets de cola; el cuarto se cierra con 4429', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    const three = [await openQueue(h, C), await openQueue(h, C), await openQueue(h, C)];
    const fourth = await openQueue(h, C);
    expect(await fourth.closed).toBe(4429);
    await settle();
    for (const q of three) expect(q.events[0]).toMatchObject({ type: 'position', position: 1 });
    three[0]!.ws.terminate();
    for (let i = 0; i < 100 && h.admission.listeners(C) > 2; i++) await settle();
    expect(h.admission.listeners(C)).toBe(2);
    const again = await openQueue(h, C);
    await settle();
    expect(h.admission.listeners(C)).toBe(3);
    expect(again.events[0]).toMatchObject({ type: 'position', position: 1 });
    for (const q of [...three.slice(1), again]) q.ws.close();
  });

  it('cerrar sesión libera el sitio de dentro y borra el pase y el puesto', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    const out = await h.call(A, '/galaxy/api/auth/logout', { method: 'POST' });
    expect(out.status).toBe(204);
    expect(out.set.has(ADMISSION_COOKIE)).toBe(true);
    expect(h.jars.get(A)!.has(ADMISSION_COOKIE)).toBe(false);
    // The seat is free at once, not after 2 min: the next in line gets it on the next second.
    await h.admission.tick();
    expect(h.admission.store.admitted(C)).toBe(true);
  });

  it('salir de la cola cerrando sesión libera el puesto y borra su cookie', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    await h.call(C, '/galaxy/api/station');
    await h.call(D, '/galaxy/api/station');
    expect(h.admission.store.position(D)?.position).toBe(2);
    const out = await h.call(C, '/galaxy/api/auth/logout', { method: 'POST' });
    expect(out.set.has(TICKET_COOKIE)).toBe(true);
    expect(h.jars.get(C)!.has(TICKET_COOKIE)).toBe(false);
    expect(h.admission.store.position(C)).toBeNull();
    expect(h.admission.store.position(D)?.position).toBe(1);
  });

  it('el 503 de la cola se cuenta aparte, no como un error del servidor', async () => {
    const h = await harness({ maxOnline: 1 });
    await h.call(A, '/galaxy/api/station');
    expect((await h.call(C, '/galaxy/api/station')).status).toBe(503);
    const text = await h.metrics.render();
    expect(text).toContain('galaxy_http_requests_total{route="/galaxy/api/station",method="GET",status="queue"} 1');
    expect(text).not.toContain('status="5xx"');
  });
});
