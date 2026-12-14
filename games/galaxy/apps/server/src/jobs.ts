/**
 * The background jobs (scaling step 4b, blue/green deploys): every timer that works on its own — retention, market,
 * mail, seasons, tournaments, the season import, the rooms' and solo feeds' sweeps, the group runs' recovery — lives
 * here. The drain stops them all while the process keeps serving its group runs, and the shutdown stops them again
 * through the same list: each one stops once, and a new job is never forgotten in one of the two paths.
 */
declare module 'fastify' {
  interface FastifyInstance {
    /** The process' background jobs (jobs.ts). */
    jobs: Jobs;
  }
}

export type Jobs = {
  /** A job and how to stop it. Added after everything stopped, it stops at once. */
  add(name: string, stop: () => void | Promise<void>): void;
  /** Stops every job once; a job that fails to stop is logged and never blocks the rest. */
  stopAll(): Promise<void>;
  names(): string[];
};

type Job = { name: string; stop: () => void | Promise<void>; done: Promise<void> | null };

export function createJobs(log?: { error: (o: object, msg: string) => void }): Jobs {
  const list: Job[] = [];
  let stopped = false;
  const stop = (job: Job): Promise<void> =>
    (job.done ??= Promise.resolve()
      .then(job.stop)
      .then(
        () => {},
        (err) => log?.error({ job: job.name, err: (err as Error)?.name ?? 'Error' }, 'job_stop_failed'),
      ));
  return {
    add(name, fn) {
      const job: Job = { name, stop: fn, done: null };
      list.push(job);
      if (stopped) void stop(job);
    },
    async stopAll() {
      stopped = true;
      await Promise.all(list.map(stop));
    },
    names: () => list.map((j) => j.name),
  };
}
