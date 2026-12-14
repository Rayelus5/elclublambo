import { afterAll, beforeAll, expect, test } from 'vitest';
import { buildApp } from '../../src/app';
import { createDb } from '../../src/db';
import { testEnv } from '../helpers';

// Scaling step 2 (2026-12-14): the whole app publishes its numbers. A database that does not answer is enough here:
// the app builds without one (health turns it into a 503), and nothing is written anywhere.

const env = testEnv({ DATABASE_URL: 'postgresql://galaxy_api:x@127.0.0.1:1/postgres' });
const db = createDb(env.DATABASE_URL, { connectionTimeoutMillis: 500 });
let app: Awaited<ReturnType<typeof buildApp>>;

beforeAll(async () => {
  app = await buildApp({ env, db });
});
afterAll(async () => {
  await app.close();
  await db.destroy();
});

test('la app mide sus peticiones y publica jugadores, salas y conexiones', async () => {
  const res = await app.inject({ method: 'GET', url: '/galaxy/api/health' });
  expect(res.statusCode).toBe(503);
  const text = await app.galaxyMetrics.render();
  expect(text).toContain('galaxy_http_requests_total{route="/galaxy/api/health",method="GET",status="5xx"} 1');
  expect(text).toContain('galaxy_online_players 0');
  expect(text).toContain('galaxy_live_sockets 0');
  expect(text).toMatch(/galaxy_coop_rooms_max \d+/);
  expect(text).toContain('galaxy_coop_rooms{state="lobby"} 0');
  expect(text).toContain('galaxy_coop_runs 0');
  expect(text).toContain('galaxy_solo_feeds 0');
  expect(text).toMatch(/galaxy_db_pool_connections\{state="total"\} \d+/);
});

test('lo que no es la API no entra en las peticiones', async () => {
  await app.inject({ method: 'GET', url: '/galaxy/' });
  expect(await app.galaxyMetrics.render()).not.toMatch(/galaxy_http_requests_total\{route="\/galaxy\/"/);
});
