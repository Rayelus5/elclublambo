import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { GalaxyMetrics } from './metrics';

// The metrics' own port (scaling step 2, 2026-12-14): a bare HTTP server, outside Fastify, so its reads never touch the
// API's hooks (session, maintenance) or its numbers. Docker publishes nothing for it and the tunnel never routes to
// it: only Prometheus, on the same Docker network, reads it.

/** Serves GET /metrics on `port` (0: any free one); anything else is a 404. */
export async function startMetricsServer(metrics: GalaxyMetrics, port: number, host = '0.0.0.0'): Promise<{ port: number; close(): Promise<void> }> {
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== '/metrics') {
      res.writeHead(404).end();
      return;
    }
    metrics.render().then(
      (text) => res.writeHead(200, { 'content-type': metrics.registry.contentType }).end(text),
      () => res.writeHead(500).end(),
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });
  return {
    port: (server.address() as AddressInfo).port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
