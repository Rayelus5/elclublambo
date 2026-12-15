// Blue/green minors (M11, 2026-12-15; spec «PRE en la SSD y detalles»): during a handover the old color keeps playing
// its group runs, but the panel's live rooms only listed this process's. Now it adds the database's running runs that
// are not here, with their server's color while it beats, so a moderator can still watch them (?color= at the porter).
import type { AdminRunElsewhere } from '@galaxy/shared';
import type { Kysely } from 'kysely';
import type { DB } from '../db/schema';
import { SERVER_GONE_MS } from '../servers';

/** At most this many: a panel list, not a report. */
const MAX_ELSEWHERE = 100;

/** The running group runs not played here: `here` says which are, `me` is this server's id. */
export async function runsElsewhere(db: Kysely<DB>, here: (runId: string) => boolean, me: string | null, now: Date): Promise<AdminRunElsewhere[]> {
  const rows = await db
    .selectFrom('galaxy.coop_runs as c')
    .leftJoin('galaxy.servers as s', 's.id', 'c.server_id')
    .select(['c.id', 'c.room_code', 'c.sector', 'c.players', 'c.started_at', 'c.server_id', 's.color', 's.beat_at'])
    .where('c.state', '=', 'running')
    .orderBy('c.started_at')
    .limit(MAX_ELSEWHERE + 50)
    .execute();
  const alive = now.getTime() - SERVER_GONE_MS;
  return rows
    .filter((r) => !here(r.id))
    .slice(0, MAX_ELSEWHERE)
    .map((r) => ({
      runId: r.id,
      code: r.room_code,
      sector: r.sector,
      players: Array.isArray(r.players) ? r.players.map((p) => String((p as { username?: unknown }).username ?? '')).filter(Boolean) : [],
      startedAt: r.started_at.toISOString(),
      // A run of this server that is not here was lost: it waits to be paid, like one whose server is gone.
      color: r.server_id && r.server_id !== me && r.color && r.beat_at && r.beat_at.getTime() > alive ? r.color : null,
    }));
}
