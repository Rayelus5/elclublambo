import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, test } from 'vitest';
import { createMetrics, registerRequestMetrics } from '../../src/metrics';

// Scaling step 2 (2026-12-14): every API request counts its time by route pattern; an open socket lives for minutes,
// so it never enters the times (it would set off «Las respuestas van lentas»).

let app: FastifyInstance | null = null;
afterEach(async () => {
  await app?.close();
  app = null;
});

async function build() {
  const metrics = createMetrics();
  const a = Fastify();
  await a.register(websocket);
  await a.register(async (api) => {
    registerRequestMetrics(api, metrics);
    api.get('/galaxy/api/eco/:id', async () => ({ ok: true }));
    api.get('/galaxy/api/eco/ws', { websocket: true }, () => {});
  });
  app = a;
  return { app: a, metrics };
}

describe('las peticiones de la API en las métricas', () => {
  test('una petición normal se mide con su patrón', async () => {
    const { app, metrics } = await build();
    await app.inject({ method: 'GET', url: '/galaxy/api/eco/7' });
    const text = await metrics.render();
    expect(text).toContain('galaxy_http_requests_total{route="/galaxy/api/eco/:id",method="GET",status="2xx"} 1');
    expect(text).not.toContain('/galaxy/api/eco/7');
  });

  test('un WebSocket no entra en las peticiones ni en los tiempos', async () => {
    // Fastify 5 never runs onResponse for a hijacked (upgraded) reply; this pins it with a real socket.
    const { app, metrics } = await build();
    await app.listen({ host: '127.0.0.1', port: 0 });
    const { port } = app.server.address() as { port: number };
    const ws = new WebSocket(`ws://127.0.0.1:${port}/galaxy/api/eco/ws`);
    await new Promise<void>((resolve) => ws.addEventListener('open', () => resolve()));
    const closed = new Promise<void>((resolve) => ws.addEventListener('close', () => resolve()));
    ws.close();
    await closed;
    // Let the server finish the socket's request on its side.
    await new Promise((r) => setTimeout(r, 100));
    expect(await metrics.render()).not.toContain('route="/galaxy/api/eco/ws"');
  });
});
