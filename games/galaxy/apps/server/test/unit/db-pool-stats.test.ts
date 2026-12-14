import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler } from 'kysely';
import { expect, test } from 'vitest';
import { createDb, dbPoolStats } from '../../src/db';
import type { DB } from '../../src/db/schema';

// Scaling step 2 (2026-12-14): Prometheus asks how many of the pool's connections are busy or waiting, so the owner
// sees when the database stops keeping up.

test('un pool recién creado no tiene conexiones ni esperas, y no conecta', async () => {
  const db = createDb('postgres://x@127.0.0.1:1/none');
  expect(dbPoolStats(db)).toEqual({ total: 0, idle: 0, waiting: 0 });
  await db.destroy();
});

test('una base de datos que no salió de createDb no tiene estadísticas', () => {
  const db = new Kysely<DB>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (d) => new PostgresIntrospector(d),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
  expect(dbPoolStats(db)).toBeNull();
});
