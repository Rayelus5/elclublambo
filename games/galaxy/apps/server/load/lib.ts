// The load test's pure pieces (scaling step 2c, 2026-12-14; docs/superpowers/specs/2026-12-14-galaxy-escalado-design.md):
// where the bots may point, what they send (moves, the menus' reads, a solo run's stream and finish) and how the
// server's own numbers (its /metrics page) are read, the way Prometheus reads them.
import type { CoopClientMessage, FinishRunRequest, SoloStreamMessage } from '@galaxy/shared';
import { botInput, botPick, createSim, DEFAULT_CONTENT, encodeEvents, encodeLog, runSummary, step, toBase64 } from '@galaxy/sim';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The game's base URL, only when it is this computer: the load test never runs against PRE (or any other server).
 * @throws when the host is not localhost, 127.0.0.1 or ::1.
 */
export function assertLocalBase(base: string): URL {
  const url = new URL(base);
  if (!LOCAL_HOSTS.has(url.hostname)) throw new Error(`La prueba de carga solo va contra este ordenador, nunca contra ${url.hostname}`);
  return url;
}

/** A metrics page (Prometheus text format) as `name{label="v",…}` (labels sorted) → value. */
export function parseProm(text: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{(.*)\})?\s+(\S+)/.exec(line);
    if (!m) continue;
    const labels = [...(m[2] ?? '').matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)="((?:[^"\\]|\\.)*)"/g)].map((l) => [l[1]!, l[2]!] as const).sort((a, b) => a[0].localeCompare(b[0]));
    const key = labels.length ? `${m[1]}{${labels.map(([k, v]) => `${k}="${v}"`).join(',')}}` : m[1]!;
    const value = m[3] === '+Inf' ? Infinity : m[3] === '-Inf' ? -Infinity : Number(m[3]);
    if (!Number.isNaN(value)) out.set(key, value);
  }
  return out;
}

/**
 * How much one series grew between two reads. A series that went down was reset (the server restarted) and counts what
 * it has since, like Prometheus' `increase` (load test minors, 2026-12-15).
 */
const grew = (before: number | undefined, after: number): number => (before === undefined || after < before ? after : after - before);

const leOf = (key: string): number | null => {
  const m = /le="([^"]+)"/.exec(key);
  return m ? (m[1] === '+Inf' ? Infinity : Number(m[1])) : null;
};

/**
 * The `q` quantile of a histogram's increase between two reads, every series summed (those `filter` keeps, given the
 * series' key), interpolated linearly inside a bucket like Prometheus' `histogram_quantile`. Null with no observations.
 */
export function histogramQuantile(before: Map<string, number>, after: Map<string, number>, metric: string, q: number, filter?: (labels: string) => boolean): number | null {
  const byLe = new Map<number, number>();
  for (const [key, value] of after) {
    if (!key.startsWith(`${metric}_bucket{`) || (filter && !filter(key))) continue;
    const le = leOf(key);
    if (le === null) continue;
    byLe.set(le, (byLe.get(le) ?? 0) + grew(before.get(key), value));
  }
  const buckets = [...byLe].sort((a, b) => a[0] - b[0]);
  const total = buckets.at(-1)?.[1] ?? 0;
  if (!buckets.length || total <= 0 || buckets.at(-1)![0] !== Infinity) return null;
  const rank = q * total;
  let prevLe = 0;
  let prevCount = 0;
  for (const [le, count] of buckets) {
    if (count >= rank) {
      // Past the last finite bucket: Prometheus answers that bucket's bound.
      if (le === Infinity) return prevLe;
      return prevLe + ((rank - prevCount) / Math.max(1e-12, count - prevCount)) * (le - prevLe);
    }
    prevLe = le;
    prevCount = count;
  }
  return prevLe;
}

/** How much a counter (every series `filter` keeps, summed) grew between two reads; a reset series counts from zero. */
export function counterDelta(before: Map<string, number>, after: Map<string, number>, metric: string, filter?: (labels: string) => boolean): number {
  let sum = 0;
  for (const [key, value] of after) {
    if ((key !== metric && !key.startsWith(`${metric}{`)) || (filter && !filter(key))) continue;
    sum += grew(before.get(key), value);
  }
  return sum;
}

/** A counter's growth per second between two reads; null when either read failed (no number rather than a false one). */
export function counterRate(before: Map<string, number> | null, after: Map<string, number> | null, metric: string, seconds: number): number | null {
  if (!before || !after || seconds <= 0) return null;
  return counterDelta(before, after, metric) / seconds;
}

/** The measurement window: a request counts only when it starts and ends inside the same open window. */
export interface MeasureWindow {
  open(): void;
  close(): void;
  /** At a request's start: the window open now, or null. */
  mark(): number | null;
  /** At its end: whether that same window is still open. */
  holds(mark: number | null): boolean;
}

export function createWindow(): MeasureWindow {
  let id = 0;
  let isOpen = false;
  return {
    open() {
      id++;
      isOpen = true;
    },
    close() {
      isOpen = false;
    },
    mark: () => (isOpen ? id : null),
    holds: (mark) => mark !== null && isOpen && mark === id,
  };
}

type MoveInput = Extract<CoopClientMessage, { t: 'in' }>;

/** A bot's next move on the play socket: it keeps its heading and turns now and then, aiming at the pointer or not. */
export function walkInput(rng: () => number, prev?: MoveInput): MoveInput {
  const turning = !prev || rng() < 0.2;
  const angle = turning ? rng() * Math.PI * 2 : Math.atan2(prev.my, prev.mx) + (rng() - 0.5) * 0.4;
  const still = rng() < 0.05;
  const clamp = (v: number) => Math.max(-127, Math.min(127, Math.round(v)));
  return { t: 'in', mx: still ? 0 : clamp(Math.cos(angle) * 127), my: still ? 0 : clamp(Math.sin(angle) * 127), aim: rng() < 0.3 ? -1 : Math.floor(rng() * 4096) };
}

/**
 * What a player in the menus reads, and every how many seconds on average: the web client's polls (its
 * `refetchInterval`s: boosts, finds and station each minute, missions every 2, the rooms panel, the guide) and the
 * screens a player opens (about one every 20 s, each with its own reads). `/api/health` is the ping the hub measures.
 */
export const MENU_MIX: ReadonlyArray<{ path: string; every: number }> = [
  { path: '/api/health', every: 15 },
  { path: '/api/boosts', every: 60 },
  { path: '/api/gacha/finds', every: 60 },
  { path: '/api/station', every: 60 },
  { path: '/api/missions', every: 120 },
  { path: '/api/rooms', every: 60 },
  { path: '/api/guide', every: 300 },
  { path: '/api/auth/me', every: 120 },
  { path: '/api/season', every: 180 },
  { path: '/api/leaderboard?tab=general', every: 240 },
  { path: '/api/catalog/summary', every: 240 },
  { path: '/api/gacha', every: 240 },
  { path: '/api/clans/mine', every: 300 },
  { path: '/api/mailbox', every: 300 },
  { path: '/api/news', every: 300 },
  { path: '/api/notices', every: 300 },
  { path: '/api/tournaments', every: 300 },
  { path: '/api/friends', every: 300 },
  { path: '/api/popups/next', every: 300 },
  { path: '/api/content', every: 600 },
];

/** Events per stream piece at most, like the web client (apps/web/src/arena/run-stream.ts). */
const PER_PIECE = 250;
/** The stream's pace when nobody watches: a piece every 2 s (run-stream.ts IDLE_MS). */
const PIECE_TICKS = 120;

/**
 * A solo run played by the sim's bot for up to `seconds` (fewer if the probe falls), from a numeric `seed`: the finish a client would send,
 * and the stream pieces it would send on the way (one per 2 s of play, then `end`). The server never re-simulates a
 * solo run, so one template serves many bots.
 */
export function soloTemplate(seconds: number, seed: string): { finish: FinishRunRequest; chunks: SoloStreamMessage[] } {
  const content = DEFAULT_CONTENT;
  const sim = createSim({ seed, content, sector: content.sectors[0]!.id, probes: [{ probe: content.probes[0]!.id, relics: [] }], record: true });
  const until = seconds * 60;
  while (sim.tick < until && (sim.status === 'running' || sim.status === 'choosing')) {
    if (sim.status === 'choosing') step(sim, sim.probes.map((p) => ({ mx: 0, my: 0, aim: -1, pick: p.offer ? botPick(p.offer) : -1 })));
    else step(sim, sim.probes.map((p) => botInput(sim, p.index, 99)));
  }
  const s = runSummary(sim);
  const finish: FinishRunRequest = {
    outcome: sim.status === 'dead' ? 'died' : 'abandoned',
    ticks: s.ticks,
    depth: s.depth,
    kills: s.kills,
    bossKills: s.bossKills,
    level: s.level,
    loot: s.loot,
    hash: s.hash,
    inputs: toBase64(encodeLog(sim.log!)),
  };
  const events = sim.log!.events;
  const total = Math.floor(events.length / 6);
  const chunks: SoloStreamMessage[] = [];
  let cursor = 0;
  let prevTick = 0;
  for (let reach = 0; reach < s.ticks; ) {
    reach = Math.min(reach + PIECE_TICKS, s.ticks);
    // Every event up to `reach`, in pieces of PER_PIECE at most; a piece with more behind it claims only its own tick.
    for (;;) {
      let upto = cursor;
      while (upto < total && events[upto * 6]! <= reach && upto - cursor < PER_PIECE) upto++;
      const more = upto < total && events[upto * 6]! <= reach;
      const piece = encodeEvents(events.slice(cursor * 6, upto * 6), prevTick);
      chunks.push({ t: 'f', at: cursor, b: toBase64(piece.bytes), to: more ? piece.tick : reach, s: 'run' });
      cursor = upto;
      prevTick = piece.tick;
      if (!more) break;
    }
  }
  chunks.push({ t: 'end' });
  return { finish, chunks };
}

/**
 * Where a solo stream goes on after the server's hello: the first piece that starts at the events it holds (`have`),
 * as the client's run-stream does. -1 when no piece starts there (all sent, or a count no piece has).
 */
export function resumeIndex(chunks: readonly SoloStreamMessage[], have: number): number {
  return chunks.findIndex((c) => c.t === 'f' && c.at === have);
}
