import type { CoopMark, CoopServerMessage } from '@galaxy/shared';
import type { CoopSlot, PlaySocket, RunSnapshot } from './relay';

// What the co-op service uses of a run (scaling step 4a): a CoopRun on the main thread (REFEREE_WORKERS=0) and a
// RemoteRun, the main thread's face of a run refereed in a worker thread, both fit it.

export interface LiveRun {
  readonly id: string;
  readonly roomId: string;
  readonly slots: CoopSlot[];
  ended: boolean;
  slotOf(accountId: string): number;
  attach(slot: number, socket: PlaySocket, now?: number): void;
  detach(slot: number, socket: PlaySocket, now: number): void;
  watch(socket: PlaySocket, now?: number): void;
  unwatch(socket: PlaySocket): void;
  input(slot: number, mx: number, my: number, aim: number): void;
  pick(slot: number, index: number, seq: number): void;
  dash(slot: number, angle: number): void;
  mark(slot: number, kind: CoopMark, x: number, y: number, now: number): void;
  leave(slot: number): void;
  hasLeft(slot: number): boolean;
  /** A client's hash against the referee's ('unknown' when the answer comes later, from a thread). */
  sum(slot: number, tick: number, hash: string): 'ok' | 'desync' | 'unknown';
  hasSocket(slot: number): boolean;
  connectedCount(): number;
  sendTo(slot: number, msg: CoopServerMessage): void;
  tellWatchers(msg: CoopServerMessage): void;
  broadcast(msg: CoopServerMessage): void;
  closeAll(code: number, reason: string): void;
  /** The referee's cost: share of a core and the p99 of a step (ms). */
  cpu(): { coreShare: number; p99: number };
  /** The log and the tick closed now, to save; `stop` (shutdown): the run plays no more after it. */
  snapshot(stop?: boolean): RunSnapshot | Promise<RunSnapshot>;
  /** Tells the referee to drop the run without ending it (a test's crash). */
  release?(): void;
}
