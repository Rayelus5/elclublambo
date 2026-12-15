import type { LiveEvent } from '@galaxy/shared';
import cookie from '@fastify/cookie';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Kysely } from 'kysely';
import { ZodError } from 'zod';
import { registerAdmissionGate } from './admission/gate';
import { admissionKey } from './admission/pass';
import { registerAdmissionRoutes } from './admission/routes';
import { createAdmission } from './admission/service';
import { isVip } from './admission/vip';
import { clearSessionCookie, registerSessionReader } from './auth/guards';
import { registerAuthRoutes } from './auth/routes';
import { createDraftService } from './config/drafts';
import { registerDraftRoutes } from './config/drafts-routes';
import { registerConfigRoutes } from './config/routes';
import { registerCollectionRoutes } from './collection/routes';
import { registerGachaRoutes } from './gacha/routes';
import { registerRunRoutes } from './runs/routes';
import { SoloFeeds } from './runs/solo-feeds';
import { registerSoloStreamRoutes } from './runs/stream-routes';
import { registerStationRoutes } from './station/routes';
import { type Landing, registerLanding } from './landing';
import { landingSeasonReader } from './landing-season';
import { registerLabRoutes } from './lab/routes';
import { registerPlanetariumRoutes } from './planetarium/routes';
import { registerSocialRoutes } from './social/routes';
import { registerClanRoutes } from './clans/routes';
import { ChatHub } from './chat/hub';
import { createLiveBridge } from './realtime/live-bridge';
import { LiveHub } from './realtime/live-hub';
import { createServerBeat } from './servers';
import { createRooms, registerRoomRoutes } from './coop/room-routes';
import { registerCoopPlayRoutes } from './coop/play-routes';
import { registerPlayerReportRoutes } from './coop/reports';
import { CoopService } from './coop/service';
import { registerFriendRoutes } from './social/friend-routes';
import { friendIdsOf, prefsOf } from './social/friends';
import { registerChatRoutes } from './chat/routes';
import { registerMarketRoutes } from './market/routes';
import { registerTradeRoutes } from './market/trade-routes';
import { registerAdminRoutes } from './admin/routes';
import { registerModerationRoutes } from './admin/moderation-routes';
import { registerAdminMarketRoutes } from './admin/market-routes';
import { registerCommunicationRoutes } from './admin/communication-routes';
import { startMailJobs } from './mail/jobs';
import { registerNewsRoutes } from './news/routes';
import { registerStatsRoutes } from './admin/stats-routes';
import { registerBalanceRoutes } from './admin/balance-routes';
import { registerReferralRoutes } from './referrals/routes';
import { type Disk, serverDisk } from './admin/storage';
import { registerAdminRunRoutes } from './admin/runs-routes';
import { registerAdminProgressRoutes } from './admin/progress-routes';
import { registerMailRoutes } from './mail/routes';
import { registerMissionRoutes } from './missions/routes';
import { registerCosmeticsRoutes } from './cosmetics/routes';
import { registerCatalogRoutes } from './catalog/routes';
import { registerCodexRoutes } from './codex/routes';
import { registerOnboardingRoutes } from './onboarding/routes';
import { registerTutorialRoutes } from './onboarding/tutorial';
import { registerSettingsRoutes } from './settings/routes';
import { registerNotesRoutes } from './notes/routes';
import { releaseNotes } from './notes/service';
import { registerSeasonRoutes } from './season/routes';
import { registerGuideRoutes } from './guide/routes';
import type { ShopGateway } from './shop/gateway';
import { registerShopAdminRoutes } from './shop/admin-routes';
import { registerShopRoutes } from './shop/routes';
import { shopFlag } from './shop/service';
import { createStripeGateway } from './shop/stripe-gateway';
import { type ConfigService, createConfigService } from './config/service';
import { createSeasonStore, seasonAwareConfig, startSeasonImport } from './season/records';
import { registerSeasonAdminRoutes } from './season/admin-routes';
import { startSeasonJobs } from './season/jobs';
import { startTournamentJobs } from './tournaments/jobs';
import { REPLAY_WORKER_URL, workerReplayer } from './tournaments/replayer';
import { registerTournamentRoutes } from './tournaments/routes';
import { registerPopupRoutes } from './popups/routes';
import type { DB } from './db/schema';
import type { Env } from './env';
import { HttpError } from './errors';
import { registerHealth, registerPing } from './health';
import { createDrain } from './drain';
import { createJobs } from './jobs';
import { createMetrics, registerRequestMetrics } from './metrics';
import { dbPoolStats } from './db';
import { createLoadMonitor, processReaders, registerLoadRoutes } from './admin/load';
import { registerMaintenanceGate } from './maintenance';
import { RateLimitedError } from './ratelimit';
import { registerSecurityHeaders } from './security/headers';
import { registerHostRedirects } from './security/host';
import { registerOriginGuard } from './security/origin';
import { registerPwa } from './pwa';
import { registerDesktopDownloads } from './desktop';
import { RefereePool } from './referee/pool';
import { threadCoopReplayer } from './referee/replay-thread';
import { registerStatic, wantsSpaShell } from './static';

export type AppDeps = {
  env: Env;
  db: Kysely<DB>;
  now?: () => Date;
  config?: ConfigService;
  /** The shop's payment gateway: by default Stripe's from the env (none without its keys); tests pass a fake. */
  shopGateway?: ShopGateway | null;
  /** The server's disk for «Almacenamiento»: by default the root's (statfs); tests pass a fixed one. */
  disk?: () => Promise<Disk | null>;
  /** Background jobs that need the live config and socket (mail v2, P5: scheduled mail): only the production entry. */
  jobs?: { mail?: boolean; seasons?: boolean; tournaments?: boolean };
  /**
   * Seasons as records (plan «temporadas como fichas», 2026-11-21): the live `season`, `seasonRoute`, `missions.season`
   * and `lab.season` come from galaxy.seasons and can no longer be published the old way. On in production; tests that
   * check it turn it on (the rest keep reading the old keys, so their seasons never meet another file's records).
   */
  seasons?: boolean;
  /**
   * The group runs' referee threads (scaling step 4a): how many and the worker's bundle. None, or 0 workers, keeps the
   * referees on the main thread (tests, and the plan B).
   */
  referees?: { workers: number; url: URL };
};

/**
 * The game server. Logs carry codes and request lines only: bodies (passwords), cookies and tokens are never logged.
 */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      process.env.NODE_ENV === 'test'
        ? false
        : { level: 'info', redact: ['req.headers.cookie', 'req.headers.authorization', 'req.headers["stripe-signature"]', 'res.headers["set-cookie"]'] },
    bodyLimit: 64 * 1024,
  });
  // The background jobs (jobs.ts): the drain and the shutdown stop the same list, each job once.
  app.decorate('jobs', createJobs(app.log));

  await app.register(cookie);
  // The chats' socket (M5b-2): small frames only (it pushes; clients send nothing but pongs).
  await app.register(websocket, { options: { maxPayload: 4096 } });
  // The game's own domain (galaxysurvivor.es plan): www → apex, and the old host's page loads when the cutover switch is
  // on. After the websocket plugin (its hook marks an upgrade, so a redirected upgrade's socket is closed, not leaked) and
  // before the static files, the CSRF guard and the API, so it runs for every request, unknown paths too.
  // With the switch on, a browser on the old host gets the landing's notice «Galaxy Survivor se ha mudado» (the move,
  // 2026-11-17); the landing registers later, so the hook reads it when a request comes.
  let landing: Landing | null = null;
  registerHostRedirects(app, {
    canonicalOrigin: deps.env.GALAXY_CANONICAL_ORIGIN,
    legacyHosts: deps.env.GALAXY_LEGACY_REDIRECT_FROM,
    notice: (location) => landing?.moved(location) ?? null,
  });
  registerSecurityHeaders(app);
  registerOriginGuard(app, deps.env.GALAXY_PUBLIC_ORIGINS);

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      if (err.code === 'unauthenticated') clearSessionCookie(reply);
      return reply.code(err.status).send({ error: err.code, ...err.details });
    }
    if (err instanceof ZodError) return reply.code(400).send({ error: 'invalid_input' });
    if (err instanceof RateLimitedError) return reply.code(429).send({ error: 'rate_limited' });
    const status = (err as { statusCode?: number }).statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return reply.code(400).send({ error: 'invalid_input' });
    }
    req.log.error({ err: { name: (err as Error).name, code: (err as { code?: unknown }).code } }, 'unhandled');
    return reply.code(500).send({ error: 'internal' });
  });
  // The game's shell carries each screen's title and its own head (galaxysurvivor.es plan, PR 2).
  const shell = await registerStatic(app, deps.env.WEB_DIST, deps.env.GALAXY_CANONICAL_ORIGIN, deps.env.GALAXY_PWA);
  // The installable app's service worker, or its kill switch with GALAXY_PWA=off (galaxysurvivor.es plan, PR 3).
  if (shell) registerPwa(app, { enabled: deps.env.GALAXY_PWA, webDist: deps.env.WEB_DIST });
  // The Windows app's installer and its updater's manifest (plan «Galaxy Survivor para Windows»).
  registerDesktopDownloads(app);
  const now = deps.now ?? (() => new Date());
  const baseConfig =
    deps.config ??
    createConfigService(deps.db, {
      onInvalid: (key, err) => app.log.error({ key, err: (err as Error).name }, 'config_invalid_stored_row'),
    });
  const seasons = deps.seasons ? createSeasonStore(deps.db, { onInvalid: (id, err) => app.log.error({ season: id, err: (err as Error).name }, 'season_invalid_stored_row') }) : null;
  const config = seasons ? seasonAwareConfig(baseConfig, seasons, now) : baseConfig;
  // The landing of galaxysurvivor.es at the site root (plan «galaxysurvivor.es», PR 4); /galaxy stays the game's. Its
  // «Novedades» are the notes the players read at each moment (beta 1.2, L1), so a note dated ahead needs no deploy;
  // its hero and season section, the season open or coming then (portada v2, PR 2).
  const errInfo = (err: unknown) => ({ err: { name: (err as Error).name, code: (err as { code?: unknown }).code } });
  landing = await registerLanding(
    app,
    deps.env.LANDING_DIST,
    deps.env.legal,
    {
      read: (at) => releaseNotes(deps.db, at),
      ...(deps.now ? { now: deps.now } : {}),
      onError: (err) => app.log.warn(errInfo(err), 'landing_notes_failed'),
    },
    seasons ? { read: landingSeasonReader(seasons, baseConfig), onError: (err) => app.log.warn(errInfo(err), 'landing_season_failed') } : undefined,
  );
  app.setNotFoundHandler((req, reply) => {
    if (shell && wantsSpaShell(req)) return shell(req, reply);
    const path = req.url.split('?')[0] ?? '';
    const game = path === '/galaxy' || path.startsWith('/galaxy/');
    if (landing && !game && (req.method === 'GET' || req.method === 'HEAD')) return landing.notFound(req, reply);
    return reply.code(404).send({ error: 'not_found' });
  });

  // The first deploy turns what was live into records; tried until it works, never fatal.
  if (seasons && deps.jobs?.seasons) app.jobs.add('season-import', startSeasonImport(deps.db, baseConfig, seasons, app.log));
  // Plan phase 6: the co-op runs (their clock, logs and pay); tests reach it as app.galaxyCoop.
  // With referee threads, the replays that pay lost runs get a thread of their own too (REFEREE_WORKERS=0: all inline).
  const referees = deps.referees && deps.referees.workers > 0 ? new RefereePool({ size: deps.referees.workers, url: deps.referees.url, log: app.log }) : null;
  const replayer = referees && deps.referees ? threadCoopReplayer({ url: deps.referees.url }) : undefined;
  // Blue/green minors (M10, 2026-12-15): this server beats in galaxy.servers and its group runs carry its id, so the
  // other color never pays them while it still beats. Tests beat by hand (servers.ts); the row goes on close, once the
  // runs are saved (the coop hook below).
  const server = createServerBeat({ db: deps.db, color: deps.env.color, now, log: app.log });
  if (process.env.NODE_ENV !== 'test') server.start();
  app.decorate('galaxyServer', server);
  const coop = new CoopService({
    db: deps.db,
    config,
    now,
    log: app.log,
    autoRecover: process.env.NODE_ENV !== 'test',
    referees,
    serverId: server.id,
    ...(replayer ? { replayer } : {}),
  });
  app.decorate('galaxyCoop', coop);
  app.jobs.add('coop-recover', () => coop.stopRecovery());
  // Blue/green deploys (scaling step 4b): what the drain moves and closes is made inside the API plugin below.
  const draining = { rooms: async () => {}, launching: () => 0, live: () => {}, queue: () => {} };
  app.decorate(
    'drain',
    createDrain({
      jobs: app.jobs,
      rooms: { drain: () => draining.rooms(), launching: () => draining.launching() },
      live: { moveAll: () => draining.live() },
      queue: { moveAll: () => draining.queue() },
      coop,
      log: app.log,
    }),
  );
  // The runs' logs are asked of their threads before the threads stop; the threads stop even if that fails.
  app.addHook('onClose', async () => {
    try {
      await coop.close();
    } finally {
      await referees?.close();
      await replayer?.close();
      // Last: without its row, the other color may pay this server's runs at once (they are saved by now).
      await server.stop();
    }
  });
  // Scaling step 2: the numbers Prometheus reads on the internal port (main.ts serves them when METRICS_PORT is set).
  const metrics = createMetrics();
  app.decorate('galaxyMetrics', metrics);
  registerPing(app);
  // The API lives in its own encapsulated plugin: its hooks (session, maintenance) run only for MATCHED API routes,
  // whatever the raw URL spelling (%-encoded paths included), and static files never touch the database.
  await app.register(async (api) => {
    registerRequestMetrics(api, metrics);
    // Hook order matters: the session must be known before the maintenance gate decides.
    registerSessionReader(api, deps.db, now);
    registerMaintenanceGate(api, config);
    // Scaling step 3: the waiting room. After the maintenance gate, so an admin passes both. The live socket, made
    // below, counts as inside once it exists.
    let onlineIds: () => Iterable<string> = () => [];
    const admission = createAdmission({
      config,
      key: admissionKey(deps.env.GALAXY_TOTP_KEY),
      now: () => now().getTime(),
      online: () => onlineIds(),
      isVip: (id) => isVip(deps.db, id),
      onAdmitted: (lane) => metrics.countAdmitted(lane),
      log: app.log,
    });
    registerAdmissionGate(api, admission);
    registerHealth(api, deps.db, deps.env.color);
    // Plan phase 5: the rooms, which the presence reads («in a room, 2/4», and its code when friends may join), and
    // (phase 6c) the room chat, which reaches who is in the room now. A probe chosen in the hangar shows in the room.
    const rooms = createRooms(config);
    // Plan phase 3: the live socket (friends, presence, rooms and, real-time notices plan, every notice), made before the
    // routes whose changes send notices.
    // Blue/green minors (M3, 2026-12-15): once drained, what this color still tells goes to the active one through
    // Postgres, and what the other color forwards reaches the sockets here. Only on a blue/green server.
    const bridge = deps.env.color
      ? createLiveBridge({ db: deps.db, url: deps.env.DATABASE_URL, serverId: server.id, deliver: (to, e) => live.deliver(to, e), log: app.log })
      : null;
    const live = new LiveHub({
      ...(bridge ? { forward: (to: string[], e: LiveEvent) => bridge.forward(to, e) } : {}),
      friendsOf: (id) => friendIdsOf(deps.db, id),
      showsStatus: async (id) => (await prefsOf(deps.db, id)).showStatus,
      roomOf: (id) => {
        const r = rooms.manager.roomOf(id);
        return r && r.state === 'lobby' ? { size: r.members.length, max: 4, ...(r.kind !== 'private' ? { code: r.code } : {}) } : null;
      },
      log: app.log,
    });
    api.addHook('onClose', async () => live.close());
    if (bridge) {
      bridge.start();
      api.addHook('onClose', async () => bridge.stop());
    }
    onlineIds = () => live.onlineIds();
    const queue = registerAdmissionRoutes(api, admission, deps.env.GALAXY_PUBLIC_ORIGINS);
    draining.queue = () => queue.moveAll();
    draining.live = () => live.moveAll();
    draining.rooms = () => rooms.drain();
    draining.launching = () => rooms.manager.all().filter((r) => r.state === 'starting').length;
    admission.start();
    api.addHook('onClose', async () => admission.stop());
    registerAuthRoutes(api, {
      env: deps.env,
      db: deps.db,
      config,
      now,
      onLogout: (id) => live.dropSession(id),
      releaseAdmission: (reply, id) => admission.release(reply, id),
    });
    registerConfigRoutes(api, { env: deps.env, config, db: deps.db });
    // The content editor (2026-11-16, P2): config drafts, also tried in a test run.
    const drafts = createDraftService({ db: deps.db, config });
    registerDraftRoutes(api, { env: deps.env, drafts, db: deps.db });
    // Shop and lab plan F4: the resource shop's gateway (closed without Stripe's keys).
    const gateway = deps.shopGateway !== undefined ? deps.shopGateway : deps.env.stripe ? createStripeGateway(deps.env.stripe) : null;
    registerGachaRoutes(api, { db: deps.db, config, now, live, shopFlag: (s) => shopFlag({ db: deps.db, config, now, gateway }, s) });
    registerCollectionRoutes(api, { db: deps.db, config, live });
    // Plan «escáner pro», part G: the solo runs' live feeds, ended when a run is saved.
    const soloFeeds = new SoloFeeds({ now: () => now().getTime() });
    soloFeeds.start();
    app.jobs.add('solo-sweep', () => soloFeeds.stopSweep());
    api.addHook('onClose', async () => soloFeeds.close());
    registerRunRoutes(api, { db: deps.db, config, now, live, feeds: soloFeeds, drafts, trustCfIp: deps.env.TRUST_CF_IP, onProbeChosen: (id, probe, skin) => rooms.memberChanged(id, { probe, skin }) });
    registerSoloStreamRoutes(api, { db: deps.db, feeds: soloFeeds, origins: deps.env.GALAXY_PUBLIC_ORIGINS });
    registerStationRoutes(api, { db: deps.db, config, now, live });
    registerLabRoutes(api, { db: deps.db, config, now });
    registerPlanetariumRoutes(api, { db: deps.db, config });
    registerSocialRoutes(api, { db: deps.db, config, now });
    registerClanRoutes(api, { db: deps.db, config, now, live });
    // The owner's chat asks (2026-11-14): the chats also go out on the live socket (unread counts, notices, mentions).
    const hub = new ChatHub(deps.db, (id) => rooms.manager.byId(id)?.members.map((m) => m.accountId) ?? [], live);
    api.addHook('onClose', async () => hub.close());
    // Phase 6c: who left a group run hears its result on the live socket when it ends.
    coop.notify = (id, event) => live.send(id, event);
    registerFriendRoutes(api, { db: deps.db, config, live, now, origins: deps.env.GALAXY_PUBLIC_ORIGINS });
    registerRoomRoutes(api, { db: deps.db, config, live, rooms, coop, trustCfIp: deps.env.TRUST_CF_IP, color: deps.env.color, jobs: app.jobs });
    registerCoopPlayRoutes(api, { coop, origins: deps.env.GALAXY_PUBLIC_ORIGINS });
    // The server's load for Moderación › Salas en vivo (2026-11-17): a sample every 15 s, the last hour in memory.
    const load = createLoadMonitor(
      {
        rooms: () => ({ ...rooms.manager.counts(), max: rooms.limits().maxRooms, players: rooms.manager.all().reduce((n, r) => n + r.members.length, 0) }),
        coop: () => coop.liveStats(),
        solo: () => soloFeeds.list().length,
        sockets: () => live.size(),
        admission: () => admission.counts(),
      },
      { readers: processReaders() },
    );
    load.start();
    api.addHook('onClose', async () => load.stop());
    metrics.setSources({
      live: () => ({ sockets: live.size(), online: live.online() }),
      rooms: () => ({ ...rooms.manager.counts(), max: rooms.limits().maxRooms, players: rooms.manager.all().reduce((n, r) => n + r.members.length, 0) }),
      coop: () => coop.liveStats(),
      solo: () => soloFeeds.list().length,
      pool: () => dbPoolStats(deps.db),
      admission: () => admission.counts(),
    });
    registerLoadRoutes(api, load);
    registerPlayerReportRoutes(api, { db: deps.db, trustCfIp: deps.env.TRUST_CF_IP });
    // A ban or closed sessions drop the live socket (the chats arrive on it); the statistics count its sockets.
    const sockets = { dropAccount: (id: string) => live.dropAccount(id), size: () => live.size(), online: () => live.onlineIds() };
    registerChatRoutes(api, { db: deps.db, config, now, hub, live, roomOf: (id) => rooms.manager.roomOf(id)?.id ?? null, origins: deps.env.GALAXY_PUBLIC_ORIGINS, trustCfIp: deps.env.TRUST_CF_IP });
    registerMarketRoutes(api, { db: deps.db, config, now, live });
    registerTradeRoutes(api, { db: deps.db, config, now, live });
    registerAdminRoutes(api, { db: deps.db, config, env: deps.env, hub: sockets });
    registerModerationRoutes(api, { db: deps.db, config, env: deps.env, hub, now });
    registerAdminMarketRoutes(api, { db: deps.db, env: deps.env, now });
    registerMailRoutes(api, { db: deps.db, config, now });
    registerReferralRoutes(api, { db: deps.db, config, env: deps.env });
    registerMissionRoutes(api, { db: deps.db, config, now });
    registerCosmeticsRoutes(api, { db: deps.db, config });
    registerCatalogRoutes(api, { db: deps.db, config });
    registerCodexRoutes(api, { db: deps.db, config });
    registerOnboardingRoutes(api, { db: deps.db });
    registerTutorialRoutes(api, { db: deps.db, config, now, live });
    registerSettingsRoutes(api, { db: deps.db });
    registerNotesRoutes(api, { db: deps.db, env: deps.env });
    registerSeasonRoutes(api, { db: deps.db, config, now, seasons });
    // The Guide's live numbers (beta 1.2, G1).
    registerGuideRoutes(api, { config });
    // The panel's «Temporadas» (plan «temporadas como fichas»).
    registerSeasonAdminRoutes(api, { db: deps.db, config, env: deps.env, now, seasons });
    registerCommunicationRoutes(api, { db: deps.db, config, env: deps.env, now, live });
    if (deps.jobs?.mail) app.jobs.add('mail', startMailJobs({ db: deps.db, config, now, live }, app.log));
    // Seasons close and start on their own (plan «temporadas como fichas», PR 2).
    if (deps.jobs?.seasons && seasons) app.jobs.add('seasons', startSeasonJobs({ db: deps.db, config, store: seasons, now, live }, app.log));
    // Tournaments (plan «temporadas como fichas», part 5): their routes, and their job with the review's replays in a
    // worker thread (only the production entry).
    registerTournamentRoutes(api, { db: deps.db, config, now, live, trustCfIp: deps.env.TRUST_CF_IP });
    if (deps.jobs?.tournaments) {
      const replayer = workerReplayer({ url: REPLAY_WORKER_URL(), onError: (err) => app.log.error({ err: { name: (err as Error).name } }, 'replay_worker_failed') });
      app.jobs.add('tournaments', startTournamentJobs({ db: deps.db, config, now, live, replayer }, app.log));
    }
    // «Encuestas y avisos» (plan 2026-11-22, part A): the popups shown when a player opens the game.
    registerPopupRoutes(api, { db: deps.db, config, now, trustCfIp: deps.env.TRUST_CF_IP });
    registerNewsRoutes(api, { db: deps.db, env: deps.env, now });
    registerStatsRoutes(api, { db: deps.db, config, hub: sockets, now, disk: deps.disk ?? (() => serverDisk()) });
    // «Equilibrio» (beta 1.2, E1): real runs by sector and account level.
    registerBalanceRoutes(api, { db: deps.db, config, now });
    registerAdminRunRoutes(api, { db: deps.db, env: deps.env });
    registerAdminProgressRoutes(api, { db: deps.db, config, env: deps.env });
    // The resource shop's routes and its admin (shop and lab plan, F4).
    const shop = { db: deps.db, config, now, gateway, origins: deps.env.GALAXY_PUBLIC_ORIGINS, canonicalOrigin: deps.env.GALAXY_CANONICAL_ORIGIN, live, log: app.log };
    registerShopRoutes(api, shop);
    registerShopAdminRoutes(api, { ...shop, trustCfIp: deps.env.TRUST_CF_IP });
  });
  // Registered last, so it runs first on close: no job starts a pass while the rest shuts down.
  app.addHook('onClose', async () => app.jobs.stopAll());
  return app;
}
