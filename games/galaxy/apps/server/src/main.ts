import { availableParallelism } from 'node:os';
import { collectDefaultMetrics } from '@prometheus-io/client';
import { buildApp } from './app';
import { createDb } from './db';
import { loadEnv } from './env';
import { startMarketJobs } from './market/jobs';
import { tryStartMetricsServer } from './metrics-server';
import { REFEREE_WORKER_URL, refereeWorkers } from './referee/pool';
import { startRetention } from './retention';
import { onSignals } from './signals';

// Production entry (`node dist/main.js`): env from the container, listen on 0.0.0.0:PORT, close cleanly on SIGTERM
// (docker stop / compose recreate) so in-flight requests finish and the pool is released.
const env = loadEnv();
const db = createDb(env.DATABASE_URL);
// The scheduled mail's job runs inside the app (it needs the live config and socket; mail v2, P5).
// Scaling step 4a: the group runs' referees in worker threads, the cores but two (REFEREE_WORKERS; 0: the main thread).
const workers = refereeWorkers(process.env.REFEREE_WORKERS, availableParallelism());
const app = await buildApp({ env, db, jobs: { mail: true, seasons: true, tournaments: true }, seasons: true, referees: { workers, url: REFEREE_WORKER_URL() } });
app.log.info({ workers, color: env.color }, 'referee_threads');
// A promise nobody waited on that failed (a database out of connections under load, 2026-12-14) is a bug to log, not a
// reason to throw every live group run out: the process stays up. Thrown errors still stop it.
process.on('unhandledRejection', (err) => app.log.error({ err: (err as Error)?.name ?? 'Error', reason: (err as Error)?.message }, 'unhandled_rejection'));
// The entry's own jobs join the app's (jobs.ts): the shutdown and the drain stop them all through one list.
app.jobs.add('retention', startRetention(db, app.log));
// The market's job (2026-11-14): expired listings and the public numbers.
app.jobs.add('market', startMarketJobs(db, app.log));
// The shop's keys: a code, never the keys (shop and lab plan, F4).
if (env.stripe) app.log.info({ mode: env.stripe.mode }, 'stripe_ready');
else app.log.info({ issue: env.stripeIssue ?? 'stripe_off' }, env.stripeIssue ?? 'stripe_off');
// The game's own domain (galaxysurvivor.es plan): public values; one that did not fit was left out, never fatal.
app.log.info({ canonical: env.GALAXY_CANONICAL_ORIGIN, legacy: env.GALAXY_LEGACY_REDIRECT_FROM }, 'domain');
for (const issue of env.domainIssues) app.log.warn({ issue }, issue);

// Scaling step 2: the process' own numbers (CPU, memory, GC, event loop) join the game's, on the internal port only.
let metricsServer: Awaited<ReturnType<typeof tryStartMetricsServer>> = null;
if (env.METRICS_PORT) {
  collectDefaultMetrics({ register: app.galaxyMetrics.registry });
  metricsServer = await tryStartMetricsServer(app.galaxyMetrics, env.METRICS_PORT, app.log);
}

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  await app.jobs.stopAll();
  app.log.info({ signal }, 'shutting down');
  await metricsServer?.close();
  await app.close();
  await db.destroy();
  process.exit(0);
}
// Blue/green deploys (scaling step 4b): with a color, SIGTERM drains first (its group runs finish, 40 min at most) and a
// second SIGTERM hurries it; without one it shuts down at once, as before (signals.ts).
onSignals(process, { color: env.color, drain: app.drain, shutdown });

await app.listen({ host: '0.0.0.0', port: env.PORT });
