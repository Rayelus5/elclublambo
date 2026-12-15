// The waiting room's queue (scaling spec, step 3), kept in this process's memory behind an interface so a shared
// store can replace it if the game ever runs more than one process. Order: the whole VIP lane before the normal one,
// then by arrival time (from the signed ticket, so a new process after a deploy rebuilds the same order), then by id.
// The order is kept until the queue changes (2026-12-15): a connection or a 5 s round no longer sorts the whole queue.
import type { Lane, Ticket } from './pass';

/** A signal older than this no longer counts as inside. */
export const SEEN_MS = 120_000;
/** A queued account without a queue socket keeps its place this long. */
export const DETACHED_MS = 60_000;
/** A turn not claimed within this is lost, and its place freed. */
export const TURN_MS = 60_000;
/** perMinute averages the turns claimed in this window. */
const RATE_WINDOW_MS = 600_000;

export interface QueuePosition {
  /** 1 is next. */
  position: number;
  lane: Lane;
}

/** Who is inside and who waits. Every time is in ms. */
export interface AdmissionStore {
  /** A signal from someone with a pass. */
  seen(accountId: string, at: number): void;
  /** Accounts seen in the last 2 min plus unclaimed turns. */
  inside(): number;
  /** Whether this account has given a signal recently (it is already counted inside). */
  present(accountId: string): boolean;
  /** Adds an account to the queue, or refreshes it keeping the oldest arrival. An account holding a turn stays out. */
  enqueue(t: Ticket, at: number): void;
  /** Where this account waits in this process, or null. */
  placeOf(accountId: string): { lane: Lane; arrivedAt: number } | null;
  /** A queue socket opened: returns its place's generation (null without a place), to give back when it closes. */
  connected(accountId: string, at: number): number | null;
  /** A queue socket closed; one of an older place (its generation) no longer counts off the new one. */
  disconnected(accountId: string, gen: number | null, at: number): void;
  /** Logout: the account's place, turn and seat inside are freed at once. */
  forget(accountId: string): void;
  queued(): { vip: number; normal: number };
  /** How many wait, without counting by lane. */
  waiting(): number;
  position(accountId: string): QueuePosition | null;
  /** Every queued account's position, computed once. */
  positions(): Map<string, QueuePosition>;
  /** Drops stale signals, places and turns, then gives a turn to the first `room` queued; returns their ids. */
  tick(at: number, room: number): string[];
  admitted(accountId: string): boolean;
  /** Consumes the account's turn and counts a signal; the lane it waited in, or null without a turn. */
  claim(accountId: string, at: number): Lane | null;
  /** Turns claimed per minute over the last 10 min. */
  perMinute(at: number): number;
}

interface Place {
  /** Unique per place: a place made again after its account left the queue gets a new one. */
  gen: number;
  lane: Lane;
  arrivedAt: number;
  sockets: number;
  /** When it last had no socket (refreshed by each request that queues it again); null while a socket is open. */
  detachedSince: number | null;
}

/** The in-process store. */
export class MemoryAdmissionStore implements AdmissionStore {
  private readonly seenAt = new Map<string, number>();
  private readonly queue = new Map<string, Place>();
  private readonly turns = new Map<string, { lane: Lane; at: number }>();
  private claims: number[] = [];
  private gens = 0;
  /** The queue in order, kept until it changes. */
  private order: [string, Place][] | null = null;
  private orderMap: Map<string, QueuePosition> | null = null;

  private changed(): void {
    this.order = null;
    this.orderMap = null;
  }

  seen(accountId: string, at: number): void {
    this.seenAt.set(accountId, at);
  }

  inside(): number {
    let n = this.seenAt.size;
    for (const id of this.turns.keys()) if (!this.seenAt.has(id)) n++;
    return n;
  }

  present(accountId: string): boolean {
    return this.seenAt.has(accountId);
  }

  enqueue(t: Ticket, at: number): void {
    // A turn already left the queue: a request that queues it again (a socket upgrade, which cannot claim) must not
    // put it back in line while it is counted inside.
    if (this.turns.has(t.accountId)) return;
    const place = this.queue.get(t.accountId);
    if (!place) {
      this.queue.set(t.accountId, { gen: ++this.gens, lane: t.lane, arrivedAt: t.arrivedAt, sockets: 0, detachedSince: at });
      this.changed();
      return;
    }
    if (t.arrivedAt < place.arrivedAt || (t.lane === 'vip' && place.lane !== 'vip')) this.changed();
    place.arrivedAt = Math.min(place.arrivedAt, t.arrivedAt);
    if (t.lane === 'vip') place.lane = 'vip';
    if (place.sockets === 0) place.detachedSince = at;
  }

  placeOf(accountId: string): { lane: Lane; arrivedAt: number } | null {
    const place = this.queue.get(accountId);
    return place ? { lane: place.lane, arrivedAt: place.arrivedAt } : null;
  }

  connected(accountId: string, _at: number): number | null {
    const place = this.queue.get(accountId);
    if (!place) return null;
    place.sockets++;
    place.detachedSince = null;
    return place.gen;
  }

  disconnected(accountId: string, gen: number | null, at: number): void {
    const place = this.queue.get(accountId);
    if (!place || place.gen !== gen || place.sockets === 0) return;
    place.sockets--;
    if (place.sockets === 0) place.detachedSince = at;
  }

  forget(accountId: string): void {
    if (this.queue.delete(accountId)) this.changed();
    this.turns.delete(accountId);
    this.seenAt.delete(accountId);
  }

  queued(): { vip: number; normal: number } {
    let vip = 0;
    for (const p of this.queue.values()) if (p.lane === 'vip') vip++;
    return { vip, normal: this.queue.size - vip };
  }

  waiting(): number {
    return this.queue.size;
  }

  private ordered(): [string, Place][] {
    this.order ??= [...this.queue.entries()].sort(
      ([a, p], [b, q]) =>
        (p.lane === q.lane ? 0 : p.lane === 'vip' ? -1 : 1) || p.arrivedAt - q.arrivedAt || (a < b ? -1 : a > b ? 1 : 0),
    );
    return this.order;
  }

  positions(): Map<string, QueuePosition> {
    this.orderMap ??= new Map(this.ordered().map(([id, p], i) => [id, { position: i + 1, lane: p.lane }]));
    return this.orderMap;
  }

  position(accountId: string): QueuePosition | null {
    if (!this.queue.has(accountId)) return null;
    return this.positions().get(accountId) ?? null;
  }

  tick(at: number, room: number): string[] {
    for (const [id, seen] of this.seenAt) if (at - seen > SEEN_MS) this.seenAt.delete(id);
    for (const [id, p] of this.queue) {
      if (p.detachedSince !== null && at - p.detachedSince > DETACHED_MS) {
        this.queue.delete(id);
        this.changed();
      }
    }
    for (const [id, turn] of this.turns) if (at - turn.at > TURN_MS) this.turns.delete(id);
    if (room <= 0 || this.queue.size === 0) return [];
    const picked = this.ordered().slice(0, room);
    for (const [id, p] of picked) {
      this.queue.delete(id);
      this.turns.set(id, { lane: p.lane, at });
    }
    if (picked.length > 0) this.changed();
    return picked.map(([id]) => id);
  }

  admitted(accountId: string): boolean {
    return this.turns.has(accountId);
  }

  claim(accountId: string, at: number): Lane | null {
    const turn = this.turns.get(accountId);
    if (!turn) return null;
    this.turns.delete(accountId);
    this.seenAt.set(accountId, at);
    this.claims.push(at);
    return turn.lane;
  }

  perMinute(at: number): number {
    this.claims = this.claims.filter((c) => at - c <= RATE_WINDOW_MS);
    return this.claims.length / (RATE_WINDOW_MS / 60_000);
  }
}
