import {
  type AdminBalance,
  type AdminBalanceQuery,
  BALANCE_BUCKETS,
  BALANCE_LEVEL_TOPS,
  type BalanceBucket,
  type BalanceGroup,
  type BalanceMode,
  type BalanceSector,
  balanceRange,
  TEST_FLAG,
} from '@galaxy/shared';
import { type Kysely, type RawBuilder, sql } from 'kysely';
import type { ConfigReader } from '../config/reader';
import type { DB } from '../db/schema';
import { HttpError } from '../errors';
import { csvFile } from './csv';

// «Equilibrio» for admins (beta 1.2, E1): finished runs started in a range of UTC days, by sector and by the account
// level the player started with (runs.account_level, in buckets), so the owner can check a difficulty change with real
// play. The database groups and takes the medians (`percentile_cont`), each sector's total in the same pass (grouping
// sets); a group run counts once per player. Admins' test runs (debug mode) never count. Read-only, so not audited.

export type BalanceDeps = { db: Kysely<DB>; config: ConfigReader; now: () => Date };

const DAY_MS = 86_400_000;

/** `runs.account_level` as its bucket, from the same tops as `balanceBucketOf` (null is «none», the last is open). */
export const bucketSql: RawBuilder<string> = (() => {
  const open = BALANCE_LEVEL_TOPS.find((b) => b.max === null)!;
  const steps = BALANCE_LEVEL_TOPS.filter((b) => b.max !== null).map((b) => sql`when account_level <= ${sql.lit(b.max)} then ${sql.lit(b.bucket)}`);
  return sql<string>`case when account_level is null then ${sql.lit('none')} ${sql.join(steps, sql` `)} else ${sql.lit(open.bucket)} end`;
})();

/** The mode's condition on a run (one of a group run's rows is a player's run in it). */
export function modeSql(mode: BalanceMode): RawBuilder<unknown> {
  if (mode === 'solo') return sql`and coop_run_id is null`;
  if (mode === 'coop') return sql`and coop_run_id is not null`;
  return sql``;
}

/** A group as the database sends it; `bucket` null is the sector's total. Medians may come as text or be null. */
export interface BalanceRow {
  sector: string;
  bucket: string | null;
  runs: number;
  players: number;
  seconds: number | string | null;
  depth: number | string | null;
  extracted: number;
  cores: number;
  with_core: number;
}

/** How many runs of a group ended by one cause and source. */
export interface BalanceCauseRow {
  sector: string;
  bucket: string | null;
  cause: string;
  source: string | null;
  runs: number;
}

const num = (v: number | string | null) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const ratio = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 10_000) / 10_000 : 0);
const order = (b: string) => BALANCE_BUCKETS.indexOf(b as BalanceBucket);

/** The 3 commonest causes, most runs first (ties by cause, then source, so the page never shuffles). */
function topCauses(rows: BalanceCauseRow[]): BalanceGroup['causes'] {
  return [...rows]
    .sort((a, b) => b.runs - a.runs || a.cause.localeCompare(b.cause) || (a.source ?? '').localeCompare(b.source ?? ''))
    .slice(0, 3)
    .map((r) => ({ cause: r.cause, source: r.source, runs: r.runs }));
}

function groupOf(r: BalanceRow, causes: BalanceCauseRow[]): BalanceGroup {
  return {
    runs: r.runs,
    players: r.players,
    seconds: num(r.seconds),
    depth: num(r.depth),
    extracted: ratio(r.extracted, r.runs),
    cores: ratio(r.cores, r.runs),
    withCore: ratio(r.with_core, r.runs),
    causes: topCauses(causes.filter((c) => c.sector === r.sector && c.bucket === r.bucket)),
  };
}

/**
 * The page's figures from the database's rows: the live content's sectors in their order (each with its live name),
 * then any other sector with runs (by id, its id as its name); each with its total (null without runs) and the buckets
 * with runs, in bucket order.
 */
export function shapeBalance(input: { from: string; to: string; mode: BalanceMode; sectors: { id: string; name: string }[]; rows: BalanceRow[]; causes: BalanceCauseRow[] }): AdminBalance {
  const live = new Set(input.sectors.map((s) => s.id));
  const others = [...new Set(input.rows.map((r) => r.sector))].filter((id) => !live.has(id)).sort();
  const sectors: BalanceSector[] = [...input.sectors, ...others.map((id) => ({ id, name: id }))].map(({ id, name }) => {
    const mine = input.rows.filter((r) => r.sector === id);
    const total = mine.find((r) => r.bucket === null);
    return {
      id,
      name,
      total: total ? groupOf(total, input.causes) : null,
      buckets: mine
        .filter((r) => r.bucket !== null && order(r.bucket) >= 0)
        .sort((a, b) => order(a.bucket!) - order(b.bucket!))
        .map((r) => ({ bucket: r.bucket as BalanceBucket, ...groupOf(r, input.causes) })),
    };
  });
  return { from: input.from, to: input.to, mode: input.mode, sectors };
}

/** The finished, non-test runs started in [from, until) of the mode, each with its bucket. */
function runsSql(from: Date, until: Date, mode: BalanceMode): RawBuilder<unknown> {
  return sql`
    select sector, ${bucketSql} as bucket, account_id, seconds, depth, outcome, boss_kills, death_cause, death_source
    from galaxy.runs
    where started_at >= ${from} and started_at < ${until}
      and outcome is not null
      and not (${TEST_FLAG} = any(flags))
      ${modeSql(mode)}`;
}

/** «Equilibrio»'s figures for a query (400 invalid_input for a range backwards or longer than a year). */
export async function adminBalance(deps: BalanceDeps, q: AdminBalanceQuery): Promise<AdminBalance> {
  const range = balanceRange(q, deps.now());
  if (!range) throw new HttpError(400, 'invalid_input');
  const from = new Date(`${range.from}T00:00:00.000Z`);
  const until = new Date(new Date(`${range.to}T00:00:00.000Z`).getTime() + DAY_MS);
  const runs = runsSql(from, until, q.mode);
  const [groups, causes, content] = await Promise.all([
    sql<BalanceRow>`
      with r as (${runs})
      select sector, bucket,
        count(*)::int as runs,
        count(distinct account_id)::int as players,
        percentile_cont(0.5) within group (order by seconds) as seconds,
        percentile_cont(0.5) within group (order by depth) as depth,
        (count(*) filter (where outcome = 'extracted'))::int as extracted,
        coalesce(sum(boss_kills), 0)::int as cores,
        (count(*) filter (where boss_kills > 0))::int as with_core
      from r
      group by grouping sets ((sector, bucket), (sector))`.execute(deps.db),
    sql<BalanceCauseRow>`
      with r as (${runs})
      select sector, bucket, death_cause as cause, death_source as source, count(*)::int as runs
      from r
      where death_cause is not null
      group by grouping sets ((sector, bucket, death_cause, death_source), (sector, death_cause, death_source))`.execute(deps.db),
    deps.config.get('content'),
  ]);
  return shapeBalance({ ...range, mode: q.mode, sectors: content.sectors.map((s) => ({ id: s.id, name: s.name })), rows: groups.rows, causes: causes.rows });
}

const BUCKET_CSV: Record<BalanceBucket, string> = { '1-4': '1 a 4', '5-9': '5 a 9', '10-14': '10 a 14', '15-19': '15 a 19', '20-29': '20 a 29', '30': '30', none: 'sin dato' };

/**
 * The figures as CSV: one row per sector and bucket, each sector's total first («todos»). Buckets are written in words
 * («1 a 4»), so a spreadsheet never reads them as dates; shares go from 0 to 1.
 */
export function balanceCsv(b: AdminBalance): string {
  const line = (s: BalanceSector, level: string, g: BalanceGroup) => [
    s.id,
    s.name,
    level,
    g.runs,
    g.players,
    g.seconds,
    g.depth,
    g.extracted,
    g.cores,
    g.withCore,
    ...[0, 1, 2].flatMap((i) => {
      const c = g.causes[i];
      return c ? [c.source ? `${c.cause}:${c.source}` : c.cause, c.runs] : ['', ''];
    }),
  ];
  return csvFile([
    ['sector', 'nombre', 'nivel', 'partidas', 'jugadores', 'mediana_segundos', 'mediana_capa', 'extraccion', 'nucleos_por_partida', 'con_nucleo', 'causa_1', 'partidas_causa_1', 'causa_2', 'partidas_causa_2', 'causa_3', 'partidas_causa_3'],
    ...b.sectors.flatMap((s) => [...(s.total ? [line(s, 'todos', s.total)] : []), ...s.buckets.map((g) => line(s, BUCKET_CSV[g.bucket], g))]),
  ]);
}
