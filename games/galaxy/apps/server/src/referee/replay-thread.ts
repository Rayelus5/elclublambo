import { Worker } from 'node:worker_threads';
import { type CoopReplayInput, type CoopReplayResult, replayCoopLog } from '../coop/replay-log';

// Who replays a lost group run to pay it (load test, 2026-12-14): on the main thread, a long run's replay froze every
// player for seconds, and the requests caught in a transaction kept their database connections until the pool ran dry.
// In production it runs in a thread of its own started from the referee bundle in its replay mode (never in a referee
// thread: its live runs would freeze and the hang watch would stop it), one run at a time. A replay that takes too long
// or a thread that fails rejects, and the thread is replaced for the next: recover() tries the run again later.

/** Replays lost runs. */
export interface CoopReplayer {
  replay(input: CoopReplayInput): Promise<CoopReplayResult>;
  close(): Promise<void>;
}

/** What the replay thread is asked and answers. */
export type ReplayRequest = { id: number; input: CoopReplayInput };
export type ReplayAnswer = { id: number; result: CoopReplayResult } | { id: number; err: string };

/** Replays on the calling thread (tests, and REFEREE_WORKERS=0: everything on the main thread, as before). */
export function inlineCoopReplayer(): CoopReplayer {
  return { replay: async (input) => replayCoopLog(input), close: async () => undefined };
}

/** A replay longer than this is given up (a run of an hour of full field takes about two minutes). */
const REPLAY_TIMEOUT_MS = 300_000;

/** Replays in a thread started from `url` (the referee bundle, in its replay mode), one run at a time. */
export function threadCoopReplayer(opts: { url: URL; timeoutMs?: number }): CoopReplayer {
  const timeoutMs = opts.timeoutMs ?? REPLAY_TIMEOUT_MS;
  let worker: Worker | null = null;
  let seq = 0;
  let chain: Promise<unknown> = Promise.resolve();
  let closed = false;
  let abortCurrent: (() => void) | null = null;

  const fresh = (): Worker => {
    if (worker) return worker;
    const w = new Worker(opts.url, { workerData: { replay: true } });
    // Never what keeps the process alive at shutdown.
    w.unref();
    w.on('exit', () => {
      if (worker === w) worker = null;
    });
    worker = w;
    return w;
  };

  const one = (input: CoopReplayInput): Promise<CoopReplayResult> =>
    new Promise<CoopReplayResult>((resolve, reject) => {
      if (closed) return reject(new Error('closed'));
      const w = fresh();
      const id = ++seq;
      const done = (err: Error | null, result?: CoopReplayResult, kill = false) => {
        clearTimeout(timer);
        abortCurrent = null;
        w.off('message', onMessage);
        w.off('error', onFail);
        w.off('exit', onFail);
        if (kill) {
          if (worker === w) worker = null;
          void w.terminate();
        }
        if (err) reject(err);
        else resolve(result!);
      };
      const onMessage = (m: ReplayAnswer) => {
        if (m.id !== id) return;
        if ('err' in m) done(new Error(m.err));
        else done(null, m.result);
      };
      const onFail = () => done(new Error('thread_failed'), undefined, true);
      const timer = setTimeout(() => done(new Error('timeout'), undefined, true), timeoutMs);
      abortCurrent = () => done(new Error('closed'), undefined, true);
      w.on('message', onMessage);
      w.once('error', onFail);
      w.once('exit', onFail);
      w.postMessage({ id, input } satisfies ReplayRequest);
    });

  return {
    replay(input) {
      const next = chain.then(() => one(input));
      chain = next.catch(() => undefined);
      return next;
    },
    async close() {
      closed = true;
      abortCurrent?.();
      const w = worker;
      worker = null;
      if (w) await w.terminate();
    },
  };
}
