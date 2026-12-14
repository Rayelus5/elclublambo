import { DESKTOP_APP_ORIGIN } from '@galaxy/shared';
import Fastify from 'fastify';
import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler } from 'kysely';
import { describe, expect, test } from 'vitest';
import type { DB } from '../../src/db/schema';
import { registerHealth } from '../../src/health';

// The Windows app's loading screen (plan «Pantalla de carga de la app de Windows», 2026-12-13) asks the server's health
// from its own local page, http://tauri.localhost: with our origin allowed it can tell «the station does not answer» (a
// 503, or Cloudflare's own error page) from «no connection» (nothing at all).

/** A database that answers every query with no rows, as Postgres would to `select 1`. */
const up = new Kysely<DB>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (d) => new PostgresIntrospector(d),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});

/** A database that fails every query. */
const down = {
  getExecutor() {
    throw new Error('down');
  },
} as unknown as Kysely<DB>;

async function ask(db: Kysely<DB>, color: 'blue' | 'green' | null = null) {
  const app = Fastify();
  registerHealth(app, db, color);
  const res = await app.inject({ method: 'GET', url: '/galaxy/api/health', headers: { origin: DESKTOP_APP_ORIGIN } });
  await app.close();
  return res;
}

describe('la salud del servidor para la app de Windows', () => {
  test('el origen es exactamente el de la app', () => {
    expect(DESKTOP_APP_ORIGIN).toBe('http://tauri.localhost');
  });

  test('responde a la app con su origen y sin caché', async () => {
    const res = await ask(up);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, db: 'up' });
    expect(res.headers['access-control-allow-origin']).toBe('http://tauri.localhost');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  test('también cuando la base de datos no responde', async () => {
    const res = await ask(down);
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ ok: false, db: 'down' });
    expect(res.headers['access-control-allow-origin']).toBe('http://tauri.localhost');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  // Blue/green deploys (scaling step 4b): the deploy checks the new process answers as the color it started.
  test('la salud dice el color del proceso cuando lo tiene', async () => {
    expect((await ask(up, 'green')).json()).toEqual({ ok: true, db: 'up', color: 'green' });
    const res = await ask(down, 'blue');
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ ok: false, db: 'down', color: 'blue' });
  });
});
