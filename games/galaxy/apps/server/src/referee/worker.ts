import { parentPort, workerData } from 'node:worker_threads';
import { replayCoopLog } from '../coop/replay-log';
import { RefereeHost } from './host';
import type { RefereeIn } from './protocol';
import type { ReplayAnswer, ReplayRequest } from './replay-thread';

// A referee thread (scaling step 4a): bundled by tsup as dist/referee-worker.js and started by the pool (pool.ts). Started
// with `replay`, it is instead the thread that replays lost runs to pay them (replay-thread.ts), one at a time.

const port = parentPort;
if (!port) throw new Error('referee-worker runs as a worker thread');
const data = workerData as { manual?: boolean; replay?: boolean } | null;
if (data?.replay) {
  port.on('message', (m: ReplayRequest) => {
    let answer: ReplayAnswer;
    try {
      answer = { id: m.id, result: replayCoopLog(m.input) };
    } catch (err) {
      answer = { id: m.id, err: (err as Error)?.name || 'replay_failed' };
    }
    port.postMessage(answer);
  });
} else {
  const host = new RefereeHost((batch) => port.postMessage(batch), { manual: Boolean(data?.manual) });
  port.on('message', (batch: RefereeIn[]) => host.handle(batch));
  port.postMessage([{ t: 'ready' }]);
}
