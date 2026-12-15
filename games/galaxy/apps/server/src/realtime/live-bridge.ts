// Blue/green deploys' minors (M3, 2026-12-15; spec «PRE en la SSD y detalles»): during a handover the old color keeps a
// room's requests and chat (the gs_srv cookie) but has moved its players' live sockets to the new color, so what it
// tells them (a chat line, the room) reached nobody. Now the old color sends each such notice as a Postgres notification
// on `galaxy_live`, and every color listens: the active one hands it to its sockets (LiveHub.deliver).
import type { LiveEvent } from '@galaxy/shared';
import { type Kysely, sql } from 'kysely';
import pg from 'pg';
import type { DB } from '../db/schema';

export const LIVE_CHANNEL = 'galaxy_live';
/** Postgres takes up to 8,000 bytes per notification; a margin for the encoding. */
export const LIVE_PAYLOAD_MAX = 7_500;
const RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

interface Payload {
  from: string;
  to: string[];
  event: LiveEvent;
}

/** The notifications that carry one notice to these accounts, split so each fits; none when the notice alone does not. */
export function livePayloads(from: string, to: readonly string[], event: LiveEvent): string[] {
  const out: string[] = [];
  const empty = Buffer.byteLength(JSON.stringify({ from, to: [], event }));
  if (to.length === 0 || empty + 40 > LIVE_PAYLOAD_MAX) return out;
  let batch: string[] = [];
  let size = empty;
  for (const id of to) {
    const add = Buffer.byteLength(JSON.stringify(id)) + 1;
    if (batch.length > 0 && size + add > LIVE_PAYLOAD_MAX) {
      out.push(JSON.stringify({ from, to: batch, event } satisfies Payload));
      batch = [];
      size = empty;
    }
    batch.push(id);
    size += add;
  }
  out.push(JSON.stringify({ from, to: batch, event } satisfies Payload));
  return out;
}

/** A notification read back: null when this server sent it or it is not one of ours. */
export function readLivePayload(raw: string, me: string): { to: string[]; event: LiveEvent } | null {
  let p: unknown;
  try {
    p = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!p || typeof p !== 'object') return null;
  const { from, to, event } = p as Partial<Payload>;
  if (typeof from !== 'string' || from === me || !Array.isArray(to) || !to.every((id) => typeof id === 'string')) return null;
  if (!event || typeof event !== 'object' || typeof (event as { type?: unknown }).type !== 'string') return null;
  return { to, event };
}

export interface LiveBridge {
  /** Sends a notice to the other colors (the drained hub's `forward`). */
  forward(to: string[], event: LiveEvent): void;
  /** Starts listening (a connection of its own, which comes back after a drop). */
  start(): void;
  stop(): Promise<void>;
}

export interface LiveBridgeDeps {
  db: Kysely<DB>;
  /** The database URL, for the listening connection (a pool cannot LISTEN). */
  url: string;
  /** This server's id (galaxy.servers): its own notifications are skipped. */
  serverId: string;
  deliver: (to: string[], event: LiveEvent) => void;
  log?: { error: (o: object, msg: string) => void; info?: (o: object, msg: string) => void };
}

export function createLiveBridge(deps: LiveBridgeDeps): LiveBridge {
  let client: pg.Client | null = null;
  let stopped = true;
  let attempt = 0;
  let retry: NodeJS.Timeout | undefined;

  const connect = async (): Promise<void> => {
    if (stopped) return;
    const c = new pg.Client({ connectionString: deps.url });
    client = c;
    const again = () => {
      if (stopped || client !== c) return;
      client = null;
      c.end().catch(() => undefined);
      retry = setTimeout(() => void connect(), RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)]);
      retry.unref();
    };
    c.on('error', (err) => {
      deps.log?.error({ err: err.name }, 'live_bridge_error');
      again();
    });
    c.on('end', again);
    c.on('notification', (n) => {
      if (n.channel !== LIVE_CHANNEL || !n.payload) return;
      const msg = readLivePayload(n.payload, deps.serverId);
      if (msg) deps.deliver(msg.to, msg.event);
    });
    try {
      await c.connect();
      await c.query(`LISTEN ${LIVE_CHANNEL}`);
      attempt = 0;
    } catch (err) {
      deps.log?.error({ err: (err as Error).name }, 'live_bridge_connect_failed');
      again();
    }
  };

  return {
    forward(to, event) {
      const payloads = livePayloads(deps.serverId, to, event);
      if (payloads.length === 0 && to.length > 0) deps.log?.error({ type: event.type }, 'live_bridge_too_big');
      for (const p of payloads) {
        void sql`select pg_notify(${LIVE_CHANNEL}, ${p})`
          .execute(deps.db)
          .catch((err: unknown) => deps.log?.error({ err: (err as Error).name }, 'live_bridge_notify_failed'));
      }
    },
    start() {
      if (!stopped) return;
      stopped = false;
      void connect();
    },
    async stop() {
      stopped = true;
      clearTimeout(retry);
      const c = client;
      client = null;
      await c?.end().catch(() => undefined);
    },
  };
}
