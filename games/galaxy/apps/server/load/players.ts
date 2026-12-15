// The load test's generator (scaling step 2c, 2026-12-14; docs/superpowers/specs/2026-12-14-galaxy-escalado-design.md):
// bots that play like players, against a game run on this computer (never PRE: assertLocalBase), in stages of more and
// more players. Each bot is an account with its live socket, in the menus (the client's reads), in a solo run (start,
// its stream every 2 s, finish) or in a group of 4 (a private room, ready, start, the play socket's moves, again). Each
// stage reports the bots' latencies and the server's own numbers (its /metrics page), and the run stops at the first
// stage past the p95 limit or 1 % of errors. Build: `pnpm -C apps/server load:build`; usage: apps/server/load/README.md.
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { constants, setPriority } from 'node:os';
import { performance } from 'node:perf_hooks';
import { SIM_VERSION } from '@galaxy/sim';
import WebSocket from 'ws';
import { assertLocalBase, counterRate, createWindow, histogramQuantile, MENU_MIX, parseProm, resumeIndex, soloTemplate, walkInput } from './lib';

const args = new Map<string, string>();
process.argv.slice(2).forEach((a, i, all) => {
  if (a.startsWith('--')) args.set(a.slice(2), all[i + 1] ?? '');
});
const num = (k: string, d: number) => (args.has(k) ? Number(args.get(k)) : d);

const BASE = assertLocalBase(args.get('base') ?? 'http://localhost:8090/galaxy').toString().replace(/\/$/, '');
const METRICS = assertLocalBase(args.get('metrics') ?? 'http://localhost:9464/metrics').toString();
const ORIGIN = new URL(BASE).origin;
const WS_BASE = BASE.replace(/^http/, 'ws');
const STAGES = (args.get('stages') ?? '50,100,200').split(',').map(Number);
const ROOMS = num('rooms', 0);
const HOLD = num('hold', 90);
const RAMP = num('ramp', 30);
const SOLO = num('solo', 0.5);
const MAX_P95 = num('max-p95', 300);
const ACCOUNTS = args.get('accounts') ?? 'load-accounts.json';
const OUT = args.get('out');
const SOLO_MINUTES = (args.get('solo-minutes') ?? '2,3,4,5').split(',').map(Number);

// The bots yield to everything else on this computer, so their own lag never reads as the server's.
try {
  setPriority(constants.priority.PRIORITY_LOW);
} catch {
  /* not allowed: still runs */
}

let rngState = BigInt(Date.now()) & 0xffffffffn;
const rng = () => {
  rngState = (rngState * 6364136223846793005n + 1442695040888963407n) & 0xffffffffffffffffn;
  return Number(rngState >> 11n) / 2 ** 53;
};
const between = (a: number, b: number) => a + rng() * (b - a);
const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

// ---------------------------------------------------------------------------------------------------------------
// What the bots measure: each request's time by route, only the requests that start and end while a stage holds
// (load test minors, 2026-12-15: one that started before the window no longer counts).
const win = createWindow();

interface RouteStats {
  times: number[];
  errors: number;
  codes: Map<number, number>;
}
const stats: { active: boolean; routes: Map<string, RouteStats>; socketErrors: number; coopRuns: number[]; streamResyncs: number; streamFailures: number } = {
  active: false,
  routes: new Map(),
  socketErrors: 0,
  coopRuns: [],
  streamResyncs: 0,
  streamFailures: 0,
};
function record(route: string, ms: number, status: number, ok: boolean, mark: number | null): void {
  if (!win.holds(mark)) return;
  const s: RouteStats = stats.routes.get(route) ?? { times: [], errors: 0, codes: new Map<number, number>() };
  s.times.push(ms);
  if (!ok) {
    s.errors++;
    s.codes.set(status, (s.codes.get(status) ?? 0) + 1);
  }
  stats.routes.set(route, s);
}
const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
const routeOf = (path: string) => path.split('?')[0]!.replace(/\/[0-9a-f-]{36}(?=\/|$)/g, '/:id');

// ---------------------------------------------------------------------------------------------------------------
// One bot: an account, its session and its live socket.

interface Account {
  username: string;
  password: string;
}

class Bot {
  readonly ip = `10.${Math.floor(rng() * 250) + 1}.${Math.floor(rng() * 250)}.${Math.floor(rng() * 250) + 1}`;
  cookie = '';
  stopped = false;
  private readonly etags = new Map<string, string>();
  private live: WebSocket | null = null;
  private liveTimer: ReturnType<typeof setInterval> | null = null;

  constructor(readonly account: Account) {}

  /** A request like the web client's: the session cookie, the origin on writes, and its ETag on reads. */
  async http(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; data: unknown }> {
    const h: Record<string, string> = { 'cf-connecting-ip': this.ip, ...headers };
    if (this.cookie) h.cookie = this.cookie;
    if (method !== 'GET') h.origin = ORIGIN;
    if (body !== undefined) h['content-type'] = 'application/json';
    const etag = method === 'GET' ? this.etags.get(path) : undefined;
    if (etag) h['if-none-match'] = etag;
    const t0 = performance.now();
    const mark = win.mark();
    let status = 0;
    let data: unknown = null;
    try {
      const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
      status = res.status;
      const text = await res.text();
      const sid = res.headers.getSetCookie().find((c) => c.startsWith('gs_sid='));
      if (sid) this.cookie = sid.split(';')[0]!;
      const tag = res.headers.get('etag');
      if (tag && method === 'GET') this.etags.set(path, tag);
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
    } catch {
      status = 0;
    }
    const ok = (status >= 200 && status < 300) || status === 304;
    record(`${method} ${routeOf(path)}`, performance.now() - t0, status, ok, mark);
    return { status, data };
  }

  socket(path: string): WebSocket {
    return new WebSocket(WS_BASE + path, { headers: { origin: ORIGIN, cookie: this.cookie } });
  }

  async login(): Promise<void> {
    const r = await this.http('POST', '/api/auth/login', { username: this.account.username, password: this.account.password });
    if (r.status !== 200) throw new Error(`login ${this.account.username}: ${r.status} ${JSON.stringify(r.data)}`);
  }

  /** The live socket every open game holds (friends, chat, notices), with the client's ping every 20 s. */
  connectLive(): void {
    if (this.stopped) return;
    const ws = this.socket('/api/live/ws');
    this.live = ws;
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'activity', activity: 'hub' }));
      this.liveTimer = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('{"type":"ping"}'), 20_000);
    });
    ws.on('error', () => undefined);
    ws.on('close', () => {
      if (this.liveTimer) clearInterval(this.liveTimer);
      if (this.stopped) return;
      if (stats.active) stats.socketErrors++;
      setTimeout(() => this.connectLive(), 2000);
    });
  }

  stop(): void {
    this.stopped = true;
    if (this.liveTimer) clearInterval(this.liveTimer);
    this.live?.close();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Accounts: kept in a file and reused; the missing ones are registered before anything is measured.

async function register(account: Account): Promise<void> {
  const bot = new Bot(account);
  const r = await bot.http('POST', '/api/auth/register', account);
  if (r.status !== 201 && r.status !== 200) throw new Error(`register ${account.username}: ${r.status} ${JSON.stringify(r.data)}`);
  // The probe test (all lumen: [0,0,0,0,0] ties and asks for a tiebreak) and the tutorial skipped, as a player who
  // goes straight to play; without the test a room never starts (probe_test_required).
  const t = await bot.http('POST', '/api/probe-test', { answers: [0, 1, 2, 0, 1] });
  if (t.status !== 200) throw new Error(`probe-test ${account.username}: ${t.status} ${JSON.stringify(t.data)}`);
  await bot.http('PUT', '/api/tutorial', { action: 'skip' });
}

async function accounts(n: number): Promise<Account[]> {
  const list: Account[] = existsSync(ACCOUNTS) ? (JSON.parse(readFileSync(ACCOUNTS, 'utf8')) as Account[]) : [];
  if (list.length < n) console.log(`Creando ${n - list.length} cuentas de bot…`);
  while (list.length < n) {
    const batch = Array.from({ length: Math.min(8, n - list.length) }, () => ({ username: `carga_${randomBytes(5).toString('hex')}`, password: `carga-${randomBytes(9).toString('hex')}` }));
    await Promise.all(batch.map(register));
    list.push(...batch);
    writeFileSync(ACCOUNTS, JSON.stringify(list));
  }
  return list.slice(0, n);
}

// ---------------------------------------------------------------------------------------------------------------
// The three ways to play.

/** The menus: the client's reads as a Poisson stream, each route as often as the client asks for it. */
const MENU_RATE = MENU_MIX.reduce((s, r) => s + 1 / r.every, 0);
async function menus(bot: Bot, seconds: number): Promise<void> {
  const until = performance.now() + seconds * 1000;
  while (!bot.stopped && performance.now() < until) {
    await sleep(Math.min(until - performance.now(), (-Math.log(1 - rng()) / MENU_RATE) * 1000));
    if (bot.stopped || performance.now() >= until) break;
    let pick = rng() * MENU_RATE;
    const route = MENU_MIX.find((r) => (pick -= 1 / r.every) <= 0) ?? MENU_MIX[0]!;
    await bot.http(route.path === '/api/health' ? 'HEAD' : 'GET', route.path);
  }
}

const TEMPLATES: ReturnType<typeof soloTemplate>[] = [];

/** A solo run: start, the stream (one piece every 2 s, as the client when nobody watches), end and finish. */
async function solo(bot: Bot): Promise<void> {
  const tpl = TEMPLATES[Math.floor(rng() * TEMPLATES.length)]!;
  const start = await bot.http('POST', '/api/runs', { sector: 'outer-nebula', probe: 'lumen', simVersion: SIM_VERSION }, { 'idempotency-key': randomUUID() });
  if (start.status !== 200) {
    await menus(bot, 60);
    return;
  }
  const id = (start.data as { id: string }).id;
  const ws = bot.socket(`/api/runs/stream/ws?run=${id}`);
  ws.on('error', () => undefined);
  // As the client's run-stream: nothing goes out before the server's hello (it drops what arrives while it looks the
  // run up), and every hello moves the cursor to the piece that starts at the events the server holds.
  let cursor: number | null = null;
  let hellos = 0;
  ws.on('message', (data: Buffer) => {
    const text = data.toString();
    if (!text.startsWith('{"t":"hello"')) return;
    if (hellos++ > 0 && stats.active) stats.streamResyncs++;
    cursor = resumeIndex(tpl.chunks, (JSON.parse(text) as { have: number }).have);
  });
  const opened = Date.now();
  while (cursor === null && ws.readyState <= WebSocket.OPEN && Date.now() - opened < 10_000 && !bot.stopped) await sleep(50);
  if (cursor === null && stats.active) stats.streamFailures++;
  const end = tpl.chunks.length - 1;
  while (cursor !== null && cursor >= 0 && cursor < end && !bot.stopped && ws.readyState === WebSocket.OPEN) {
    // One piece per 2 s of play, sent when those 2 s are over.
    await sleep(2000);
    const at: number = cursor ?? -1;
    if (at < 0 || ws.readyState !== WebSocket.OPEN) break;
    ws.send(JSON.stringify(tpl.chunks[at]));
    if (cursor === at) cursor = at + 1;
  }
  if (ws.readyState === WebSocket.OPEN && !bot.stopped) ws.send(JSON.stringify(tpl.chunks[end]));
  ws.close();
  if (bot.stopped) return;
  await bot.http('POST', `/api/runs/${id}/finish`, tpl.finish, { 'idempotency-key': randomUUID() });
}

async function soloPlayer(bot: Bot): Promise<void> {
  while (!bot.stopped) {
    await solo(bot);
    await menus(bot, between(10, 30));
  }
}

async function menuPlayer(bot: Bot): Promise<void> {
  while (!bot.stopped) await menus(bot, 60);
}

/** One group run on the play socket: the client's moves every 50–150 ms until the run ends (or the bot stops). */
function play(bot: Bot, runId: string): Promise<'end' | 'closed'> {
  return new Promise((done) => {
    const ws = bot.socket(`/api/coop/play/ws?run=${runId}`);
    let timer: ReturnType<typeof setTimeout> | null = null;
    let move: ReturnType<typeof walkInput> | undefined;
    let ended = false;
    const tick = () => {
      if (bot.stopped) return ws.close();
      move = walkInput(rng, move);
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(move));
      timer = setTimeout(tick, between(50, 150));
    };
    ws.on('open', () => tick());
    // The server's messages are objects with `t` first ({"t":"end",…} when the run is over).
    ws.on('message', (data: Buffer) => {
      if (data.subarray(0, 11).toString() === '{"t":"end",') ended = true;
    });
    ws.on('error', () => undefined);
    ws.on('close', () => {
      if (timer) clearTimeout(timer);
      if (!ended && !bot.stopped && stats.active) stats.socketErrors++;
      done(ended ? 'end' : 'closed');
    });
  });
}

/** A group of 4: the leader's private room, the others join and get ready, the leader starts; then again. */
async function group(bots: Bot[]): Promise<void> {
  const [leader, ...rest] = bots as [Bot, ...Bot[]];
  for (;;) {
    if (leader.stopped) return;
    // A reused account may still sit in a room of an earlier test (the server keeps it until its sweep).
    await Promise.all(bots.map((b) => b.http('POST', '/api/rooms/leave')));
    const created = await leader.http('POST', '/api/rooms', { kind: 'private', sector: 'outer-nebula' });
    if (created.status !== 200) {
      await sleep(5000);
      continue;
    }
    const code = (created.data as { code: string }).code;
    const joined = await Promise.all(rest.map((b) => b.http('POST', '/api/rooms/join', { code })));
    if (joined.some((j) => j.status !== 200)) {
      await Promise.all(bots.map((b) => b.http('POST', '/api/rooms/leave')));
      await sleep(5000);
      continue;
    }
    // Run after run in the same room: after each, the room is back in the lobby with nobody ready.
    while (!leader.stopped) {
      await Promise.all(rest.map((b) => b.http('POST', '/api/rooms/ready', { ready: true })));
      const started = await leader.http('POST', '/api/rooms/start');
      const runId = (started.data as { run?: { id: string } } | null)?.run?.id;
      if (started.status !== 200 || !runId) break;
      const t0 = performance.now();
      const outcomes = await Promise.all(bots.map((b) => play(b, runId)));
      if (stats.active) stats.coopRuns.push((performance.now() - t0) / 1000);
      if (outcomes.some((o) => o === 'closed')) break;
      await sleep(between(2000, 6000));
    }
    if (leader.stopped) return;
    await sleep(3000);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The server's own numbers, read from its /metrics page.

/** The server's numbers now; null when the read fails (an empty read would pass for a counter back at zero). */
async function scrape(): Promise<Map<string, number> | null> {
  try {
    const res = await fetch(METRICS);
    return res.ok ? parseProm(await res.text()) : null;
  } catch {
    return null;
  }
}
const gaugeOf = (m: Map<string, number>, name: string) => [...m].filter(([k]) => k === name || k.startsWith(`${name}{`)).reduce((s, [, v]) => s + v, 0);
const notAdmin = (labels: string) => !labels.includes('/galaxy/api/admin/');

interface StageResult {
  players: number;
  menus: number;
  solo: number;
  coopBots: number;
  requests: number;
  perSecond: number;
  errorRate: number;
  socketErrors: number;
  /** Group runs that ended while the stage held, and their average length in seconds. */
  coopEnded: number;
  coopRunSeconds: number | null;
  /** Solo streams the server asked to resume (a hello after the first), and streams that never got their hello. */
  streamResyncs: number;
  streamFailures: number;
  client: { p50: number; p95: number; p99: number };
  server: { p95Ms: number | null; p99Ms: number | null; cpuCores: number | null; lagP99MaxMs: number; rssMaxMb: number; coopRunsAvg: number; soloFeedsAvg: number; refereeShareAvg: number; dbWaitingMax: number; liveSockets: number | null };
  /** Reads of the server's numbers that failed while the stage held (its averages and maxima leave them out). */
  metricsMisses: number;
  worst: Array<{ route: string; n: number; p95: number; errors: number; codes: Record<string, number> }>;
}

async function holdStage(players: number, menusN: number, soloN: number, coopBots: number): Promise<StageResult> {
  stats.routes.clear();
  stats.socketErrors = 0;
  stats.coopRuns = [];
  stats.streamResyncs = 0;
  stats.streamFailures = 0;
  stats.active = true;
  win.open();
  const before = await scrape();
  const t0 = performance.now();
  const samples: Map<string, number>[] = [];
  let misses = before ? 0 : 1;
  while (performance.now() - t0 < HOLD * 1000) {
    await sleep(5000);
    const m = await scrape();
    if (m) samples.push(m);
    else misses++;
  }
  const after = await scrape();
  if (!after) misses++;
  const elapsed = (performance.now() - t0) / 1000;
  stats.active = false;
  win.close();
  const all = [...stats.routes.values()].flatMap((s) => s.times).sort((a, b) => a - b);
  const errors = [...stats.routes.values()].reduce((s, r) => s + r.errors, 0);
  const avg = (name: string) => samples.reduce((s, m) => s + gaugeOf(m, name), 0) / Math.max(1, samples.length);
  const max = (name: string) => samples.reduce((s, m) => Math.max(s, gaugeOf(m, name)), 0);
  const q = (x: number) => (before && after ? histogramQuantile(before, after, 'galaxy_http_request_duration_seconds', x, notAdmin) : null);
  return {
    players,
    menus: menusN,
    solo: soloN,
    coopBots,
    requests: all.length,
    perSecond: all.length / elapsed,
    errorRate: errors / Math.max(1, all.length),
    socketErrors: stats.socketErrors,
    coopEnded: stats.coopRuns.length,
    streamResyncs: stats.streamResyncs,
    streamFailures: stats.streamFailures,
    coopRunSeconds: stats.coopRuns.length ? stats.coopRuns.reduce((a, b) => a + b, 0) / stats.coopRuns.length : null,
    client: { p50: pct(all, 50), p95: pct(all, 95), p99: pct(all, 99) },
    server: {
      p95Ms: q(0.95) === null ? null : q(0.95)! * 1000,
      p99Ms: q(0.99) === null ? null : q(0.99)! * 1000,
      cpuCores: counterRate(before, after, 'process_cpu_seconds_total', elapsed),
      lagP99MaxMs: max('nodejs_eventloop_lag_p99_seconds') * 1000,
      rssMaxMb: max('process_resident_memory_bytes') / 1048576,
      coopRunsAvg: avg('galaxy_coop_runs'),
      soloFeedsAvg: avg('galaxy_solo_feeds'),
      refereeShareAvg: avg('galaxy_referee_core_share'),
      dbWaitingMax: samples.reduce((s, m) => Math.max(s, m.get('galaxy_db_pool_connections{state="waiting"}') ?? 0), 0),
      liveSockets: after ? gaugeOf(after, 'galaxy_live_sockets') : null,
    },
    metricsMisses: misses,
    worst: [...stats.routes]
      .map(([route, s]) => ({ route, n: s.times.length, p95: pct([...s.times].sort((a, b) => a - b), 95), errors: s.errors, codes: Object.fromEntries(s.codes) }))
      .sort((a, b) => b.p95 - a.p95)
      .slice(0, 6),
  };
}

const row = (r: StageResult) =>
  [
    String(r.players).padStart(5),
    String(r.coopBots).padStart(4),
    r.perSecond.toFixed(1).padStart(7),
    r.client.p50.toFixed(0).padStart(6),
    r.client.p95.toFixed(0).padStart(6),
    r.client.p99.toFixed(0).padStart(6),
    (r.server.p95Ms === null ? '-' : r.server.p95Ms.toFixed(0)).padStart(7),
    `${(r.errorRate * 100).toFixed(2)} %`.padStart(8),
    (r.server.cpuCores === null ? '-' : r.server.cpuCores.toFixed(2)).padStart(6),
    r.server.lagP99MaxMs.toFixed(0).padStart(6),
    r.server.coopRunsAvg.toFixed(1).padStart(6),
    r.server.rssMaxMb.toFixed(0).padStart(6),
  ].join(' ');

// ---------------------------------------------------------------------------------------------------------------

async function main(): Promise<void> {
  const most = Math.max(...STAGES);
  console.log(`Contra ${BASE} (cifras en ${METRICS}). Escalones ${STAGES.join(', ')}, ${ROOMS} salas, ${HOLD} s cada uno.`);
  const list = await accounts(most + ROOMS * 4);
  console.log('Preparando partidas en solitario de plantilla…');
  for (const [i, m] of SOLO_MINUTES.entries()) TEMPLATES.push(soloTemplate(Math.round(m * 60), String(20261214 + i)));
  // A template ends early when its probe falls: say how long each one really plays.
  console.log(`Partidas en solitario de ${TEMPLATES.map((t) => (t.finish.ticks / 3600).toFixed(1)).join(', ')} min`);

  const bots: Bot[] = [];
  const start = async (account: Account) => {
    const bot = new Bot(account);
    await bot.login();
    bot.connectLive();
    bots.push(bot);
    return bot;
  };

  // The groups first: they play through every stage.
  for (let g = 0; g < ROOMS; g++) {
    const four = await Promise.all(list.slice(most + g * 4, most + g * 4 + 4).map(start));
    void group(four);
    await sleep(500);
  }
  if (ROOMS) {
    console.log(`${ROOMS} salas en marcha; esperando 30 s a que jueguen…`);
    await sleep(30_000);
  }

  const results: (StageResult & { loginFailures: number })[] = [];
  let next = 0;
  let menusN = 0;
  let soloN = 0;
  console.log('\njugad. grupo  pet/s    p50    p95    p99 srv-p95  errores    cpu    lag  salas   rss');
  for (const target of STAGES) {
    const add = target - next;
    let loginFailures = 0;
    for (let i = 0; i < add; i++) {
      // An overloaded server refuses some logins: that is a result of the stage, not the end of the test.
      const bot = await start(list[next++]!).catch(() => null);
      if (!bot) {
        loginFailures++;
        await sleep((RAMP * 1000) / Math.max(1, add));
        continue;
      }
      if (rng() < SOLO) {
        soloN++;
        void soloPlayer(bot);
      } else {
        menusN++;
        void menuPlayer(bot);
      }
      await sleep((RAMP * 1000) / Math.max(1, add));
    }
    const r = { ...(await holdStage(target, menusN, soloN, ROOMS * 4)), loginFailures };
    results.push(r);
    console.log(row(r));
    if (r.metricsMisses > 0) console.log(`  ${r.metricsMisses} lecturas de las cifras del servidor fallaron en este escalón`);
    if (OUT) writeFileSync(OUT, JSON.stringify({ base: BASE, rooms: ROOMS, hold: HOLD, solo: SOLO, results }, null, 2));
    if (r.client.p95 > MAX_P95 || r.errorRate > 0.01 || loginFailures > add * 0.01) {
      console.log(
        `\nParo: p95 ${r.client.p95.toFixed(0)} ms, errores ${(r.errorRate * 100).toFixed(2)} %, ${loginFailures} de ${add} entradas fallidas. Las rutas más lentas:`,
      );
      for (const w of r.worst) console.log(`  ${w.route.padEnd(40)} ${String(w.n).padStart(6)} p95 ${w.p95.toFixed(0)} ms, ${w.errors} errores ${JSON.stringify(w.codes)}`);
      break;
    }
  }
  for (const b of bots) b.stop();
  await sleep(1000);
  process.exit(0);
}

process.on('SIGINT', () => process.exit(130));
void main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
