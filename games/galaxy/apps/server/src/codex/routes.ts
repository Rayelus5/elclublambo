import { type CodexProgress, levelOf } from '@galaxy/shared';
import type { FastifyInstance } from 'fastify';
import { type Kysely, sql } from 'kysely';
import { requireSession } from '../auth/guards';
import type { ConfigReader } from '../config/reader';
import type { DB } from '../db/schema';
import { accountXp } from '../social/progress';

// The Códice (GDD §15; M7b-2): what the account has done that opens its entries — per sector, the longest run, the
// Cores purged and the most purged in one run (Nov plan B4: the forms of its Core); the deepest layer; the account
// level. The wiki (1.1, C1) adds the runs that count and their extractions (the probes and the run events of C2 and C3
// open by them) and the seasons that have started, with whether the account played each one (their chapters open by
// them). Suspicious runs count for nothing. The web holds the texts and the rules (codex/sections/*.ts).

/** The first SIM with the Cores' forms (Nov plan B4), as a Postgres int array to compare versions by their parts. */
const FORMS_SINCE = 'array[1, 9, 0]';

export function registerCodexRoutes(api: FastifyInstance, deps: { db: Kysely<DB>; config: ConfigReader }): void {
  api.get('/galaxy/api/codex', async (req): Promise<CodexProgress> => {
    const session = requireSession(req);
    const [rows, xp, account, seasons] = await Promise.all([
      deps.db
        .selectFrom('galaxy.runs')
        .select([
          'sector',
          sql<number>`coalesce(max(seconds), 0)::int`.as('maxSeconds'),
          sql<number>`coalesce(sum(boss_kills), 0)::int`.as('bossKills'),
          // Review B, M6: only runs of SIM 1.9.0 on met the later forms (`FORMS_SINCE`); an odd version counts for none.
          sql<number>`coalesce(max(boss_kills) filter (where case when sim_version ~ '^[0-9]+[.][0-9]+[.][0-9]+$' then string_to_array(sim_version, '.')::int[] end >= ${sql.raw(FORMS_SINCE)}), 0)::int`.as('maxBossKills'),
          sql<number>`coalesce(max(depth), 0)::int`.as('maxDepth'),
          sql<number>`count(*)::int`.as('runs'),
          sql<number>`(count(*) filter (where outcome = 'extracted'))::int`.as('extractions'),
        ])
        .where('account_id', '=', session.accountId)
        .where('finished_at', 'is not', null)
        .where('suspicious', '=', false)
        .groupBy('sector')
        .execute(),
      accountXp(deps.db, session.accountId),
      deps.config.get('account'),
      // Every season that has started (a draft never), and whether a run that counts finished while it was open.
      deps.db
        .selectFrom('galaxy.seasons as s')
        .select([
          's.id',
          's.name',
          's.starts_at',
          sql<boolean>`(s.starts_at <= now() and now() < s.ends_at)`.as('current'),
          sql<boolean>`exists (select 1 from galaxy.runs r where r.account_id = ${session.accountId} and r.suspicious = false and r.finished_at >= s.starts_at and r.finished_at < s.ends_at)`.as('played'),
        ])
        .where('s.state', '<>', 'draft')
        .where('s.starts_at', '<=', sql<Date>`now()`)
        .orderBy('s.starts_at')
        .execute(),
    ]);
    return {
      sectors: Object.fromEntries(rows.map((r) => [r.sector, { maxSeconds: r.maxSeconds, bossKills: r.bossKills, maxBossKills: r.maxBossKills }])),
      bossKills: rows.reduce((n, r) => n + r.bossKills, 0),
      maxDepth: rows.reduce((n, r) => Math.max(n, r.maxDepth), 0),
      level: levelOf(xp, account).level,
      runs: rows.reduce((n, r) => n + r.runs, 0),
      extractions: rows.reduce((n, r) => n + r.extractions, 0),
      seasons: seasons.map((s) => ({ id: s.id, name: s.name, startsAt: new Date(s.starts_at).toISOString(), current: s.current, played: s.played })),
    };
  });
}
