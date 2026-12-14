import type { Drain } from './drain';
import type { ServerColor } from './env';

type Signal = 'SIGTERM' | 'SIGINT';

/**
 * The process' signals (scaling step 4b). With a color (PRE's blue/green deploy), the first SIGTERM drains (drain.ts)
 * and then shuts down; a second one — a deploy that cannot wait any longer — hurries the drain. Without a color (dev,
 * CI, one process) SIGTERM shuts down at once, as before. SIGINT (a person at a terminal) never waits.
 */
export function onSignals(proc: { on(signal: Signal, fn: () => void): unknown }, deps: { color: ServerColor | null; drain: Drain; shutdown: (signal: Signal) => Promise<void> }): void {
  proc.on('SIGTERM', () => {
    if (!deps.color) return void deps.shutdown('SIGTERM');
    if (deps.drain.draining()) return deps.drain.hurry();
    // Whatever the drain ends with (or if it breaks), the process shuts down.
    void deps.drain.start().catch(() => 'failed').then(() => deps.shutdown('SIGTERM'));
  });
  proc.on('SIGINT', () => {
    deps.drain.hurry();
    void deps.shutdown('SIGINT');
  });
}
