import { COOP_SUM_EVERY, type CoopGate, type CoopMark, type CoopRunStart, type CoopServerMessage, coopSimOptions } from '@galaxy/shared';
import { createStepTimes, type StepSummary } from './step-times';
import { type RefereeView, refereeView } from './view';
import { CoopFeed, createSim, DASH, encodeLog, MOVE, PICK_SEQ, PRESENCE, type Sim, stateHash, step, toBase64 } from '@galaxy/sim';

// One co-op run as the server plays it (multiplayer plan, phase 6). Inputs arrive from the players' sockets and are
// sealed at once, as log events, on the next tick not yet closed; the clock closes ticks at 60 Hz whatever the
// players do, so a slow or hidden player never holds the others. Each closed tick steps the referee (the same
// simulation, fed the same events), which decides how the run ends; the sockets get the sealed events in batches with
// the tick they close up to (and a heartbeat every few ticks). A player without a socket for a while, while others
// play, is sealed «away» (intangible) and «back» when it returns; «left» is for good; a player whose last socket
// closes stops moving at once. With nobody connected the clock waits (a shared outage or a slow start never costs the
// run); nobody for long, and everyone is sealed «left» and the run ends. The start (2026-11-17) waits for every
// player's socket, at most a while, then counts down, and every socket hears who is in and when it starts.

export const TICK_MS = 1000 / 60;
const BEAT_TICKS = 3;
/** At most this many ticks closed per pump: a stalled server catches up over a few pumps instead of all at once. */
const MAX_TICKS_PER_PUMP = 30;
export const AWAY_AFTER_MS = 10_000;
export const ALL_GONE_MS = 120_000;
/** The least time between two quick marks of one player (phase 6c): a held key never floods the group. */
export const MARK_GAP_MS = 700;
/** The referee's hashes kept to compare a client's against (40 s: a client further behind is not compared). */
const SUMS_KEPT = 8;
/** How many times a client whose world differs is told to rebuild it (one that keeps differing never loops). */
export const MAX_RESYNCS = 2;
/**
 * Inactive (the `coop_idle` flag, phase 6c): standing in play this long at least (60 s) without moving for this share
 * of it. Only a mark for the admin: the pay is the same.
 */
export const IDLE_MIN_TICKS = 3600;
const IDLE_SHARE = 0.8;
const OPEN = 1;

/**
 * The start of a run (2026-11-17, the owner: the loading screen must really hide the start): the clock waits until every
 * player's socket is in, at most `waitMs` (then it starts with whoever is there; the missing one is away from the first
 * tick), and counts `countdownMs` down so everyone sees the same 3-2-1 over their arena.
 */
export interface StartGate {
  waitMs: number;
  countdownMs: number;
}
export const START_GATE: StartGate = { waitMs: 10_000, countdownMs: 3_000 };

export interface PlaySocket {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface CoopSlot {
  accountId: string;
  username: string;
  /** Its own row in galaxy.runs. */
  runRowId: string;
}

/** The run as every player gets it, but its own place. */
export type CoopRunBase = Omit<CoopRunStart, 'slot'>;

/** What the referee saw of a player who left before the end: when, and the group's loot up to then. */
export interface Gone {
  tick: number;
  kills: number;
  level: number;
  /** The group's Cores until then (those killed after it went are not its own). */
  bossKills: number;
  loot: { coins: number; dust: number; components: number }[];
}

/** A run's sealed log and the tick it closes up to: what is saved every few seconds. */
export interface RunSnapshot {
  log: Uint8Array;
  closed: number;
}

/** Everything a run's end hands to its pay (scaling step 4a: plain data, it may come from a worker thread). */
export interface RunEnding extends RunSnapshot {
  view: RefereeView;
  gone: (Gone | null)[];
  /** Who left the run for good before it ended, as the referee saw it (scaling step 4a minors). */
  left: boolean[];
  playersByLayer: number[];
  idle: boolean[];
  cpu: StepSummary;
}

const PRESENCE_UP = 0;
const PRESENCE_AWAY = 1;
const PRESENCE_LEFT = 2;

export class CoopRun {
  readonly events: number[] = [];
  closed = 0;
  ended = false;
  readonly referee: Sim;
  /** Players the run counted at the start of each layer (index = layer − 1): the loot's factor by layer. */
  readonly playersByLayer: number[] = [];
  /** Players who left before the end, as they were when they went. */
  readonly gone: (Gone | null)[];
  private readonly feed: CoopFeed;
  private pending: number[] = [];
  private sent = 0;
  private sentTo = 0;
  private readonly sockets: Set<PlaySocket>[];
  /** Staff watching the run live (phase 7): they get what the players get, send nothing and never count as present. */
  private readonly watchers = new Set<PlaySocket>();
  /** Each player's movement in effect after the closed ticks (a new input is sealed only if it differs). */
  private readonly move: [number, number, number][];
  private readonly presence: number[];
  private readonly offlineSince: (number | null)[];
  private readonly markedAt: number[] = [];
  /** The referee's world hash every COOP_SUM_EVERY ticks (the last few), to check the clients' (phase 6c). */
  private readonly sums = new Map<number, string>();
  /** Each player's last compared tick, and how many times it was told to rebuild. */
  private readonly summed: number[];
  private readonly resyncs: number[];
  /** Each player's ticks up and connected, and those of them without moving. */
  private readonly upTicks: number[];
  private readonly stillTicks: number[];
  private lastLayer = 0;
  /** When the clock stopped because nobody was connected (null: running). */
  private pausedSince: number | null = null;
  /** Everyone was gone too long: the clock runs again to close their leaving. */
  private abandoning = false;
  /** The clock's origin, moved forward by every pause. */
  private origin: number;
  /** When the first tick is due, once the start gate opened (null: it still waits for players). */
  private startAt: number | null = null;
  /** What each step of the referee costs (2026-11-16): logged when the run ends (`coop_cpu`). */
  private readonly stepTimes = createStepTimes();

  constructor(
    readonly id: string,
    readonly roomId: string,
    readonly base: CoopRunBase,
    readonly slots: CoopSlot[],
    readonly t0: number,
    private readonly gate: StartGate = START_GATE,
  ) {
    const n = slots.length;
    this.referee = createSim(coopSimOptions(base, false));
    this.feed = new CoopFeed(n);
    this.gone = slots.map(() => null);
    this.sockets = slots.map(() => new Set());
    this.move = slots.map(() => [0, 0, -1]);
    this.presence = slots.map(() => PRESENCE_UP);
    // Nobody is connected yet: the grace starts now.
    this.offlineSince = slots.map(() => t0);
    this.summed = slots.map(() => 0);
    this.resyncs = slots.map(() => 0);
    this.upTicks = slots.map(() => 0);
    this.stillTicks = slots.map(() => 0);
    this.origin = t0;
    this.noteLayer();
  }

  /** What the referee's steps have cost so far (mean, p50, p99, max, share of a core). */
  cpu(): StepSummary {
    return this.stepTimes.summary();
  }

  slotOf(accountId: string): number {
    return this.slots.findIndex((s) => s.accountId === accountId);
  }

  /**
   * A player's socket opens (or opens again): it gets the run, the log so far, the tick closed and the start; «back» if
   * away. Before the start everyone hears who is in now.
   */
  attach(slot: number, socket: PlaySocket, now = Date.now()): void {
    this.sockets[slot]!.add(socket);
    this.offlineSince[slot] = null;
    if (this.presence[slot] === PRESENCE_AWAY) this.seal(slot, PRESENCE, PRESENCE_UP, 0, 0);
    socket.send(JSON.stringify(this.hello(slot, now)));
    // Until the first tick everyone hears who is in, the countdown included (review: a late one joining in it).
    if (this.closed === 0) this.tellGate(now);
  }

  /** The run so far, as a socket needs it to start: the start (with the slot it plays or looks at), the log, the tick. */
  private hello(slot: number, now: number): CoopServerMessage {
    return { t: 'hello', start: { ...this.base, slot }, log: toBase64(encodeLog({ probes: this.slots.length, events: this.events })), to: this.closed, gate: this.gateNow(now) };
  }

  /** Who is in, and how long until the first tick (null: still waiting for players). */
  private gateNow(now: number): CoopGate {
    return { connected: this.slots.map((_, slot) => this.hasSocket(slot)), startsIn: this.startAt === null ? null : Math.round(this.startAt - now) };
  }

  private tellGate(now: number): void {
    this.broadcast({ t: 'gate', ...this.gateNow(now) });
  }

  /** How many players have the run open now (the admin's server load). */
  connectedCount(): number {
    return this.sockets.filter((set) => set.size > 0).length;
  }

  /** A staff socket watching live (phase 7): the run so far, as if from the first slot, then every frame. */
  watch(socket: PlaySocket, now = Date.now()): void {
    this.watchers.add(socket);
    socket.send(JSON.stringify(this.hello(0, now)));
  }

  unwatch(socket: PlaySocket): void {
    this.watchers.delete(socket);
  }

  /** Only the watchers hear it (the end of the run, whose results go to each player on their own). */
  tellWatchers(msg: CoopServerMessage): void {
    const data = JSON.stringify(msg);
    for (const s of this.watchers) if (s.readyState === OPEN) s.send(data);
  }

  detach(slot: number, socket: PlaySocket, now: number): void {
    const set = this.sockets[slot]!;
    set.delete(socket);
    if (set.size > 0) return;
    if (this.offlineSince[slot] === null) this.offlineSince[slot] = now;
    // Its last socket closed: the probe stops where it is (it may be gone for a while).
    this.input(slot, 0, 0, -1);
    if (this.closed === 0) this.tellGate(now);
  }

  /** A player's movement and aim: sealed only when it changes what is in effect. */
  input(slot: number, mx: number, my: number, aim: number): void {
    if (this.ended || this.presence[slot] === PRESENCE_LEFT) return;
    const m = this.move[slot]!;
    if (m[0] === mx && m[1] === my && m[2] === aim) {
      // Back to what is in effect: a change sealed earlier on this same open tick is withdrawn.
      this.withdraw(slot, MOVE);
      return;
    }
    this.withdraw(slot, MOVE);
    this.pending.push(this.closed + 1, slot, MOVE, mx, my, aim);
  }

  /** A card picked on the offer the player saw (the referee ignores it if that offer is gone). */
  pick(slot: number, index: number, seq: number): void {
    // Nothing to pick before the first tick (the countdown).
    if (this.ended || this.closed === 0 || this.presence[slot] === PRESENCE_LEFT) return;
    this.withdraw(slot, PICK_SEQ);
    this.pending.push(this.closed + 1, slot, PICK_SEQ, index, seq, 0);
  }

  /**
   * A dash asked for (SIM 1.12.0), with the pointer's angle: sealed on the next tick, one per tick (a second one on the
   * same open tick replaces it). The referee decides whether it can (a charge, past the pause, standing).
   */
  dash(slot: number, angle: number): void {
    // A dash pressed during the countdown is dropped (review: it fired on tick 1 and spent a charge).
    if (this.ended || this.closed === 0 || this.presence[slot] === PRESENCE_LEFT) return;
    this.withdraw(slot, DASH);
    this.pending.push(this.closed + 1, slot, DASH, angle, 0, 0);
  }

  /** Whether the player in `slot` still has a play socket open (who went has their result told elsewhere). */
  hasSocket(slot: number): boolean {
    return (this.sockets[slot]?.size ?? 0) > 0;
  }

  /** A quick mark (phase 6c): passed on to everyone at once, outside the sealed log (the world never sees it). */
  mark(slot: number, kind: CoopMark, x: number, y: number, now: number): void {
    if (this.ended || this.presence[slot] === PRESENCE_LEFT) return;
    if (now - (this.markedAt[slot] ?? -Infinity) < MARK_GAP_MS) return;
    this.markedAt[slot] = now;
    this.broadcast({ t: 'mark', slot, kind, x, y });
  }

  /** The player leaves the run for good (Abandonar, or out of the room). */
  leave(slot: number): void {
    if (this.ended || this.presence[slot] === PRESENCE_LEFT) return;
    this.seal(slot, PRESENCE, PRESENCE_LEFT, 0, 0);
    // Everyone has gone: the clock runs (even with nobody connected) to close it, and the run ends.
    if (this.presence.every((x) => x === PRESENCE_LEFT)) this.abandoning = true;
  }

  private seal(slot: number, kind: number, a: number, b: number, c: number): void {
    if (kind === PRESENCE) this.presence[slot] = a;
    this.pending.push(this.closed + 1, slot, kind, a, b, c);
  }

  private withdraw(slot: number, kind: number): void {
    for (let i = this.pending.length - 6; i >= 0; i -= 6) {
      if (this.pending[i + 1] === slot && this.pending[i + 2] === kind) {
        this.pending.splice(i, 6);
        return;
      }
    }
  }

  private noteLayer(): void {
    const sim = this.referee;
    if (sim.layer !== this.lastLayer) {
      this.lastLayer = sim.layer;
      this.playersByLayer[sim.layer - 1] = sim.players;
    }
  }

  /** Who stood in play this tick, and who of them did not move. */
  private noteStill(): void {
    for (let slot = 0; slot < this.slots.length; slot++) {
      if (this.presence[slot] !== PRESENCE_UP || this.referee.probes[slot]?.life !== 'up') continue;
      this.upTicks[slot]!++;
      const [mx, my] = this.move[slot]!;
      if (mx === 0 && my === 0) this.stillTicks[slot]!++;
    }
  }

  /** Whether a player spent most of the run in play without moving (the `coop_idle` flag). */
  idle(slot: number): boolean {
    const up = this.upTicks[slot] ?? 0;
    return up >= IDLE_MIN_TICKS && (this.stillTicks[slot] ?? 0) >= up * IDLE_SHARE;
  }

  /** Away after a while without a socket (only called while someone else plays). */
  private watchPresence(now: number): void {
    for (let slot = 0; slot < this.slots.length; slot++) {
      if (this.presence[slot] !== PRESENCE_UP) continue;
      const since = this.offlineSince[slot] ?? null;
      if (since !== null && now - since >= AWAY_AFTER_MS) this.seal(slot, PRESENCE, PRESENCE_AWAY, 0, 0);
    }
  }

  private online(): boolean {
    return this.sockets.some((set) => set.size > 0);
  }

  /**
   * The clock with nobody connected (once the run started): it waits; after ALL_GONE_MS everyone leaves and it runs
   * again to close that. Returns false while it waits.
   */
  private clockRuns(now: number): boolean {
    if (this.abandoning || now < this.origin) return true;
    if (this.online()) {
      if (this.pausedSince !== null) {
        this.origin += now - this.pausedSince;
        this.pausedSince = null;
      }
      return true;
    }
    this.pausedSince ??= now;
    if (now - this.pausedSince < ALL_GONE_MS) return false;
    this.origin += now - this.pausedSince;
    this.pausedSince = null;
    this.abandoning = true;
    for (let slot = 0; slot < this.slots.length; slot++) this.leave(slot);
    return true;
  }

  /**
   * The start gate (2026-11-17): it opens when every player still in has a socket, or when the wait is over with someone
   * in; then the first tick is `countdownMs` away. Everyone gone before the start closes it at once; nobody at all for
   * ALL_GONE_MS, and everyone leaves. Returns false while it waits.
   */
  private opened(now: number): boolean {
    if (this.startAt !== null) return true;
    if (this.abandoning) return this.begin(now, 0);
    const missing = this.slots.some((_, slot) => this.presence[slot] !== PRESENCE_LEFT && !this.hasSocket(slot));
    if (this.online() && (!missing || now - this.t0 >= this.gate.waitMs)) return this.begin(now, this.gate.countdownMs);
    if (!this.online() && now - this.t0 >= ALL_GONE_MS) {
      for (let slot = 0; slot < this.slots.length; slot++) this.leave(slot);
      this.abandoning = true;
      return this.begin(now, 0);
    }
    return false;
  }

  private begin(now: number, countdown: number): true {
    this.startAt = now + countdown;
    this.origin = this.startAt;
    this.tellGate(now);
    return true;
  }

  /**
   * Closes every tick the clock has reached (up to a few per call), steps the referee through them and sends what was
   * sealed. Returns true when the run ended in this call.
   */
  pump(now: number): boolean {
    if (this.ended) return false;
    if (!this.opened(now)) return false;
    if (!this.clockRuns(now)) return false;
    // Nobody is away before the first tick (the countdown is everyone's).
    if (!this.abandoning && now >= this.origin) this.watchPresence(now);
    const target = Math.min(Math.floor((now - this.origin) / TICK_MS), this.closed + MAX_TICKS_PER_PUMP);
    const sim = this.referee;
    while (this.closed < target && !this.ended) {
      const tick = this.closed + 1;
      // What was sealed on this tick, in arrival order; later inputs go to the next one.
      const sealed = this.pending;
      this.pending = [];
      for (const e of sealed) this.events.push(e);
      for (let i = 0; i + 5 < sealed.length; i += 6) if (sealed[i + 2] === MOVE) this.move[sealed[i + 1]!] = [sealed[i + 3]!, sealed[i + 4]!, sealed[i + 5]!];
      this.feed.push(sealed);
      this.closed = tick;
      const t0 = performance.now();
      step(sim, this.feed.inputsFor(tick));
      this.stepTimes.record(performance.now() - t0);
      for (const e of sim.events) {
        if (e.t === 'presence' && e.life === 'left') {
          const p = sim.probes[e.probe]!;
          this.gone[e.probe] = { tick: sim.tick, kills: p.kills, level: p.level, bossKills: sim.bossKills, loot: sim.loot.map((l) => ({ ...l })) };
        }
      }
      this.noteLayer();
      this.noteStill();
      if (sim.tick % COOP_SUM_EVERY === 0) {
        this.sums.set(sim.tick, stateHash(sim));
        this.sums.delete(sim.tick - SUMS_KEPT * COOP_SUM_EVERY);
      }
      if (sim.status === 'dead' || sim.status === 'extracted') this.ended = true;
    }
    if (this.events.length > this.sent || this.closed - this.sentTo >= BEAT_TICKS || this.ended) this.flush();
    return this.ended;
  }

  private flush(): void {
    const msg: CoopServerMessage = { t: 'f', to: this.closed, ev: this.events.slice(this.sent) };
    this.sent = this.events.length;
    this.sentTo = this.closed;
    this.broadcast(msg);
  }

  broadcast(msg: CoopServerMessage): void {
    const data = JSON.stringify(msg);
    for (const set of this.sockets) for (const s of set) if (s.readyState === OPEN) s.send(data);
    for (const s of this.watchers) if (s.readyState === OPEN) s.send(data);
  }

  sendTo(slot: number, msg: CoopServerMessage): void {
    const data = JSON.stringify(msg);
    for (const s of this.sockets[slot]!) if (s.readyState === OPEN) s.send(data);
  }

  closeAll(code: number, reason: string): void {
    for (const set of this.sockets) for (const s of set) s.close(code, reason);
    for (const s of this.watchers) s.close(code, reason);
  }

  /** The log and the tick closed now, to save. */
  snapshot(): RunSnapshot {
    return { log: this.log(), closed: this.closed };
  }

  /** What the pay needs once the run ended: the referee's view, who left, the players per layer, who idled, the cost. */
  ending(): RunEnding {
    return {
      ...this.snapshot(),
      view: refereeView(this.referee),
      gone: this.gone.map((g) => (g ? { ...g, loot: g.loot.map((l) => ({ ...l })) } : null)),
      left: this.slots.map((_, i) => this.hasLeft(i)),
      playersByLayer: [...this.playersByLayer],
      idle: this.slots.map((_, i) => this.idle(i)),
      cpu: this.cpu(),
    };
  }

  /** The sealed log so far (log v2 when it has picks or presence), to save. */
  log(): Uint8Array {
    return encodeLog({ probes: this.slots.length, events: this.events });
  }

  /**
   * A client's world hash at a tick (phase 6c) against the referee's: 'ok', 'desync' (it is told to rebuild, at most
   * MAX_RESYNCS times) or 'unknown' (a tick off the interval, not closed, forgotten, or already compared).
   */
  sum(slot: number, tick: number, hash: string): 'ok' | 'desync' | 'unknown' {
    const mine = this.sums.get(tick);
    if (mine === undefined || tick <= this.summed[slot]!) return 'unknown';
    this.summed[slot] = tick;
    if (mine === hash) return 'ok';
    if (this.resyncs[slot]! < MAX_RESYNCS) {
      this.resyncs[slot]!++;
      this.sendTo(slot, { t: 'desync', tick });
    }
    return 'desync';
  }

  /** Whether a player left the run for good. */
  hasLeft(slot: number): boolean {
    return this.presence[slot] === PRESENCE_LEFT;
  }
}
