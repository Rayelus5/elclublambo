import { afterEach, expect, test, vi } from 'vitest';
import { requestGalaxy } from '../src/galaxy/client';
import { loadRender, MAX_IN_FLIGHT } from '../src/galaxy/images';

// The cards a screen is about (a Códice record's own galaxies) draw before the ones that were already waiting: their
// request jumps the queue here and in the engine Worker's own queue.

vi.mock('../src/galaxy/client', () => ({ requestGalaxy: vi.fn() }));
const request = vi.mocked(requestGalaxy);

afterEach(() => {
  request.mockReset();
});

test('una galaxia que va primero entra en cuanto se libera un hueco, delante de las que esperaban', async () => {
  const done: (() => void)[] = [];
  request.mockImplementation(
    () =>
      new Promise((resolve) => {
        done.push(() => resolve({ text: '' } as never));
      }),
  );
  const signal = new AbortController().signal;
  const loads: Promise<unknown>[] = [];
  for (let i = 1; i <= MAX_IN_FLIGHT + 2; i++) loads.push(loadRender(BigInt(i), 96, signal));
  loads.push(loadRender(99n, 192, signal, true));
  loads.push(loadRender(98n, 192, signal, true));
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(MAX_IN_FLIGHT));
  // As each one in flight finishes: the first ones in their own order, then the rest in theirs.
  const next = [
    [99n, 192, true],
    [98n, 192, true],
    [BigInt(MAX_IN_FLIGHT + 1), 96, false],
  ] as const;
  for (const [k, [seed, columns, first]] of next.entries()) {
    done[k]!();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(MAX_IN_FLIGHT + k + 1));
    expect(request).toHaveBeenLastCalledWith(seed, columns, undefined, signal, first);
  }
  done[3]!();
  await vi.waitFor(() => expect(done).toHaveLength(MAX_IN_FLIGHT + 4));
  for (const d of done.slice(4)) d();
  await expect(Promise.all(loads)).resolves.toHaveLength(MAX_IN_FLIGHT + 4);
});
