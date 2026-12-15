// Scaling step 4a minors (2026-12-15): a player who leaves a run on purpose gets its row's left_at at once (the wait of
// whoever leaves group runs often counts it). A run in a thread only says at its end who it saw leave, and a leave sent
// in the last moment may reach the thread after the end: that one was no abandon, and its left_at is undone.

/**
 * The leaves to undo once a run ended: those marked here (slot → the left_at written) that the referee says never
 * happened before the end.
 */
export function leavesToUndo(marked: ReadonlyMap<number, Date>, left: readonly boolean[]): Array<[number, Date]> {
  return [...marked].filter(([slot]) => !left[slot]);
}
