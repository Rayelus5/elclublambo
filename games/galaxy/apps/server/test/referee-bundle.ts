import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'tsup';

// The referee thread's bundle for tests (scaling step 4a): a worker runs plain JavaScript, so the tests build
// src/referee/worker.ts the way tsup builds dist/, once per process, under the server's node_modules so its npm imports
// resolve like the image's.

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let built: Promise<URL> | null = null;

/** The URL of a freshly built referee worker. */
export function buildRefereeWorker(): Promise<URL> {
  built ??= (async () => {
    const outDir = path.join(server, 'node_modules', '.cache', 'referee-worker-test');
    await build({
      entry: { 'referee-worker': path.join(server, 'src', 'referee', 'worker.ts') },
      outDir,
      format: 'esm',
      platform: 'node',
      target: 'node22',
      noExternal: [/^@galaxy\//, /^@noble\//],
      tsconfig: path.join(server, 'tsconfig.json'),
      config: false,
      silent: true,
      clean: true,
      splitting: false,
      sourcemap: false,
    });
    return pathToFileURL(path.join(outDir, 'referee-worker.js'));
  })();
  return built;
}
