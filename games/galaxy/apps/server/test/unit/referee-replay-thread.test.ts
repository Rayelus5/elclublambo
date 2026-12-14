import { afterEach, expect, test } from 'vitest';
import { replayCoopLog } from '../../src/coop/replay-log';
import { type CoopReplayer, threadCoopReplayer } from '../../src/referee/replay-thread';
import { liveCoopRunInput, playedCoopRun, replayInputOf, toughContent } from '../played-coop-run';
import { buildRefereeWorker } from '../referee-bundle';

// Paying a lost group run replays its whole log (load test, 2026-12-14): on the main thread a long run froze every
// player for seconds, and the requests caught in a transaction kept their connections until the pool ran dry. The
// replay runs in a thread of its own, one at a time, and the main thread keeps serving meanwhile.

const replayers: CoopReplayer[] = [];
afterEach(async () => {
  await Promise.all(replayers.splice(0).map((r) => r.close()));
});

async function replayer(timeoutMs?: number): Promise<CoopReplayer> {
  const r = threadCoopReplayer({ url: await buildRefereeWorker(), ...(timeoutMs ? { timeoutMs } : {}) });
  replayers.push(r);
  return r;
}

/** Two minutes of a run whose probes never fall, as its saved log replays it (played once for the whole file). */
let longInput: ReturnType<typeof liveCoopRunInput> | null = null;
const long = () => (longInput ??= liveCoopRunInput(toughContent(), 120));

test('la repetición en un hilo da lo mismo que en el principal', { timeout: 60_000 }, async () => {
  const { input } = playedCoopRun(10);
  const r = await replayer();
  expect(await r.replay(input)).toEqual(replayCoopLog(input));
});

test('mientras se repite una partida larga el hilo principal sigue atendiendo', { timeout: 60_000 }, async () => {
  const input = long();
  const t0 = performance.now();
  replayCoopLog(input);
  const inline = performance.now() - t0;
  expect(inline).toBeGreaterThan(300);
  const r = await replayer();
  // Warm the thread up (its first start loads the bundle).
  await r.replay(replayInputOf(toughContent(), null, 1));
  let last = performance.now();
  let gap = 0;
  const beat = setInterval(() => {
    const now = performance.now();
    gap = Math.max(gap, now - last);
    last = now;
  }, 5);
  try {
    await r.replay(input);
  } finally {
    clearInterval(beat);
  }
  expect(gap).toBeLessThan(Math.min(100, inline / 2));
});

test('una repetición que pasa de su tiempo se corta y la siguiente va', { timeout: 60_000 }, async () => {
  const r = await replayer(1000);
  await expect(r.replay(long())).rejects.toThrow('timeout');
  const short = replayInputOf(toughContent(), null, 1);
  expect((await r.replay(short)).view.tick).toBeGreaterThanOrEqual(1);
});

test('al cerrar, la repetición en marcha se rechaza', { timeout: 60_000 }, async () => {
  const r = await replayer();
  const pending = expect(r.replay(long())).rejects.toThrow('closed');
  await new Promise((res) => setTimeout(res, 50));
  await r.close();
  await pending;
});
