import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDrain } from '../../src/drain';
import { createJobs } from '../../src/jobs';
import { onSignals } from '../../src/signals';

// Blue/green deploys (scaling step 4b): on SIGTERM the old color stops its jobs, closes the lobbies that never started,
// sends its live sockets to the new color and lets its group runs finish (40 min at most) before it shuts down.

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(runs = 2, rooms: () => Promise<void> = async () => {}) {
  const order: string[] = [];
  const jobs = createJobs();
  jobs.add('x', () => void order.push('jobs'));
  const state = { runs, launching: 0 };
  const log = { info: vi.fn(), error: vi.fn() };
  const drain = createDrain({
    jobs,
    rooms: {
      drain: async () => {
        order.push('rooms');
        await rooms();
      },
      launching: () => state.launching,
    },
    live: { moveAll: () => void order.push('live') },
    queue: { moveAll: () => void order.push('queue') },
    coop: { size: () => state.runs },
    log,
  });
  return { drain, order, state, log };
}

describe('el drenaje', () => {
  test('para los trabajos, cierra las salas sin empezar, mueve los sockets y espera a las partidas en ese orden', async () => {
    const { drain, order, state } = setup();
    let done: string | null = null;
    void drain.start().then((w) => (done = w));
    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual(['jobs', 'rooms', 'live', 'queue']);
    expect(drain.draining()).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(done).toBeNull();
    state.runs = 0;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(done).toBe('empty');
  });

  test('acaba en cuanto no queda ninguna partida, también si no había ninguna', async () => {
    const { drain, log } = setup(0);
    let done: string | null = null;
    void drain.start().then((w) => (done = w));
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe('empty');
    expect(log.info).toHaveBeenCalledWith({ runs: 0 }, 'drain_started');
    expect(log.info).toHaveBeenCalledWith({ why: 'empty', runs: 0 }, 'drain_done');
  });

  test('acaba a los 40 minutos aunque queden partidas', async () => {
    const { drain } = setup(3);
    let done: string | null = null;
    void drain.start().then((w) => (done = w));
    await vi.advanceTimersByTimeAsync(40 * 60_000 - 2_000);
    expect(done).toBeNull();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(done).toBe('timeout');
  });

  test('meterle prisa acaba al momento aunque queden partidas', async () => {
    const { drain } = setup(3);
    let done: string | null = null;
    void drain.start().then((w) => (done = w));
    await vi.advanceTimersByTimeAsync(5_000);
    drain.hurry();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe('hurry');
  });

  // A DB blip while the lobbies close (their news reads the live config) must not leave the process half drained.
  test('si cerrar las salas falla, mueve los sockets igual y sigue drenando', async () => {
    const { drain, order, state, log } = setup(1, async () => {
      throw new Error('db down');
    });
    let done: string | null = null;
    void drain.start().then((w) => (done = w));
    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual(['jobs', 'rooms', 'live', 'queue']);
    expect(log.error).toHaveBeenCalledWith(expect.objectContaining({ step: 'rooms' }), 'drain_step_failed');
    state.runs = 0;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(done).toBe('empty');
  });

  test('meterle prisa acaba aunque un paso del drenaje no termine nunca', async () => {
    const { drain } = setup(1, () => new Promise<void>(() => {}));
    let done: string | null = null;
    void drain.start().then((w) => (done = w));
    await vi.advanceTimersByTimeAsync(5_000);
    drain.hurry();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe('hurry');
  });

  test('los 40 minutos cuentan desde el principio aunque un paso no termine nunca', async () => {
    const { drain } = setup(0, () => new Promise<void>(() => {}));
    let done: string | null = null;
    void drain.start().then((w) => (done = w));
    await vi.advanceTimersByTimeAsync(40 * 60_000);
    expect(done).toBe('timeout');
  });

  // A room whose leader pressed Despegar just before the drain gets its run a moment later: that run plays here too.
  test('espera a la sala que está despegando y después a su partida', async () => {
    const { drain, state } = setup(0);
    state.launching = 1;
    let done: string | null = null;
    void drain.start().then((w) => (done = w));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(done).toBeNull();
    state.launching = 0;
    state.runs = 1;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(done).toBeNull();
    state.runs = 0;
    await vi.advanceTimersByTimeAsync(1_000);
    expect(done).toBe('empty');
  });

  test('empezar dos veces drena una sola vez', async () => {
    const { drain, order } = setup(0);
    const [a, b] = await Promise.all([drain.start(), drain.start()]);
    expect(a).toBe('empty');
    expect(b).toBe('empty');
    expect(order).toEqual(['jobs', 'rooms', 'live', 'queue']);
  });
});

describe('las señales del proceso', () => {
  function proc() {
    const handlers = new Map<string, () => void>();
    return { on: (sig: string, fn: () => void) => void handlers.set(sig, fn), fire: (sig: string) => handlers.get(sig)!(), handlers };
  }

  test('sin color, SIGTERM apaga como siempre, sin drenar', async () => {
    const p = proc();
    const { drain } = setup(2);
    const shutdown = vi.fn(async () => {});
    onSignals(p, { color: null, drain, shutdown });
    p.fire('SIGTERM');
    await vi.advanceTimersByTimeAsync(0);
    expect(shutdown).toHaveBeenCalledWith('SIGTERM');
    expect(drain.draining()).toBe(false);
  });

  test('con color, SIGTERM drena y luego apaga; un segundo SIGTERM le mete prisa', async () => {
    const p = proc();
    const { drain } = setup(2);
    const shutdown = vi.fn(async () => {});
    onSignals(p, { color: 'blue', drain, shutdown });
    p.fire('SIGTERM');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(drain.draining()).toBe(true);
    expect(shutdown).not.toHaveBeenCalled();
    p.fire('SIGTERM');
    await vi.advanceTimersByTimeAsync(0);
    expect(shutdown).toHaveBeenCalledTimes(1);
    expect(shutdown).toHaveBeenCalledWith('SIGTERM');
  });

  test('con color, si el drenaje falla, apaga igual', async () => {
    const p = proc();
    const shutdown = vi.fn(async () => {});
    const drain = { start: () => Promise.reject(new Error('boom')), hurry: vi.fn(), draining: () => false };
    onSignals(p, { color: 'blue', drain, shutdown });
    p.fire('SIGTERM');
    await vi.advanceTimersByTimeAsync(0);
    expect(shutdown).toHaveBeenCalledWith('SIGTERM');
  });

  test('SIGINT nunca espera, ni con color', async () => {
    const p = proc();
    const { drain } = setup(2);
    const shutdown = vi.fn(async () => {});
    onSignals(p, { color: 'green', drain, shutdown });
    p.fire('SIGINT');
    await vi.advanceTimersByTimeAsync(0);
    expect(shutdown).toHaveBeenCalledWith('SIGINT');
  });
});
