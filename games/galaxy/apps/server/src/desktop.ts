import { DESKTOP_DOWNLOAD_PATH, DESKTOP_INSTALLER_URL, DESKTOP_UPDATES_PATH, DESKTOP_UPDATES_URL } from '@galaxy/shared';
import type { FastifyInstance } from 'fastify';

// The Windows app (plan «Galaxy Survivor para Windows», 2026-12-13): the landing's «Descargar para Windows» and the
// installed apps' updater ask our domain, and these answers send them to the files of the latest release on GitHub
// (@galaxy/shared links.ts). If the hosting moves, only these change, never an app already installed. On every host:
// the old one only shows the move notice to pages, and these are files.

/** Browsers only, for five minutes: a new release reaches everyone soon, and a shared cache never keeps the hop. */
const DOWNLOAD_CACHE = 'private, max-age=300';

/** The two hops to the latest release's installer and to its updater manifest (HEAD too: Fastify adds it to GET). */
export function registerDesktopDownloads(app: FastifyInstance): void {
  const hop = (path: string, target: string) =>
    app.get(path, (_req, reply) => reply.code(302).header('location', target).header('cache-control', DOWNLOAD_CACHE).send());
  hop(DESKTOP_DOWNLOAD_PATH, DESKTOP_INSTALLER_URL);
  hop(DESKTOP_UPDATES_PATH, DESKTOP_UPDATES_URL);
}
