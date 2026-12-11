import { useSyncExternalStore } from 'react';

// PERKINS speeding up the refinery's first load (tutorial v2, the station chapter): while he does, the refinery's panel
// plays it (its queue drains fast, a fast-forward sign by the bar). The tour starts and stops it; the panel only reads.

let rushing = false;
const listeners = new Set<() => void>();

export function setRushFx(on: boolean): void {
  if (rushing === on) return;
  rushing = on;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** PERKINS is speeding up the refinery right now. */
export const useRushFx = (): boolean => useSyncExternalStore(subscribe, () => rushing, () => false);
