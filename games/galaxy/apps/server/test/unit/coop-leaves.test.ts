import { expect, test } from 'vitest';
import { RemoteRun } from '../../src/referee/remote-run';
import { leavesToUndo } from '../../src/coop/leaves';

// Scaling step 4a minors (2026-12-15): a run in a thread tells the main thread who left only when it ends, so a leave
// sent in the last moment may reach the thread after the end. The end's word on who left wins.

const slots = [0, 1, 2].map((i) => ({ accountId: `a${i}`, username: `p${i}`, runRowId: `row${i}` }));
const link = { post: () => {}, register: () => 1, unregister: () => {}, snapshot: () => Promise.reject(new Error('no')), release: () => {} };

test('al acabar, la partida en un hilo sabe quién se fue según su árbitro', () => {
  const run = new RemoteRun('r', 'room', slots, link);
  run.leave(0);
  run.leave(2);
  run.noteEnd([false, false, true]);
  expect([0, 1, 2].map((s) => run.hasLeft(s))).toEqual([false, false, true]);
});

test('se deshace el abandono que llegó al árbitro después del final, y solo ese', () => {
  const at = new Date('2026-12-15T02:00:00Z');
  const marked = new Map([
    [0, at],
    [2, at],
  ]);
  expect(leavesToUndo(marked, [false, false, true])).toEqual([[0, at]]);
  expect(leavesToUndo(marked, [true, false, true])).toEqual([]);
  expect(leavesToUndo(new Map(), [false, false, false])).toEqual([]);
});
