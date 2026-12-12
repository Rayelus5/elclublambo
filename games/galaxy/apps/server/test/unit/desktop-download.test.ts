import { DESKTOP_DOWNLOAD_PATH, DESKTOP_INSTALLER_URL, DESKTOP_UPDATES_PATH, DESKTOP_UPDATES_URL } from '@galaxy/shared';
import Fastify from 'fastify';
import { describe, expect, test } from 'vitest';
import { registerDesktopDownloads } from '../../src/desktop';

// The Windows app (plan «Galaxy Survivor para Windows», 2026-12-13): the landing's «Descargar para Windows» and the
// app's own updater ask our domain, which sends them to the files of the latest release on GitHub. If the hosting
// moves, only these two answers change, never an app already installed.

async function app() {
  const a = Fastify();
  registerDesktopDownloads(a);
  await a.ready();
  return a;
}

describe('las descargas de la app de Windows', () => {
  test('las direcciones son las de la última versión publicada', () => {
    expect(DESKTOP_DOWNLOAD_PATH).toBe('/descargar/windows');
    expect(DESKTOP_UPDATES_PATH).toBe('/descargar/windows/latest.json');
    expect(DESKTOP_INSTALLER_URL).toBe('https://github.com/Rayelus5/elclublambo/releases/latest/download/GalaxySurvivor-Windows.exe');
    expect(DESKTOP_UPDATES_URL).toBe('https://github.com/Rayelus5/elclublambo/releases/latest/download/latest.json');
  });

  test.each([
    [DESKTOP_DOWNLOAD_PATH, DESKTOP_INSTALLER_URL],
    [DESKTOP_UPDATES_PATH, DESKTOP_UPDATES_URL],
  ])('%s lleva al archivo de GitHub, sin quedarse en ninguna caché compartida', async (path, target) => {
    const a = await app();
    const res = await a.inject({ method: 'GET', url: path });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(target);
    expect(res.headers['cache-control']).toBe('private, max-age=300');
    await a.close();
  });

  test('HEAD también responde, para quien comprueba el enlace sin descargar', async () => {
    const a = await app();
    const res = await a.inject({ method: 'HEAD', url: DESKTOP_DOWNLOAD_PATH });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(DESKTOP_INSTALLER_URL);
    await a.close();
  });
});
