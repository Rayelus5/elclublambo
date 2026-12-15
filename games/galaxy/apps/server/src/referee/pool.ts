import { Worker } from 'node:worker_threads';
import type { PlaySocket, RunEnding, RunSnapshot } from '../coop/relay';
import type { RefereeIn, RefereeOut, RunInit } from './protocol';
import { type RefereeLink, RemoteRun } from './remote-run';

// The referee threads (scaling step 4a, spec «Árbitros en hilos»): each group run plays in the thread with the fewest
// runs. Messages to a thread leave in one batch per turn of the loop; what a thread sends comes back the same way and
// goes out on the real sockets, held here. A thread that dies takes its runs with it: they are dropped (recover() pays
// them from their last saved log) and the thread is started again, at once if it had started well, and ever more slowly
// if it dies before saying it is ready (a broken bundle must not burn the cores). A thread with runs that says nothing
// for a while is hung (a referee caught in a loop): it is stopped, which drops its runs the same way. A message that
// cannot cross to a thread (not plain data) drops only its own run (scaling step 4a minors, 2026-12-15).

/** How many referee threads: REFEREE_WORKERS, or the cores but two (at least one); 0 keeps them on the main thread. */
export function refereeWorkers(env: string | undefined, cores: number): number {
  const fallback = Math.max(1, cores - 2);
  if (env === undefined || env.trim() === '') return fallback;
  const n = Number(env);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

/** dist/referee-worker.js, next to the bundle that starts it. */
export const REFEREE_WORKER_URL = () => new URL('./referee-worker.js', import.meta.url);

const SNAPSHOT_TIMEOUT_MS = 2000;
/** A thread with runs that says nothing for this long is hung (it tells its runs' numbers every second). */
const HANG_MS = 10_000;
const BACKOFF_FIRST_MS = 1000;
const BACKOFF_MAX_MS = 60_000;
const OPEN = 1;

/** What the co-op service hears of a run in a thread. */
export interface RunHandlers {
  ended(e: RunEnding): void;
  /**
   * A run that failed: its log if it could be read (null when its thread died) and its own error's name (null when its
   * thread died: the pool already logged that once, with the thread's error).
   */
  dropped(s: RunSnapshot | null, err: string | null): void;
  desync(slot: number, tick: number): void;
}

export interface RefereePoolOptions {
  size: number;
  url: URL;
  /** Only `tick()` moves the threads' clocks (tests; no hang watch then). */
  manual?: boolean;
  /** How long a thread with runs may say nothing before it is taken as hung. */
  hangMs?: number;
  log?: { error: (obj: object, msg: string) => void };
}

interface Thread {
  /** null while it waits to start again. */
  worker: Worker | null;
  queue: RefereeIn[];
  runs: Set<string>;
  /** It said it started. */
  ready: boolean;
  /** When it last said something (or was given a run while idle). */
  heard: number;
  /** Deaths in a row before saying it started. */
  fails: number;
  respawn: NodeJS.Timeout | null;
}

interface Hosted {
  thread: number;
  run: RemoteRun;
  h: RunHandlers;
}

export class RefereePool {
  private readonly threads: Thread[] = [];
  private readonly hosted = new Map<string, Hosted>();
  private readonly sockets = new Map<number, PlaySocket>();
  private readonly pending = new Map<number, { thread: number; resolve: (s: RunSnapshot) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  private nextSock = 1;
  private nextAsk = 1;
  private flushing = false;
  private closing = false;
  private watch: NodeJS.Timeout | null = null;
  private watchedAt = Date.now();
  private readonly link: RefereeLink = {
    post: (msg) => {
      const at = this.hosted.get(msg.run);
      if (at) this.post(at.thread, msg);
    },
    register: (socket) => {
      const sock = this.nextSock++;
      this.sockets.set(sock, socket);
      return sock;
    },
    unregister: (sock) => void this.sockets.delete(sock),
    snapshot: (run, stop) => this.snapshot(run, stop),
    release: (run) => {
      const at = this.finish(run);
      if (at) this.post(at.thread, { t: 'forget', run });
    },
  };

  constructor(private readonly opts: RefereePoolOptions) {
    for (let i = 0; i < opts.size; i++) {
      this.threads.push({ worker: null, queue: [], runs: new Set(), ready: false, heard: Date.now(), fails: 0, respawn: null });
      this.spawn(i);
    }
    if (!opts.manual) {
      this.watch = setInterval(() => this.watchdog(), this.watchEvery());
      this.watch.unref();
    }
  }

  /** Whether some thread is up to take a run (none: the service referees on the main thread). */
  up(): boolean {
    return this.threads.some((t) => t.worker !== null && t.ready);
  }

  size(): number {
    return this.threads.length;
  }

  /** The runs each thread plays now. */
  load(): number[] {
    return this.threads.map((t) => t.runs.size);
  }

  /** The thread a run plays in (-1: none). */
  workerOf(run: string): number {
    return this.hosted.get(run)?.thread ?? -1;
  }

  /** Starts a run in the running thread with the fewest runs. */
  start(init: RunInit, h: RunHandlers): RemoteRun {
    let thread = -1;
    for (let i = 0; i < this.threads.length; i++) {
      const t = this.threads[i]!;
      if (t.worker && (thread < 0 || t.runs.size < this.threads[thread]!.runs.size)) thread = i;
    }
    if (thread < 0) throw new Error('no referee thread');
    const run = new RemoteRun(init.id, init.roomId, init.slots, this.link);
    this.hosted.set(init.id, { thread, run, h });
    const t = this.threads[thread]!;
    // An idle thread's silence was fine: the hang watch counts from now.
    if (t.runs.size === 0) t.heard = Date.now();
    t.runs.add(init.id);
    this.post(thread, { t: 'start', run: init });
    return run;
  }

  /** The manual clock's turn (tests): every thread advances to `now`. */
  tick(now: number): void {
    for (let i = 0; i < this.threads.length; i++) this.post(i, { t: 'pump', now });
  }

  /** Stops a thread as if it had crashed (tests). */
  kill(thread: number): void {
    void this.threads[thread]?.worker?.terminate();
  }

  async close(): Promise<void> {
    this.closing = true;
    if (this.watch) clearInterval(this.watch);
    for (const t of this.threads) if (t.respawn) clearTimeout(t.respawn);
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error('closed'));
      this.pending.delete(id);
    }
    await Promise.all(this.threads.map((t) => t.worker?.terminate()));
    this.hosted.clear();
    this.sockets.clear();
  }

  private spawn(i: number): void {
    const t = this.threads[i]!;
    t.respawn = null;
    const worker = new Worker(this.opts.url, { workerData: { manual: Boolean(this.opts.manual) } });
    worker.unref();
    t.worker = worker;
    t.ready = false;
    t.heard = Date.now();
    worker.on('message', (batch: RefereeOut[]) => {
      if (t.worker !== worker) return;
      t.heard = Date.now();
      this.receive(t, batch);
    });
    worker.on('error', (err) => this.crashed(i, worker, err));
    worker.on('exit', (code) => this.crashed(i, worker, new Error(`exit ${code}`)));
  }

  private crashed(i: number, worker: Worker, err: Error): void {
    const t = this.threads[i];
    // error and exit both come; only the first, and never for a thread already replaced or a pool closing.
    if (this.closing || !t || t.worker !== worker) return;
    const early = !t.ready;
    t.worker = null;
    t.ready = false;
    t.queue = [];
    t.fails = early ? t.fails + 1 : 0;
    this.opts.log?.error({ err: err.message || err.name, thread: i, runs: t.runs.size, fails: t.fails }, 'referee_thread_died');
    for (const [id, p] of this.pending) {
      if (p.thread !== i) continue;
      clearTimeout(p.timer);
      p.reject(new Error('thread died'));
      this.pending.delete(id);
    }
    for (const id of [...t.runs]) this.finish(id)?.h.dropped(null, null);
    // A thread that had started is back at once; one that dies before starting waits longer each time.
    if (!early) return this.spawn(i);
    t.respawn = setTimeout(() => this.spawn(i), Math.min(BACKOFF_MAX_MS, BACKOFF_FIRST_MS * 2 ** (t.fails - 1)));
    t.respawn.unref();
  }

  private watchEvery(): number {
    return Math.max(50, Math.round((this.opts.hangMs ?? HANG_MS) / 5));
  }

  /** Stops the threads with runs that went quiet (their runs drop with them); never right after the main thread stalled. */
  private watchdog(): void {
    const now = Date.now();
    const stalled = now - this.watchedAt > 2 * this.watchEvery();
    this.watchedAt = now;
    if (stalled) return;
    for (let i = 0; i < this.threads.length; i++) {
      const t = this.threads[i]!;
      if (!t.worker || t.runs.size === 0 || now - t.heard <= (this.opts.hangMs ?? HANG_MS)) continue;
      this.opts.log?.error({ thread: i, runs: t.runs.size, quietMs: now - t.heard }, 'referee_thread_hung');
      t.heard = now;
      void t.worker.terminate();
    }
  }

  private post(thread: number, msg: RefereeIn): void {
    if (this.closing) return;
    const t = this.threads[thread]!;
    // A thread waiting to start again has no runs: nothing for it.
    if (!t.worker) return;
    t.queue.push(msg);
    if (this.flushing) return;
    this.flushing = true;
    setImmediate(() => {
      this.flushing = false;
      for (let i = 0; i < this.threads.length; i++) {
        const t = this.threads[i]!;
        if (t.queue.length === 0 || !t.worker) continue;
        const batch = t.queue;
        t.queue = [];
        this.send(i, t.worker, batch);
      }
    });
  }

  /** One batch to a thread; if it cannot cross, each message goes alone and a run whose message fails drops alone. */
  private send(i: number, worker: Worker, batch: RefereeIn[]): void {
    try {
      worker.postMessage(batch);
      return;
    } catch {
      // Below, one by one.
    }
    for (const msg of batch) {
      try {
        worker.postMessage([msg]);
      } catch (err) {
        const name = (err as Error)?.name ?? 'Error';
        const run = msg.t === 'pump' ? null : msg.t === 'start' ? msg.run.id : msg.run;
        this.opts.log?.error({ err: name, thread: i, run, msg: msg.t }, 'referee_post_failed');
        const at = run ? this.finish(run) : null;
        if (!at || !run) continue;
        this.post(i, { t: 'forget', run });
        at.h.dropped(null, name);
      }
    }
  }

  private snapshot(run: string, stop?: boolean): Promise<RunSnapshot> {
    const at = this.hosted.get(run);
    if (!at || this.closing) return Promise.reject(new Error('not here'));
    const id = this.nextAsk++;
    return new Promise<RunSnapshot>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('snapshot timeout'));
      }, SNAPSHOT_TIMEOUT_MS);
      timer.unref();
      this.pending.set(id, { thread: at.thread, resolve, reject, timer });
      this.post(at.thread, stop ? { t: 'snapshot', id, run, stop } : { t: 'snapshot', id, run });
    });
  }

  private receive(t: Thread, batch: RefereeOut[]): void {
    for (const m of batch) {
      switch (m.t) {
        case 'ready':
          t.ready = true;
          t.fails = 0;
          break;
        case 'send':
          for (const sock of m.socks) {
            const socket = this.sockets.get(sock);
            if (socket && socket.readyState === OPEN) socket.send(m.data);
          }
          break;
        case 'snapshot': {
          const p = this.pending.get(m.id);
          if (!p) break;
          this.pending.delete(m.id);
          clearTimeout(p.timer);
          if (m.snap) p.resolve(m.snap);
          else p.reject(new Error('not here'));
          break;
        }
        case 'end': {
          const at = this.finish(m.run);
          at?.run.noteEnd(m.ending.left);
          at?.h.ended(m.ending);
          break;
        }
        case 'dropped':
          this.finish(m.run)?.h.dropped(m.snap, m.err);
          break;
        case 'desync':
          this.hosted.get(m.run)?.h.desync(m.slot, m.tick);
          break;
        case 'stats':
          for (const s of m.runs) this.hosted.get(s.run)?.run.noteStats(s.coreShare, s.p99);
          break;
      }
    }
  }

  /** A run that left its thread: out of the books, marked ended. */
  private finish(id: string): Hosted | null {
    const at = this.hosted.get(id);
    if (!at) return null;
    this.hosted.delete(id);
    this.threads[at.thread]?.runs.delete(id);
    at.run.ended = true;
    return at;
  }
}
