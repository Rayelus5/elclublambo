// The waiting room's heart (scaling spec, step 3): the queue, the two clocks and the sockets that hear their turn.
// Every second it counts who is online, frees what went stale and gives turns to the first in line while there is
// room under admission.maxOnline (never during the first 90 s after a start, while players reconnect). Every 5 s it
// tells each queued socket its position and a rough wait.
import { type AdmissionEvent, type ConfigValue, configSchemas } from '@galaxy/shared';
import type { FastifyReply } from 'fastify';
import { isStaff } from '../auth/guards';
import type { SessionInfo } from '../auth/sessions';
import type { ConfigReader } from '../config/reader';
import { type Lane, readTicket, signPass, signTicket, type Ticket } from './pass';
import { type AdmissionStore, MemoryAdmissionStore } from './store';

export const ADMISSION_COOKIE = 'gs_adm';
export const TICKET_COOKIE = 'gs_q';
/** A pass lasts 30 min and is renewed when under 15 min are left. */
export const PASS_MS = 30 * 60_000;
export const RENEW_MS = 15 * 60_000;
/** The ticket cookie's life in the browser; every refresh signs it again. */
export const TICKET_MS = 2 * 60 * 60_000;
/**
 * A ticket not refreshed for this long is a new arrival: the queue keeps a place without a socket for 1 min, so an old
 * cookie must not bring back a place given up long ago. The waiting room's screen refreshes it with the claim.
 */
export const TICKET_STALE_MS = 3 * 60_000;
/** After a start nobody gets a turn from the queue, and only half the cap enters directly. */
export const WARMUP_MS = 90_000;

/** Same attributes as gs_sid (GDD §18.2). */
const COOKIE_ATTRS = { httpOnly: true, secure: true, sameSite: 'strict', path: '/galaxy' } as const;

export interface AdmissionDeps {
  config: ConfigReader;
  key: Buffer;
  /** ms since the epoch. */
  now: () => number;
  /** Accounts with an open live socket: they count as inside. */
  online: () => Iterable<string>;
  isVip: (accountId: string) => Promise<boolean>;
  startedAt?: number;
  /** A turn was claimed, from this lane (for the metrics). */
  onAdmitted?: (lane: Lane) => void;
  log?: { error(o: object, msg: string): void };
}

export interface AdmissionCounts {
  inside: number;
  cap: number;
  queued: { vip: number; normal: number };
  perMinute: number;
}

export interface Admission {
  readonly store: AdmissionStore;
  readonly key: Buffer;
  now(): number;
  settings(): Promise<ConfigValue<'admission'>>;
  isVip(accountId: string): Promise<boolean>;
  warming(at: number): boolean;
  /** Whether a newcomer may enter without queueing now: nobody waits and there is room under the cap. */
  hasRoom(cfg: ConfigValue<'admission'>, at: number): boolean;
  /** Sets a fresh pass and counts the signal; drops the ticket cookie when the request carried one. */
  grant(reply: FastifyReply | null, accountId: string, at: number, hadTicket?: boolean): void;
  /** Consumes the account's turn, if it has one: sets the pass, drops the ticket and counts the admission. */
  claimTurn(reply: FastifyReply | null, accountId: string, at: number): boolean;
  setTicket(reply: FastifyReply, t: Ticket): void;
  /** Logout: frees the account's place, turn and seat inside at once, and drops the pass and the ticket. */
  release(reply: FastifyReply | null, accountId: string | null): void;
  /** How many queue sockets this account has open. */
  listeners(accountId: string): number;
  /**
   * Where this account waits: its place in this process, else a ticket refreshed in the last 3 min, else null. The
   * place in memory wins, keeping the oldest arrival and the VIP lane if either says so.
   */
  placeFor(accountId: string, rawTicket: string | undefined, at: number): { lane: Lane; arrivedAt: number } | null;
  /**
   * The way in for someone without a pass or a turn: staff, an account already counted inside, a disabled room or room
   * under the cap enter (true, pass set); anyone else keeps or gets a place and a refreshed ticket (false).
   */
  enterOrQueue(reply: FastifyReply | null, s: SessionInfo, rawTicket: string | undefined, at: number): Promise<boolean>;
  /** A queue socket for this account; returns its unsubscribe. */
  subscribe(accountId: string, send: (e: AdmissionEvent) => void): () => void;
  /** The 1 s clock. */
  tick(): Promise<void>;
  /** The 5 s clock. */
  sendPositions(): void;
  counts(): AdmissionCounts;
  start(): void;
  stop(): void;
}

/** Builds the waiting room. `start()` runs its clocks; tests call `tick()` and `sendPositions()` by hand. */
export function createAdmission(deps: AdmissionDeps): Admission {
  const store: AdmissionStore = new MemoryAdmissionStore();
  const startedAt = deps.startedAt ?? deps.now();
  const sockets = new Map<string, Set<(e: AdmissionEvent) => void>>();
  let cap = configSchemas.admission.parse({}).maxOnline;
  let timers: NodeJS.Timeout[] = [];

  const send = (accountId: string, e: AdmissionEvent) => {
    for (const fn of sockets.get(accountId) ?? []) fn(e);
  };
  const warming = (at: number) => at - startedAt < WARMUP_MS;

  const admission: Admission = {
    store,
    key: deps.key,
    now: deps.now,
    settings: () => deps.config.get('admission'),
    isVip: deps.isVip,
    warming,
    hasRoom(cfg, at) {
      if (store.waiting() > 0) return false;
      const limit = warming(at) ? Math.floor(cfg.maxOnline / 2) : cfg.maxOnline;
      return store.inside() < limit;
    },
    grant(reply, accountId, at, hadTicket = false) {
      reply?.setCookie(ADMISSION_COOKIE, signPass(deps.key, { accountId, exp: at + PASS_MS }), { ...COOKIE_ATTRS, maxAge: PASS_MS / 1000 });
      if (hadTicket) reply?.setCookie(TICKET_COOKIE, '', { ...COOKIE_ATTRS, maxAge: 0, expires: new Date(0) });
      store.seen(accountId, at);
    },
    claimTurn(reply, accountId, at) {
      const lane = store.claim(accountId, at);
      if (!lane) return false;
      admission.grant(reply, accountId, at, true);
      deps.onAdmitted?.(lane);
      return true;
    },
    setTicket(reply, t) {
      reply.setCookie(TICKET_COOKIE, signTicket(deps.key, t), { ...COOKIE_ATTRS, maxAge: TICKET_MS / 1000 });
    },
    release(reply, accountId) {
      if (accountId) store.forget(accountId);
      for (const name of [ADMISSION_COOKIE, TICKET_COOKIE]) reply?.setCookie(name, '', { ...COOKIE_ATTRS, maxAge: 0, expires: new Date(0) });
    },
    listeners(accountId) {
      return sockets.get(accountId)?.size ?? 0;
    },
    placeFor(accountId, rawTicket, at) {
      const t = readTicket(deps.key, rawTicket);
      const fresh = t && t.accountId === accountId && at - t.touchedAt <= TICKET_STALE_MS ? t : null;
      const place = store.placeOf(accountId);
      if (!place) return fresh ? { lane: fresh.lane, arrivedAt: fresh.arrivedAt } : null;
      if (!fresh) return place;
      return { lane: place.lane === 'vip' || fresh.lane === 'vip' ? 'vip' : 'normal', arrivedAt: Math.min(place.arrivedAt, fresh.arrivedAt) };
    },
    async enterOrQueue(reply, s, rawTicket, at) {
      const enter = () => {
        admission.grant(reply, s.accountId, at, rawTicket !== undefined);
        return true;
      };
      // Already counted inside (another device, or a pass lost with the cookies): no queue for the same account.
      if (isStaff(s) || store.present(s.accountId)) return enter();
      const cfg = await deps.config.get('admission');
      if (!cfg.enabled || admission.hasRoom(cfg, at)) return enter();
      // The database is asked about VIP only for a new arrival, and a failure queues them in the normal lane.
      const place = admission.placeFor(s.accountId, rawTicket, at) ?? {
        lane: (await deps.isVip(s.accountId).catch(() => false)) ? 'vip' : 'normal',
        arrivedAt: at,
      };
      const ticket = { accountId: s.accountId, ...place, touchedAt: at };
      if (reply) admission.setTicket(reply, ticket);
      store.enqueue(ticket, at);
      return false;
    },
    subscribe(accountId, fn) {
      const set = sockets.get(accountId) ?? new Set();
      set.add(fn);
      sockets.set(accountId, set);
      return () => {
        set.delete(fn);
        if (set.size === 0) sockets.delete(accountId);
      };
    },
    async tick() {
      const at = deps.now();
      const cfg = await deps.config.get('admission');
      cap = cfg.maxOnline;
      for (const id of deps.online()) store.seen(id, at);
      // tick() also drops what went stale, so inside() is read after a first pass with no room.
      store.tick(at, 0);
      const room = !cfg.enabled ? Number.MAX_SAFE_INTEGER : warming(at) ? 0 : cfg.maxOnline - store.inside();
      for (const id of store.tick(at, room)) send(id, { type: 'admit' });
    },
    sendPositions() {
      if (sockets.size === 0) return;
      const at = deps.now();
      const positions = store.positions();
      const perMinute = store.perMinute(at);
      for (const id of sockets.keys()) {
        const p = positions.get(id);
        if (!p) continue;
        send(id, { type: 'position', position: p.position, lane: p.lane, etaMinutes: perMinute > 0 ? Math.max(1, Math.ceil(p.position / perMinute)) : null });
      }
    },
    counts() {
      return { inside: store.inside(), cap, queued: store.queued(), perMinute: store.perMinute(deps.now()) };
    },
    start() {
      if (timers.length) return;
      const tick = setInterval(
        () => void admission.tick().catch((err: unknown) => deps.log?.error({ err: (err as Error)?.name ?? 'Error' }, 'admission_tick_failed')),
        1000,
      );
      const positions = setInterval(() => admission.sendPositions(), 5000);
      tick.unref();
      positions.unref();
      timers = [tick, positions];
    },
    stop() {
      for (const t of timers) clearInterval(t);
      timers = [];
    },
  };
  return admission;
}
