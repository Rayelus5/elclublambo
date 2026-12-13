import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { configDefaults, defineConfig } from 'vitest/config';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';

// React as the web app has it: from the workspace root, `react/jsx-dev-runtime` would otherwise resolve up into the
// parent repository's node_modules and load a second React.
const fromWeb = createRequire(new URL('./apps/web/package.json', import.meta.url));
const webReact = {
  react: dirname(fromWeb.resolve('react/package.json')),
  'react-dom': dirname(fromWeb.resolve('react-dom/package.json')),
};

// CI's flag for the browser tests' pages (Vite hands them every VITE_ variable of the environment, as VITE_ARENA_SHOTS):
// wall-clock bars such as the arena's frame time are asserted locally and only logged on CI's shared runners.
process.env['VITE_CI'] ??= process.env['CI'] ? '1' : '';

// Proyectos: unit (node), web (jsdom + React), integration (node, contra la BD local) y browser (Chromium real con
// WebGL2, para el posprocesado del motor).
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['packages/*/test/**/*.test.ts', 'apps/server/test/unit/**/*.test.ts', 'apps/landing/test/**/*.test.ts'],
          exclude: [...configDefaults.exclude, 'packages/*/test/browser/**'],
          // The engine's golden tests render whole galaxies (a 192-column merger takes ~1 s here, 3–4× more on CI).
          testTimeout: 30_000,
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'web',
          environment: 'jsdom',
          // The Windows app's bridge and start page (apps/desktop) are plain browser scripts: tested in jsdom too.
          include: ['apps/web/test/**/*.test.{ts,tsx}', 'apps/desktop/test/**/*.test.ts'],
          exclude: [...configDefaults.exclude, 'apps/web/test/browser/**'],
          setupFiles: ['apps/web/test/setup.ts'],
        },
      },
      {
        test: {
          name: 'integration',
          environment: 'node',
          include: ['apps/server/test/integration/**/*.test.ts'],
          fileParallelism: false,
          // argon2 and the real database: a CI runner shared with the browser project is 3–4× slower than a laptop.
          testTimeout: 20_000,
        },
      },
      {
        // The app's own plugins, so components render with their real styles (cards, tokens).
        plugins: [react(), tailwindcss()],
        resolve: { alias: webReact, dedupe: ['react', 'react-dom'] },
        // three.js is only imported dynamically (the inspector): declare it so Vite does not reload the page mid-test.
        // React Query and React Router are pre-bundled with the same React as the components (one copy of React).
        optimizeDeps: { include: ['three', 'three/addons/utils/BufferGeometryUtils.js', 'gsap', 'pixi.js', 'react', 'react-dom', 'react-dom/client', '@tanstack/react-query', 'react-router'] },
        test: {
          name: 'browser',
          include: ['packages/*/test/browser/**/*.browser.test.ts', 'apps/web/test/browser/**/*.browser.test.ts'],
          // Software WebGL on a CI runner shared by every browser file is slow, not stuck: the 15 s default timed out
          // engine and arena tests that pass in a few seconds locally (Nov plan C1).
          testTimeout: 45_000,
          hookTimeout: 60_000,
          // On that shared runner a busy moment can stall a page for seconds (its screenshots time out too): a browser
          // test that fails there runs again, twice at most. Locally it never does, so a real failure still shows.
          retry: process.env['CI'] ? 2 : 0,
          browser: {
            enabled: true,
            // Software WebGL (SwiftShader) everywhere: CI runners have no GPU, and the same renderer locally keeps
            // the image comparison with the Python PNGs reproducible. The page itself is composited without it
            // (`--disable-gpu-compositing`, as Chrome does on a computer without a GPU): otherwise every CSS animation,
            // card and canvas of every page of a shard was painted through that one software GPU, which then froze the
            // pages beside it for whole seconds (a click waiting a minute for two frames). On a shard it cut the GPU
            // process's work by two thirds and its time by half; WebGL still draws with SwiftShader.
            provider: playwright({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-compositing'] } }),
            headless: true,
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
