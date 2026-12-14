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
  /**
   * Closes the lobbies that never started (their members are told) and refuses new rooms from now on. `launching` counts
   * the rooms whose leader pressed Despegar before the drain: their run starts here a moment later and is waited for.
   */
  rooms: { drain(): Promise<void>; launching(): number };
  /** Sends every live socket to the other color (RECONNECT_NOW). */
  live: { moveAll(): void };
  /** The same for the waiting room's queue sockets. */
  queue: { moveAll(): void };
  /** Group runs still playing here. */
  coop: { size(): number };
  log?: { info: (o: object, msg: string) => void; error: (o: object, msg: string) => void };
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
  // A step that fails (a DB blip while the lobbies hear the news) is logged and the drain goes on: the sockets still
  // move and the runs still end here. One that never ends is cut short by the deadline or a hurry.
  const step = async (name: string, fn: () => unknown): Promise<void> => {
    try {
      await fn();
    } catch (err) {
      deps.log?.error({ err, step: name }, 'drain_step_failed');
    }
  };
  const busy = () => deps.coop.size() + deps.rooms.launching();
  const run = (): Promise<DrainEnd> =>
    new Promise<DrainEnd>((resolve) => {
      deps.log?.info({ runs: deps.coop.size() }, 'drain_started');
      let poll: ReturnType<typeof setInterval> | undefined;
      let ended = false;
      const finish = (why: DrainEnd) => {
        if (ended) return;
        ended = true;
        clearTimeout(deadline);
        clearInterval(poll);
        wake = null;
        deps.log?.info({ why, runs: deps.coop.size() }, 'drain_done');
        resolve(why);
      };
      // The 40 minutes count from the SIGTERM. The HTTP server keeps the process alive meanwhile; these timers never do.
      const deadline = setTimeout(() => finish('timeout'), maxMs);
      deadline.unref();
      wake = finish;
      if (hurried) return finish('hurry');
      void (async () => {
        await step('jobs', () => deps.jobs.stopAll());
        // The lobbies' members hear why on their live socket, so this goes before the sockets move.
        await step('rooms', () => deps.rooms.drain());
        await step('live', () => deps.live.moveAll());
        await step('queue', () => deps.queue.moveAll());
        if (ended) return;
        if (busy() === 0) return finish('empty');
        poll = setInterval(() => {
          if (busy() === 0) finish('empty');
        }, pollMs);
        poll.unref();
      })();
    });
  return {
    start: () => (started ??= run()),
    hurry() {
      hurried = true;
      wake?.('hurry');
    },
    draining: () => started !== null,
  };
}
