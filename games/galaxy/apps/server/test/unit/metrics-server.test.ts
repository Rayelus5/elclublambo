import { afterEach, expect, test } from 'vitest';
import { createMetrics } from '../../src/metrics';
import { startMetricsServer, tryStartMetricsServer } from '../../src/metrics-server';

// Scaling step 2 (2026-12-14): Prometheus reads the numbers on their own port, inside Docker's network only.

let server: { port: number; close(): Promise<void> } | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

test('el puerto de métricas da las métricas en /metrics y nada más', async () => {
  const metrics = createMetrics();
  metrics.setSources({
    live: () => ({ sockets: 2, online: 1 }),
    rooms: () => ({ lobby: 0, starting: 0, running: 0, max: 10, players: 0 }),
    coop: () => ({ runs: 0, connected: 0, coreShare: 0, p99: 0, workers: 0 }),
    solo: () => 0,
    pool: () => null,
    admission: () => ({ inside: 1, cap: 500, queued: { vip: 0, normal: 0 } }),
  });
  server = await startMetricsServer(metrics, 0, '127.0.0.1');
  const ok = await fetch(`http://127.0.0.1:${server.port}/metrics`);
  expect(ok.status).toBe(200);
  expect(ok.headers.get('content-type')).toContain('text/plain');
  expect(await ok.text()).toContain('galaxy_online_players 1');
  const other = await fetch(`http://127.0.0.1:${server.port}/`);
  expect(other.status).toBe(404);
  const post = await fetch(`http://127.0.0.1:${server.port}/metrics`, { method: 'POST' });
  expect(post.status).toBe(404);
});

test('si el puerto de métricas está ocupado, el juego arranca igual y lo avisa', async () => {
  const metrics = createMetrics();
  server = await startMetricsServer(metrics, 0, '127.0.0.1');
  const warnings: string[] = [];
  const log = { info: () => {}, warn: (_obj: unknown, msg: string) => warnings.push(msg) };
  await expect(tryStartMetricsServer(metrics, server.port, log, '127.0.0.1')).resolves.toBeNull();
  expect(warnings).toEqual(['metrics_unavailable']);
});
