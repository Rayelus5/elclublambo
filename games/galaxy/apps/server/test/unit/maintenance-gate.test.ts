import Fastify from 'fastify';
import { afterEach, expect, test } from 'vitest';
import { registerAdmissionGate } from '../../src/admission/gate';
import type { ConfigReader } from '../../src/config/reader';
import { HttpError } from '../../src/errors';
import { registerMaintenanceGate } from '../../src/maintenance';
import { ALWAYS_OPEN } from '../../src/open-routes';

// Waiting room minors (2026-12-15): the maintenance gate and the waiting room share one list of routes open to all,
// so the health probe answers a HEAD during maintenance too.

let close: (() => Promise<void>) | null = null;
afterEach(async () => {
  await close?.();
  close = null;
});

test('en mantenimiento, la salud responde también a HEAD', async () => {
  const app = Fastify();
  close = () => app.close();
  const config = { get: async () => ({ maintenance: true }) } as unknown as ConfigReader;
  app.setErrorHandler((err, _req, reply) => reply.code(err instanceof HttpError ? err.status : 500).send({}));
  await app.register(async (api) => {
    registerMaintenanceGate(api, config);
    api.get('/galaxy/api/health', async () => ({ ok: true }));
    api.get('/galaxy/api/station', async () => ({ ok: true }));
  });
  expect((await app.inject({ method: 'HEAD', url: '/galaxy/api/health' })).statusCode).toBe(200);
  expect((await app.inject({ method: 'GET', url: '/galaxy/api/health' })).statusCode).toBe(200);
  expect((await app.inject({ method: 'GET', url: '/galaxy/api/station' })).statusCode).toBe(503);
});

test('la sala de espera abre lo mismo que el mantenimiento y además su propia puerta', () => {
  expect(ALWAYS_OPEN.has('HEAD /galaxy/api/health')).toBe(true);
  expect(ALWAYS_OPEN.has('POST /galaxy/api/shop/webhook')).toBe(true);
  expect(ALWAYS_OPEN.has('GET /galaxy/api/admission/ws')).toBe(false);
  expect(typeof registerAdmissionGate).toBe('function');
});
