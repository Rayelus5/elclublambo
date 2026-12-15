import type { CoopClientMessage } from '@galaxy/shared';
import type { CoopRunBase, CoopSlot, RunEnding, RunSnapshot, StartGate } from '../coop/relay';

// What the main thread and a referee thread tell each other (scaling step 4a). Messages travel in batches, one per
// turn of each side's loop. Sockets never cross: the main thread numbers them and the thread only writes to numbers.

/** A run to referee, as the main thread launched it. */
export interface RunInit {
  id: string;
  roomId: string;
  base: CoopRunBase;
  slots: CoopSlot[];
  t0: number;
  gate: StartGate;
}

/** From the main thread to a referee thread. */
export type RefereeIn =
  | { t: 'start'; run: RunInit }
  | { t: 'attach'; run: string; slot: number; sock: number; now: number }
  | { t: 'detach'; run: string; slot: number; sock: number; now: number }
  | { t: 'watch'; run: string; sock: number; now: number }
  | { t: 'unwatch'; run: string; sock: number }
  /** A player's message the referee plays: in, pick, dash, mark and sum (the rest stay on the main thread). */
  | { t: 'msg'; run: string; slot: number; m: CoopClientMessage; now: number }
  | { t: 'leave'; run: string; slot: number }
  /** `stop`: the last log, on shutdown; the run stops playing in the thread. */
  | { t: 'snapshot'; id: number; run: string; stop?: boolean }
  /** Drops a run without ending it (a test's crash). */
  | { t: 'forget'; run: string }
  /** The manual clock's turn (tests only). */
  | { t: 'pump'; now: number };

/** From a referee thread to the main thread. */
export type RefereeOut =
  /** The thread started (the first thing it says). */
  | { t: 'ready' }
  /** The same text to every numbered socket. */
  | { t: 'send'; socks: number[]; data: string }
  | { t: 'snapshot'; id: number; snap: RunSnapshot | null }
  | { t: 'end'; run: string; ending: RunEnding }
  /** A run that failed: out of the clock, its log if it could still be read. */
  | { t: 'dropped'; run: string; snap: RunSnapshot | null; err: string }
  | { t: 'desync'; run: string; slot: number; tick: number }
  | { t: 'stats'; runs: { run: string; coreShare: number; p99: number }[] };
