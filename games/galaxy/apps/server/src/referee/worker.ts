import { parentPort, workerData } from 'node:worker_threads';
import { RefereeHost } from './host';
import type { RefereeIn } from './protocol';

// A referee thread (scaling step 4a): bundled by tsup as dist/referee-worker.js and started by the pool (pool.ts).

const port = parentPort;
if (!port) throw new Error('referee-worker runs as a worker thread');
const host = new RefereeHost((batch) => port.postMessage(batch), { manual: Boolean((workerData as { manual?: boolean } | null)?.manual) });
port.on('message', (batch: RefereeIn[]) => host.handle(batch));
port.postMessage([{ t: 'ready' }]);
