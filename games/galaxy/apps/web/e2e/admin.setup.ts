import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test as setup } from '@playwright/test';
import { E2E_ENV } from '../playwright.config';
import { ADMIN_FILE } from './state';

// Runs after the web server is up (projects run after webServer), so dist/cli.js exists.
setup('crear un admin de e2e con el CLI del contenedor', () => {
  const cli = fileURLToPath(new URL('../../server/dist/cli.js', import.meta.url));
  const name = `e2e_adm_${randomBytes(4).toString('hex')}`;
  const out = execFileSync('node', [cli, 'create-admin', name, '--role', 'admin', '--json'], {
    env: { ...process.env, ...E2E_ENV },
    encoding: 'utf8',
  });
  mkdirSync(fileURLToPath(new URL('./.state/', import.meta.url)), { recursive: true });
  writeFileSync(ADMIN_FILE, out.trim().split('\n').at(-1) ?? '');
});

// The code's default season ended on 2026-12-13, and with it the screens and admin tools that need an open one: each run
// gets an open season again, as every run had until then, from yesterday to 60 days ahead. Same id, so nothing closes.
// Nothing reads the season before this (the web server's readiness asks only /health), so the server's 10 s cache of
// each key starts with it.
setup('abrir una temporada para la prueba', () => {
  const cli = fileURLToPath(new URL('../../server/dist/cli.js', import.meta.url));
  const day = 86_400_000;
  const season = { startsAt: new Date(Date.now() - day).toISOString(), endsAt: new Date(Date.now() + 60 * day).toISOString() };
  execFileSync('node', [cli, 'publish-config', 'season', '-', '--reason', 'e2e: temporada abierta'], {
    env: { ...process.env, ...E2E_ENV },
    input: JSON.stringify(season),
    encoding: 'utf8',
  });
});
