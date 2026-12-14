import { describe, expect, test } from 'vitest';
import { createMetrics, type MetricsSources } from '../../src/metrics';

// Scaling step 2 (2026-12-14): the game publishes its numbers for Prometheus, from the same sources as the admin's load
// panel. A source that fails leaves its gauge empty; the page always answers.

const sources = (over: Partial<MetricsSources> = {}): MetricsSources => ({
  live: () => ({ sockets: 5, online: 3 }),
  rooms: () => ({ lobby: 1, starting: 0, running: 2, max: 10, players: 7 }),
  coop: () => ({ runs: 2, connected: 6, coreShare: 0.14, p99: 1.4, workers: 2 }),
  solo: () => 4,
  pool: () => ({ total: 3, idle: 2, waiting: 1 }),
  admission: () => ({ inside: 420, cap: 500, queued: { vip: 2, normal: 30 } }),
  ...over,
});

describe('las métricas del juego', () => {
  test('cuentan jugadores, salas y conexiones', async () => {
    const m = createMetrics();
    m.setSources(sources());
    const text = await m.render();
    expect(text).toContain('galaxy_online_players 3');
    expect(text).toContain('galaxy_live_sockets 5');
    expect(text).toContain('galaxy_coop_rooms{state="running"} 2');
    expect(text).toContain('galaxy_coop_rooms{state="lobby"} 1');
    expect(text).toContain('galaxy_coop_rooms_max 10');
    expect(text).toContain('galaxy_coop_players 7');
    expect(text).toContain('galaxy_coop_runs 2');
    expect(text).toContain('galaxy_referee_core_share 0.14');
    expect(text).toContain('galaxy_referee_step_p99_ms 1.4');
    // Scaling step 4a: the referee threads (0: on the main thread).
    expect(text).toContain('galaxy_referee_workers 2');
    expect(text).toContain('galaxy_solo_feeds 4');
    expect(text).toContain('galaxy_db_pool_connections{state="waiting"} 1');
    expect(text).toContain('galaxy_db_pool_connections{state="total"} 3');
  });

  test('las cifras de la sala de espera', async () => {
    const m = createMetrics();
    m.setSources(sources());
    let text = await m.render();
    expect(text).toContain('galaxy_admission_inside 420');
    expect(text).toContain('galaxy_admission_cap 500');
    expect(text).toContain('galaxy_admission_queued{lane="vip"} 2');
    expect(text).toContain('galaxy_admission_queued{lane="normal"} 30');
    expect(text).toContain('galaxy_admission_admitted_total{lane="vip"} 0');
    m.countAdmitted('vip');
    m.countAdmitted('normal');
    m.countAdmitted('normal');
    text = await m.render();
    expect(text).toContain('galaxy_admission_admitted_total{lane="vip"} 1');
    expect(text).toContain('galaxy_admission_admitted_total{lane="normal"} 2');
  });

  test('una petición cuenta con su patrón y su clase', async () => {
    const m = createMetrics();
    m.observeRequest('/galaxy/api/rooms/:id', 'GET', 204, 0.02);
    const text = await m.render();
    expect(text).toContain('galaxy_http_requests_total{route="/galaxy/api/rooms/:id",method="GET",status="2xx"} 1');
    expect(text).toContain('galaxy_http_request_duration_seconds_count{route="/galaxy/api/rooms/:id",method="GET"} 1');
  });

  test('una ruta desconocida cuenta como other, nunca con su texto', async () => {
    const m = createMetrics();
    m.observeRequest(undefined, 'GET', 404, 0.001);
    const text = await m.render();
    expect(text).toContain('galaxy_http_requests_total{route="other",method="GET",status="4xx"} 1');
  });

  test('una fuente que falla no rompe las métricas', async () => {
    const m = createMetrics();
    m.setSources(
      sources({
        rooms: () => {
          throw new Error('half-built room');
        },
      }),
    );
    const text = await m.render();
    expect(text).toContain('galaxy_online_players 3');
    expect(text).not.toContain('galaxy_coop_rooms_max 10');
    expect(text).toMatch(/galaxy_metrics_source_errors_total\{source="rooms"\} [1-9]/);
  });

  test('una fuente que devuelve algo que no es un número tampoco rompe las métricas', async () => {
    const m = createMetrics();
    m.setSources(sources({ live: () => ({ sockets: undefined as unknown as number, online: 3 }) }));
    const text = await m.render();
    expect(text).toContain('galaxy_online_players 3');
    expect(text).toMatch(/galaxy_metrics_source_errors_total\{source="live"\} [1-9]/);
  });

  test('sin fuentes también se pueden pedir', async () => {
    await expect(createMetrics().render()).resolves.toContain('galaxy_http_requests_total');
  });

  test('cada app tiene su propio registro', async () => {
    const a = createMetrics();
    const b = createMetrics();
    a.observeRequest('/galaxy/api/x', 'GET', 200, 0.01);
    expect(await b.render()).not.toContain('route="/galaxy/api/x"');
  });
});
