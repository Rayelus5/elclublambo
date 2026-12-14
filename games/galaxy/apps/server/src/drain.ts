import type { Jobs } from './jobs';

declare module 'fastify' {
  interface FastifyInstance {
    /** The blue/green drain (drain.ts); main.ts starts it on SIGTERM when the process has a color. */
    drain: Drain;
  }
}

/** How long a draining process waits for its group runs before it shuts down anyway (spec 4b: 40 minutes). */
export const DRAIN_MAX_MS = 40 * 60_000;
const POLL_MS = 1_000;

export type DrainEnd = 'empty' | 'timeout' | 'hurry';

export type DrainDeps = {
  jobs: Jobs;
  /** Closes the lobbies that never started (their members are told) and refuses new rooms from now on. */
  rooms: { drain(): Promise<void> };
  /** Sends every live socket to the other color (RECONNECT_NOW). */
  live: { moveAll(): void };
  /** The same for the waiting room's queue sockets. */
  queue: { moveAll(): void };
  /** Group runs still playing here. */
  coop: { size(): number };
  log?: { info: (o: object, msg: string) => void };
  maxMs?: number;
  pollMs?: number;
};

export type Drain = {
  /** Drains once (a second call gets the same end): resolves when no run is left, after `maxMs`, or on `hurry()`. */
  start(): Promise<DrainEnd>;
  /** A second SIGTERM (a deploy that cannot wait) or a SIGINT: stop waiting now. */
  hurry(): void;
  draining(): boolean;
};

/**
 * Blue/green deploys (scaling step 4b): the old color, once the porter sends everyone else to the new one, stops its
 * background jobs, closes the lobbies that never started, moves its live sockets and lets its group runs finish. The
 * HTTP server keeps answering the whole time: the runs' play sockets, room requests and room chat stay here (the
 * gs_srv cookie) until each run ends. The shutdown after it (main.ts) is today's: logs saved, then app.close().
 */
export function createDrain(deps: DrainDeps): Drain {
  const maxMs = deps.maxMs ?? DRAIN_MAX_MS;
  const pollMs = deps.pollMs ?? POLL_MS;
  let started: Promise<DrainEnd> | null = null;
  let wake: ((end: DrainEnd) => void) | null = null;
  let hurried = false;
  const run = async (): Promise<DrainEnd> => {
    deps.log?.info({ runs: deps.coop.size() }, 'drain_started');
    await deps.jobs.stopAll();
    // The lobbies' members hear why on their live socket, so this goes before the sockets move.
    await deps.rooms.drain();
    deps.live.moveAll();
    deps.queue.moveAll();
    const end = await new Promise<DrainEnd>((resolve) => {
      if (hurried) return resolve('hurry');
      if (deps.coop.size() === 0) return resolve('empty');
      const deadline = setTimeout(() => finish('timeout'), maxMs);
      const poll = setInterval(() => {
        if (deps.coop.size() === 0) finish('empty');
      }, pollMs);
      // The HTTP server keeps the process alive while it drains; these timers never do on their own.
      deadline.unref();
      poll.unref();
      const finish = (why: DrainEnd) => {
        clearTimeout(deadline);
        clearInterval(poll);
        wake = null;
        resolve(why);
      };
      wake = finish;
    });
    deps.log?.info({ why: end, runs: deps.coop.size() }, 'drain_done');
    return end;
  };
  return {
    start: () => (started ??= run()),
    hurry() {
      hurried = true;
      wake?.('hurry');
    },
    draining: () => started !== null,
  };
}
