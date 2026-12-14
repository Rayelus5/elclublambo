import { defineConfig } from 'tsup';

// The load test's generator (scaling step 2c): load/dist/players.js, built apart from the server (which never bundles
// it). @galaxy/* come from source like the server's own build; ws stays external (a devDependency of apps/server).
export default defineConfig({
  entry: { players: 'load/players.ts' },
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outDir: 'load/dist',
  clean: true,
  noExternal: [/^@galaxy\//, /^@noble\//],
  external: ['ws'],
});
