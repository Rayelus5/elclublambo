// Blue/green deploys' minors (M10, 2026-12-15; spec «PRE en la SSD y detalles»): each game server beats in
// galaxy.servers every 15 s, and each group run names the server that plays it (coop_runs.server_id). recover() pays a
// stale run only once its server stopped beating for 60 s, so a color stuck for a moment (a long GC, a slow disk) no
// longer has its live runs paid as interrupted by the other color.
import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { DB } from './db/schema';

/** How often a server beats. */
export const BEAT_MS = 15_000;
/** A server that has not beaten for this long is gone: its runs may be paid. */
export const SERVER_GONE_MS = 60_000;
/** Rows of servers gone this long are deleted by any server's beat. */
const FORGET_MS = 24 * 60 * 60_000;

export interface ServerBeat {
  readonly id: string;
  /** Beats once now (and deletes servers gone for a day). */
  beat(): Promise<void>;
  start(): void;
  /** Stops beating and deletes this server's row: its runs can be paid at once. */
  stop(): Promise<void>;
}

export interface ServerBeatDeps {
  db: Kysely<DB>;
  color: 'blue' | 'green' | null;
  now: () => Date;
  id?: string;
  log?: { error: (o: object, msg: string) => void };
}

export function createServerBeat(deps: ServerBeatDeps): ServerBeat {
  const id = deps.id ?? randomUUID();
  let timer: NodeJS.Timeout | null = null;
  const beat = async (): Promise<void> => {
    const now = deps.now();
    await deps.db
      .insertInto('galaxy.servers')
      .values({ id, color: deps.color, started_at: now, beat_at: now })
      .onConflict((oc) => oc.column('id').doUpdateSet({ beat_at: now }))
      .execute();
    await deps.db.deleteFrom('galaxy.servers').where('beat_at', '<', new Date(now.getTime() - FORGET_MS)).execute();
  };
  return {
    id,
    beat,
    start() {
      if (timer) return;
      const tick = () => void beat().catch((err: unknown) => deps.log?.error({ err: (err as Error)?.name ?? 'Error' }, 'server_beat_failed'));
      tick();
      timer = setInterval(tick, BEAT_MS);
      timer.unref();
    },
    async stop() {
      if (timer) clearInterval(timer);
      timer = null;
      await deps.db
        .deleteFrom('galaxy.servers')
        .where('id', '=', id)
        .execute()
        .catch((err: unknown) => deps.log?.error({ err: (err as Error)?.name ?? 'Error' }, 'server_beat_failed'));
    },
  };
}
