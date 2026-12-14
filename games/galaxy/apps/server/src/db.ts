import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './db/schema';

// Each database's pool, so the metrics can read how busy it is without changing createDb's shape.
const pools = new WeakMap<Kysely<DB>, pg.Pool>();

/** Pool against Postgres as galaxy_api. Errors surface to callers; health turns them into 503. */
export function createDb(url: string, opts: { max?: number; connectionTimeoutMillis?: number } = {}): Kysely<DB> {
  const pool = new pg.Pool({ connectionString: url, max: opts.max ?? 10, connectionTimeoutMillis: opts.connectionTimeoutMillis ?? 5_000 });
  // An idle client that dies (DB restart) must not crash the process.
  pool.on('error', () => {});
  const db = new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
  pools.set(db, pool);
  return db;
}

/** The pool's connections: open, idle, and queries waiting for one (scaling step 2). Null for a database not from createDb. */
export function dbPoolStats(db: Kysely<DB>): { total: number; idle: number; waiting: number } | null {
  const pool = pools.get(db);
  return pool ? { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount } : null;
}
