import type { FastifyInstance, FastifyRequest } from 'fastify';
import { Counter, Gauge, Histogram, Registry } from '@prometheus-io/client';
import type { LoadSources } from './admin/load';

// The game's numbers for Prometheus (scaling step 2, 2026-12-14). They come from the same places as the admin's load
// panel; each app has its own registry (the tests build many apps). Prometheus reads them on an internal port only
// (metrics-server.ts), never through Fastify or the tunnel.

declare module 'fastify' {
  interface FastifyInstance {
    /** The game's metrics registry (scaling step 2). */
    galaxyMetrics: GalaxyMetrics;
  }
}

export interface MetricsSources {
  live: () => { sockets: number; online: number };
  rooms: LoadSources['rooms'];
  coop: LoadSources['coop'];
  solo: () => number;
  pool: () => { total: number; idle: number; waiting: number } | null;
  /** The waiting room (scaling step 3): accounts inside, the cap, and who waits in each lane. */
  admission: () => { inside: number; cap: number; queued: { vip: number; normal: number } };
}

export interface GalaxyMetrics {
  readonly registry: Registry;
  setSources(s: MetricsSources): void;
  /** One API request: its route pattern (undefined when none matched), method, status and time in seconds. */
  /** `status` 'queue': a 503 of the waiting room, counted apart from the server's errors. */
  observeRequest(route: string | undefined, method: string, status: number | 'queue', seconds: number): void;
  /** A turn of the waiting room was claimed, from this lane. */
  countAdmitted(lane: 'vip' | 'normal'): void;
  render(): Promise<string>;
}

const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const ROOM_STATES = ['lobby', 'starting', 'running'] as const;
const POOL_STATES = ['total', 'idle', 'waiting'] as const;
const LANES = ['vip', 'normal'] as const;

export function createMetrics(): GalaxyMetrics {
  const registry = new Registry();
  let sources: MetricsSources | null = null;
  const registers = [registry];

  const sourceErrors = new Counter({
    name: 'galaxy_metrics_source_errors_total',
    help: 'Reads of a metrics source that threw; its gauges keep their last value',
    labelNames: ['source'],
    // Registered last (below): the registry renders in order, so the errors of this read show in this same read.
    registers: [],
  });
  // A source that throws keeps its gauges at their last value and counts the error: the page always answers.
  function read<K extends keyof MetricsSources>(key: K): ReturnType<MetricsSources[K]> | undefined {
    if (!sources) return undefined;
    try {
      return sources[key]() as ReturnType<MetricsSources[K]>;
    } catch {
      sourceErrors.inc({ source: key });
      return undefined;
    }
  }
  // A value that is not a number makes the Prometheus client throw in set(): counted like a source that threw, never a 500
  // (Prometheus would read the game as down and «El juego no responde» would ring for nothing).
  function gauge(name: string, help: string, source: keyof MetricsSources, collect: (g: Gauge<string>) => void, labelNames: readonly string[] = []) {
    return new Gauge<string>({
      name,
      help,
      labelNames,
      registers,
      collect() {
        try {
          collect(this);
        } catch {
          sourceErrors.inc({ source });
        }
      },
    });
  }

  const requests = new Counter({ name: 'galaxy_http_requests_total', help: 'API requests by route pattern, method and status class', labelNames: ['route', 'method', 'status'], registers });
  const durations = new Histogram({ name: 'galaxy_http_request_duration_seconds', help: 'API request time by route pattern and method', labelNames: ['route', 'method'], buckets: BUCKETS, registers });

  gauge('galaxy_live_sockets', 'Open live sockets', 'live', (g) => {
    const v = read('live');
    if (v) g.set(v.sockets);
  });
  gauge('galaxy_online_players', 'Accounts connected to the live socket', 'live', (g) => {
    const v = read('live');
    if (v) g.set(v.online);
  });
  gauge(
    'galaxy_coop_rooms',
    'Group rooms by state',
    'rooms',
    (g) => {
      const v = read('rooms');
      if (v) for (const state of ROOM_STATES) g.set({ state }, v[state]);
    },
    ['state'],
  );
  gauge('galaxy_coop_rooms_max', 'The live cap of open group rooms', 'rooms', (g) => {
    const v = read('rooms');
    if (v) g.set(v.max);
  });
  gauge('galaxy_coop_players', 'Players in group rooms', 'rooms', (g) => {
    const v = read('rooms');
    if (v) g.set(v.players);
  });
  gauge('galaxy_coop_runs', 'Group runs being refereed', 'coop', (g) => {
    const v = read('coop');
    if (v) g.set(v.runs);
  });
  gauge('galaxy_referee_core_share', 'Share of one core the referees use', 'coop', (g) => {
    const v = read('coop');
    if (v) g.set(v.coreShare);
  });
  gauge('galaxy_referee_step_p99_ms', 'p99 of one referee step (ms)', 'coop', (g) => {
    const v = read('coop');
    if (v) g.set(v.p99);
  });
  gauge('galaxy_referee_workers', 'Referee threads (0: on the main thread)', 'coop', (g) => {
    const v = read('coop');
    if (v) g.set(v.workers);
  });
  gauge('galaxy_solo_feeds', 'Solo runs streaming to spectators', 'solo', (g) => {
    const v = read('solo');
    if (v !== undefined) g.set(v);
  });
  gauge(
    'galaxy_db_pool_connections',
    'Database pool connections (total, idle) and queries waiting for one',
    'pool',
    (g) => {
      const v = read('pool');
      if (v) for (const state of POOL_STATES) g.set({ state }, v[state]);
    },
    ['state'],
  );

  gauge('galaxy_admission_inside', 'Accounts inside the game (a signal in the last 2 min, or a turn not claimed yet)', 'admission', (g) => {
    const v = read('admission');
    if (v) g.set(v.inside);
  });
  gauge('galaxy_admission_cap', 'The live cap of accounts inside (admission.maxOnline)', 'admission', (g) => {
    const v = read('admission');
    if (v) g.set(v.cap);
  });
  gauge(
    'galaxy_admission_queued',
    'Accounts waiting their turn, by lane',
    'admission',
    (g) => {
      const v = read('admission');
      if (v) for (const lane of LANES) g.set({ lane }, v.queued[lane]);
    },
    ['lane'],
  );
  const admitted = new Counter({ name: 'galaxy_admission_admitted_total', help: 'Waiting room turns claimed, by lane', labelNames: ['lane'], registers });
  // Both lanes exist from the start, so rate() and the dashboard see a 0 instead of nothing.
  for (const lane of LANES) admitted.inc({ lane }, 0);

  registry.registerMetric(sourceErrors);

  return {
    registry,
    setSources(s) {
      sources = s;
    },
    observeRequest(route, method, status, seconds) {
      const r = route ?? 'other';
      requests.inc({ route: r, method, status: status === 'queue' ? 'queue' : `${Math.floor(status / 100)}xx` });
      durations.observe({ route: r, method }, seconds);
    },
    countAdmitted(lane) {
      admitted.inc({ lane });
    },
    render: () => registry.metrics(),
  };
}

const queued = new WeakSet<FastifyRequest>();

/** The waiting room's gate marks the request it answers 503 { error: 'queue' }: a full game, not a server error. */
export function markQueued(req: FastifyRequest): void {
  queued.add(req);
}

/** Times every request of the API plugin by its route pattern (never its raw URL). */
export function registerRequestMetrics(api: FastifyInstance, metrics: GalaxyMetrics): void {
  api.addHook('onResponse', async (req, reply) => {
    metrics.observeRequest(req.routeOptions.url, req.method, queued.has(req) ? 'queue' : reply.statusCode, reply.elapsedTime / 1000);
  });
}
