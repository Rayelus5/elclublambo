// A run in progress is never thrown away for the waiting room (scaling spec, step 3: nobody who is playing is sent
// out). A run screen counts itself while mounted; a 503 queue during a run (a long sleep mid-run with the game full)
// lets the run play on (the simulation is local and the finish stays pending), and the waiting room opens when the run
// screen closes.
import { useEffect } from 'react';
import { useUi } from '../state/ui';

/** Marks a run screen as mounted. */
export function useInRun(): void {
  useEffect(() => {
    useUi.getState().enterRun();
    return () => useUi.getState().leaveRun();
  }, []);
}

/** Whether the waiting room replaces the game now: the game is full and no run screen is open. */
export function useWaitingRoomShown(): boolean {
  return useUi((s) => s.queued && s.runs === 0);
}
