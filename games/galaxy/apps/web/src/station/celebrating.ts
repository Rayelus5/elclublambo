import { useSyncExternalStore } from 'react';

// The station celebrating a repair (lote 1.1, PR8): while the room lights up and its banner is out, the guided tour
// keeps its next card back (PERKINS speaks after the party, not over it). The station sets it; the tour reads it.

let celebrating = false;
const listeners = new Set<() => void>();

export function setStationCelebrating(on: boolean): void {
  if (celebrating === on) return;
  celebrating = on;
  listeners.forEach((l) => l());
}

/** Whether a repair is being celebrated right now (outside React). */
export const isStationCelebrating = (): boolean => celebrating;

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Whether a repair is being celebrated right now. */
export const useStationCelebrating = (): boolean => useSyncExternalStore(subscribe, () => celebrating, () => false);
