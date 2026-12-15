import { CoopRun, type PlaySocket, type RunSnapshot } from '../coop/relay';
import type { RefereeIn, RefereeOut, RunInit } from './protocol';

// The referee thread's side (scaling step 4a, spec «Árbitros en hilos»): the same CoopRun as on the main thread, fed
// the messages its sockets got there, with sockets that only note what they send. A turn (a batch in, or a clock tick)
// leaves one batch out, so a frame and the end that follows it keep their order. A run that throws is dropped alone.

/** How often each run's referee cost is told (its p99 sorts the last minute of steps). */
export const STATS_EVERY_MS = 1000;
const CLOCK_MS = 16;
const OPEN = 1;
const CLOSED = 3;

interface Hosted {
  run: CoopRun;
  socks: Map<number, ProxySocket>;
}

/** A main-thread socket by its number: what is sent to it joins the turn's batch (not `Proxy`: that is a global). */
class ProxySocket implements PlaySocket {
  readyState = OPEN;
  constructor(
    private readonly sock: number,
    private readonly emit: (sock: number, data: string) => void,
  ) {}

  send(data: string): void {
    this.emit(this.sock, data);
  }

  close(): void {
    // Closing is the main thread's: it holds the real socket.
  }
}

export class RefereeHost {
  private readonly runs = new Map<string, Hosted>();
  private outbox: RefereeOut[] = [];
  private readonly emit = (sock: number, data: string): void => {
    const last = this.outbox[this.outbox.length - 1];
    // A broadcast stringifies once: the same text to several sockets travels once.
    if (last?.t === 'send' && last.data === data) last.socks.push(sock);
    else this.outbox.push({ t: 'send', socks: [sock], data });
  };
  private clock: NodeJS.Timeout | null = null;
  private statsAt: number | null = null;

  /** `manual`: only `pump` messages move the clock (tests); otherwise a 16 ms clock does. */
  constructor(
    private readonly post: (batch: RefereeOut[]) => void,
    private readonly opts: { manual?: boolean } = {},
  ) {}

  /** One batch from the main thread, in order; whatever it makes leaves in one batch. */
  handle(batch: RefereeIn[]): void {
    for (const m of batch) {
      // Nothing one message does may stop the thread (its other runs would go with it).
      try {
        if (m.t === 'pump') this.step(m.now);
        else this.apply(m);
      } catch {
        // A message nobody understands: dropped.
      }
    }
    this.flush();
  }

  /** The clock's turn: every run advances to `now`. */
  tick(now: number): void {
    this.step(now);
    this.flush();
  }

  stop(): void {
    if (this.clock) clearInterval(this.clock);
    this.clock = null;
  }

  private apply(m: Exclude<RefereeIn, { t: 'pump' }>): void {
    if (m.t === 'start') return this.start(m.run);
    const hosted = this.runs.get(m.run);
    if (m.t === 'snapshot') {
      this.outbox.push({ t: 'snapshot', id: m.id, snap: hosted ? this.snapOf(hosted.run) : null });
      // On shutdown the log just taken is the last: the run stops here, so nobody sees play the next start won't pay.
      if (m.stop && hosted) this.runs.delete(m.run);
      return;
    }
    if (!hosted) return;
    const { run, socks } = hosted;
    try {
      switch (m.t) {
        case 'attach': {
          const proxy = new ProxySocket(m.sock, this.emit);
          socks.set(m.sock, proxy);
          run.attach(m.slot, proxy, m.now);
          return;
        }
        case 'detach':
        case 'unwatch': {
          const proxy = socks.get(m.sock);
          if (!proxy) return;
          socks.delete(m.sock);
          proxy.readyState = CLOSED;
          if (m.t === 'detach') run.detach(m.slot, proxy, m.now);
          else run.unwatch(proxy);
          return;
        }
        case 'watch': {
          const proxy = new ProxySocket(m.sock, this.emit);
          socks.set(m.sock, proxy);
          run.watch(proxy, m.now);
          return;
        }
        case 'leave':
          run.leave(m.slot);
          return;
        case 'forget':
          this.runs.delete(m.run);
          return;
        case 'msg':
          return this.play(m.run, run, m.slot, m.m, m.now);
      }
    } catch (err) {
      this.drop(m.run, run, err);
    }
  }

  private play(id: string, run: CoopRun, slot: number, msg: Extract<RefereeIn, { t: 'msg' }>['m'], now: number): void {
    if (msg.t === 'in') run.input(slot, msg.mx, msg.my, msg.aim);
    else if (msg.t === 'pick') run.pick(slot, msg.i, msg.seq);
    else if (msg.t === 'dash') run.dash(slot, msg.a);
    else if (msg.t === 'mark') run.mark(slot, msg.kind, msg.x, msg.y, now);
    else if (msg.t === 'sum' && run.sum(slot, msg.tick, msg.h) === 'desync') this.outbox.push({ t: 'desync', run: id, slot, tick: msg.tick });
  }

  private start(init: RunInit): void {
    let run: CoopRun;
    try {
      run = new CoopRun(init.id, init.roomId, init.base, init.slots, init.t0, init.gate);
    } catch (err) {
      // A run that cannot start (content changed under a loadout): out alone, with no log to keep.
      this.outbox.push({ t: 'dropped', run: init.id, snap: null, err: (err as Error)?.name ?? 'Error' });
      return;
    }
    this.runs.set(init.id, { run, socks: new Map() });
    if (!this.opts.manual && !this.clock) this.clock = setInterval(() => this.tick(Date.now()), CLOCK_MS);
  }

  private step(now: number): void {
    for (const [id, { run }] of this.runs) {
      let ended: boolean;
      try {
        ended = run.pump(now);
      } catch (err) {
        this.drop(id, run, err);
        continue;
      }
      if (!ended) continue;
      this.runs.delete(id);
      try {
        this.outbox.push({ t: 'end', run: id, ending: run.ending() });
      } catch (err) {
        this.drop(id, run, err);
      }
    }
    this.stats(now);
    if (this.runs.size === 0) this.stop();
  }

  private stats(now: number): void {
    if (this.statsAt === null) this.statsAt = now;
    if (now - this.statsAt < STATS_EVERY_MS) return;
    this.statsAt = now;
    const runs = [...this.runs].map(([id, { run }]) => {
      const cpu = run.cpu();
      return { run: id, coreShare: cpu.coreShare, p99: cpu.p99 };
    });
    if (runs.length > 0) this.outbox.push({ t: 'stats', runs });
  }

  private drop(id: string, run: CoopRun, err: unknown): void {
    this.runs.delete(id);
    run.ended = true;
    this.outbox.push({ t: 'dropped', run: id, snap: this.snapOf(run), err: (err as Error)?.name ?? 'Error' });
  }

  private snapOf(run: CoopRun): RunSnapshot | null {
    try {
      return run.snapshot();
    } catch {
      return null;
    }
  }

  private flush(): void {
    if (this.outbox.length === 0) return;
    const batch = this.outbox;
    this.outbox = [];
    this.post(batch);
  }
}
