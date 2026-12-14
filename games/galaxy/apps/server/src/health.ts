import { DESKTOP_APP_ORIGIN } from '@galaxy/shared';
import type { FastifyInstance } from 'fastify';
import { type Kysely, sql } from 'kysely';
import type { DB } from './db/schema';
import type { ServerColor } from './env';

/**
 * GET /galaxy/api/ping (2026-11-17): 204 and nothing else, for the lobby to show the game server's ping («España 28
 * ms»). Registered on the root app, outside the API plugin, so no session, maintenance or database hook runs before it:
 * it measures the network path the game's sockets take, not Postgres.
 */
export function registerPing(app: FastifyInstance): void {
  app.get('/galaxy/api/ping', { logLevel: 'silent' }, async (_req, reply) => reply.header('cache-control', 'no-store').code(204).send());
}

/**
 * GET /galaxy/api/health: 200 { ok, db: 'up' } when Postgres answers, 503 { ok: false, db: 'down' } otherwise. The
 * Windows app's loading screen reads it from its local page (plan «Pantalla de carga de la app de Windows»,
 * 2026-12-13), so both answers allow that one origin, never `*`, and are never cached. With a color (blue/green deploys,
 * scaling step 4b) both answers say it: the deploy checks the new process before the porter sends it anyone.
 */
export function registerHealth(app: FastifyInstance, db: Kysely<DB>, color: ServerColor | null = null): void {
  const tag = color ? { color } : {};
  app.get('/galaxy/api/health', async (_req, reply) => {
    reply.header('access-control-allow-origin', DESKTOP_APP_ORIGIN).header('cache-control', 'no-store');
    try {
      await sql`select 1`.execute(db);
      return { ok: true, db: 'up', ...tag };
    } catch {
      return reply.code(503).send({ ok: false, db: 'down', ...tag });
    }
  });
}
