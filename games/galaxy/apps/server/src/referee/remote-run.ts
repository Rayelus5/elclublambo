import type { CoopMark, CoopServerMessage } from '@galaxy/shared';
import type { LiveRun } from '../coop/live-run';
import type { CoopSlot, PlaySocket, RunSnapshot } from '../coop/relay';
import type { RefereeIn } from './protocol';

// The main thread's face of a run refereed in a worker thread (scaling step 4a). The real sockets stay here: messages
// go to the thread by the socket's number, and what is sent only from here (the end, a watcher's last word, closing)
// never crosses. A client's sum is answered by the thread, through the pool's desync handler.

const OPEN = 1;

/** What a remote run needs of its pool. */
export interface RefereeLink {
  post(msg: Exclude<RefereeIn, { t: 'pump' | 'start' | 'snapshot' | 'forget' }>): void;
  register(socket: PlaySocket): number;
  unregister(sock: number): void;
  snapshot(run: string, stop?: boolean): Promise<RunSnapshot>;
  /** Takes the run out of its thread without ending it. */
  release(run: string): void;
}

export class RemoteRun implements LiveRun {
  ended = false;
  private readonly socks = new Map<PlaySocket, { sock: number; slot: number | null }>();
  private readonly left: boolean[];
  private stats = { coreShare: 0, p99: 0 };

  constructor(
    readonly id: string,
    readonly roomId: string,
    readonly slots: CoopSlot[],
    private readonly link: RefereeLink,
  ) {
    this.left = slots.map(() => false);
  }

  slotOf(accountId: string): number {
    return this.slots.findIndex((s) => s.accountId === accountId);
  }

  attach(slot: number, socket: PlaySocket, now = Date.now()): void {
    const sock = this.link.register(socket);
    this.socks.set(socket, { sock, slot });
    this.link.post({ t: 'attach', run: this.id, slot, sock, now });
  }

  detach(slot: number, socket: PlaySocket, now: number): void {
    const known = this.forgetSocket(socket);
    if (known !== null) this.link.post({ t: 'detach', run: this.id, slot, sock: known, now });
  }

  watch(socket: PlaySocket, now = Date.now()): void {
    const sock = this.link.register(socket);
    this.socks.set(socket, { sock, slot: null });
    this.link.post({ t: 'watch', run: this.id, sock, now });
  }

  unwatch(socket: PlaySocket): void {
    const known = this.forgetSocket(socket);
    if (known !== null) this.link.post({ t: 'unwatch', run: this.id, sock: known });
  }

  input(slot: number, mx: number, my: number, aim: number): void {
    this.link.post({ t: 'msg', run: this.id, slot, m: { t: 'in', mx, my, aim }, now: 0 });
  }

  pick(slot: number, index: number, seq: number): void {
    this.link.post({ t: 'msg', run: this.id, slot, m: { t: 'pick', i: index, seq }, now: 0 });
  }

  dash(slot: number, angle: number): void {
    this.link.post({ t: 'msg', run: this.id, slot, m: { t: 'dash', a: angle }, now: 0 });
  }

  mark(slot: number, kind: CoopMark, x: number, y: number, now: number): void {
    this.link.post({ t: 'msg', run: this.id, slot, m: { t: 'mark', kind, x, y }, now });
  }

  leave(slot: number): void {
    this.left[slot] = true;
    this.link.post({ t: 'leave', run: this.id, slot });
  }

  hasLeft(slot: number): boolean {
    return this.left[slot] ?? false;
  }

  sum(slot: number, tick: number, hash: string): 'unknown' {
    this.link.post({ t: 'msg', run: this.id, slot, m: { t: 'sum', tick, h: hash }, now: 0 });
    return 'unknown';
  }

  hasSocket(slot: number): boolean {
    for (const s of this.socks.values()) if (s.slot === slot) return true;
    return false;
  }

  connectedCount(): number {
    return new Set([...this.socks.values()].flatMap((s) => (s.slot === null ? [] : [s.slot]))).size;
  }

  sendTo(slot: number, msg: CoopServerMessage): void {
    this.sendWhere(msg, (s) => s === slot);
  }

  tellWatchers(msg: CoopServerMessage): void {
    this.sendWhere(msg, (s) => s === null);
  }

  broadcast(msg: CoopServerMessage): void {
    this.sendWhere(msg, () => true);
  }

  closeAll(code: number, reason: string): void {
    for (const socket of this.socks.keys()) socket.close(code, reason);
  }

  cpu(): { coreShare: number; p99: number } {
    return this.stats;
  }

  /** The thread's latest numbers for this run (every second). */
  noteStats(coreShare: number, p99: number): void {
    this.stats = { coreShare, p99 };
  }

  snapshot(stop?: boolean): Promise<RunSnapshot> {
    return this.link.snapshot(this.id, stop);
  }

  /** The thread's word at the end on who left: a leave sent in the last moment may have reached it after the end. */
  noteEnd(left: readonly boolean[]): void {
    for (let i = 0; i < this.left.length; i++) this.left[i] = left[i] ?? false;
  }

  release(): void {
    this.ended = true;
    this.link.release(this.id);
  }

  private forgetSocket(socket: PlaySocket): number | null {
    const known = this.socks.get(socket);
    if (!known) return null;
    this.socks.delete(socket);
    this.link.unregister(known.sock);
    return known.sock;
  }

  private sendWhere(msg: CoopServerMessage, ok: (slot: number | null) => boolean): void {
    const data = JSON.stringify(msg);
    for (const [socket, s] of this.socks) if (ok(s.slot) && socket.readyState === OPEN) socket.send(data);
  }
}
