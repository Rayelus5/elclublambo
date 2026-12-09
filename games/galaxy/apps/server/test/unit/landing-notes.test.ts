import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { landingNotesBlock, notesOut, type ReleaseNote } from '@galaxy/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type LandingNotes, NOTES_TTL_MS, registerLanding } from '../../src/landing';

// The landing's «Novedades» filled on each request (beta 1.2, L1): the image is built once, so a note dated ahead (the
// 27.01 of Season 3, on 1 January) used to wait for a deploy on its day. The build leaves the block between its markers
// and the server fills it with the notes out at that moment (`releaseNotes`, so the panel's hides and corrections reach
// the landing too), kept for a minute, with an ETag of what it says; if the notes cannot be read, the build's block.
// The notes come from a stub here: reading the database is the integration test's (landing-notes, in CI).

const note = (id: string, version: string, date: string): ReleaseNote => ({ id, version, date, title: `Título ${version}`, summary: `Resumen ${version} & más`, items: [{ kind: 'nuevo', text: `Cambio ${version}` }] });
const BETA = note('v1-1', '1.1', '2026-12-08');
const TODAY = note('v1-2', '1.2', '2026-12-09');
const TOMORROW = note('v1-3', '1.3', '2026-12-10');
/** What the image was built with: 1.1 only. */
const INDEX = `<!doctype html><title>Galaxy Survivor</title><h1>Sobrevive a la Estática</h1><section id="novedades">${landingNotesBlock([BETA])}</section><footer>fin</footer>`;
const AVISO = '<!doctype html><title>Aviso legal</title><ul><li data-legal-line="holder">Titular: <!--legal:holder--></li></ul>';

let dist: string;
let app: FastifyInstance | null = null;
let clock: Date;

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'galaxy-landing-notes-'));
  writeFileSync(join(dist, 'index.html'), INDEX);
  writeFileSync(join(dist, 'aviso-legal.html'), AVISO);
  writeFileSync(
    join(dist, 'routes.json'),
    JSON.stringify({
      files: [
        { route: '/', file: 'index.html', type: 'text/html; charset=utf-8' },
        { route: '/aviso-legal', file: 'aviso-legal.html', type: 'text/html; charset=utf-8' },
      ],
    }),
  );
  // 9 December 2026, noon in Madrid.
  clock = new Date('2026-12-09T11:00:00.000Z');
});
afterEach(async () => {
  await app?.close();
  app = null;
  rmSync(dist, { recursive: true, force: true });
});

async function start(notes?: Partial<LandingNotes>) {
  app = Fastify();
  await registerLanding(app, dist, { holder: 'Ana & Co' }, notes ? { read: async () => [], now: () => clock, ...notes } : undefined);
  await app.ready();
  return app;
}
const get = (url: string, headers: Record<string, string> = {}) => app!.inject({ method: 'GET', url, headers });
const later = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};

test('la portada enseña las notas que han salido en el momento de cada petición: la de mañana, desde mañana', async () => {
  const read = vi.fn(async (now: Date) => notesOut([TOMORROW, TODAY, BETA], now));
  await start({ read });
  const today = await get('/');
  expect(today.statusCode).toBe(200);
  expect(today.body).toContain('Título 1.2');
  expect(today.body).toContain('Resumen 1.2 &amp; más');
  expect(today.body).not.toContain('Título 1.3');
  expect(read).toHaveBeenLastCalledWith(clock);
  // 10 December at 00:00 in Madrid (23:00 UTC), with no deploy: the 1.3 is out.
  clock = new Date('2026-12-09T23:00:00.000Z');
  const tomorrow = await get('/');
  expect(tomorrow.body).toContain('Título 1.3');
  expect(tomorrow.body.indexOf('Título 1.3')).toBeLessThan(tomorrow.body.indexOf('Título 1.2'));
  // The rest of the page is the build's.
  expect(tomorrow.body.startsWith('<!doctype html><title>Galaxy Survivor</title><h1>Sobrevive a la Estática</h1><section id="novedades">')).toBe(true);
  expect(tomorrow.body.endsWith('</section><footer>fin</footer>')).toBe(true);
});

test('una nota que el panel oculta deja la portada aunque la compilación la tuviera', async () => {
  // What the players read: the panel hid the 1.1 the image was built with.
  await start({ read: async () => [TODAY] });
  const res = await get('/');
  expect(res.body).toContain('Título 1.2');
  expect(res.body).not.toContain('Título 1.1');
});

test('la página se guarda un minuto, y su ETag cambia con lo que dice', async () => {
  let list = [TODAY, BETA];
  const read = vi.fn(async () => list);
  await start({ read });
  const first = await get('/');
  const etag = String(first.headers.etag);
  expect(etag).toMatch(/^"[\w-]+"$/);
  expect(first.headers['cache-control']).toBe('no-cache');
  // Within the minute the same page, read once; the browser's copy is still good.
  list = [TOMORROW, TODAY, BETA];
  later(NOTES_TTL_MS - 1000);
  expect((await get('/')).body).toBe(first.body);
  const again = await get('/', { 'if-none-match': etag });
  expect(again.statusCode).toBe(304);
  expect(read).toHaveBeenCalledTimes(1);
  // After it, the notes are read again: a new page, a new ETag, and the old copy is no longer good.
  later(1000);
  const next = await get('/', { 'if-none-match': etag });
  expect(next.statusCode).toBe(200);
  expect(next.body).toContain('Título 1.3');
  expect(next.headers.etag).not.toBe(etag);
  expect(read).toHaveBeenCalledTimes(2);
  // The same notes again give the same ETag.
  later(NOTES_TTL_MS);
  expect((await get('/')).headers.etag).toBe(next.headers.etag);
});

test('si las notas no se pueden leer, la portada sale con las de la compilación', async () => {
  const onError = vi.fn();
  await start({ read: async () => Promise.reject(new Error('db down')), onError });
  const res = await get('/');
  expect(res.statusCode).toBe(200);
  expect(res.body).toBe(INDEX);
  expect(onError).toHaveBeenCalledTimes(1);
  // A source that throws at once is the same.
  await app!.close();
  await start({
    read: () => {
      throw new Error('sync');
    },
    onError,
  });
  expect((await get('/')).body).toBe(INDEX);
  expect(onError).toHaveBeenCalledTimes(2);
  // Nor does a database that never answers hold the landing: after a short wait, the build's block.
  await app!.close();
  await start({ read: () => new Promise(() => {}), onError, timeoutMs: 20 });
  expect((await get('/')).body).toBe(INDEX);
  expect(onError).toHaveBeenCalledTimes(3);
});

test('sin fuente de notas, o en las demás páginas, todo sale como se compiló', async () => {
  await start();
  expect((await get('/')).body).toBe(INDEX);
  await app!.close();
  const read = vi.fn(async () => [TODAY]);
  await start({ read });
  const aviso = await get('/aviso-legal');
  expect(aviso.body).toContain('Titular: Ana &amp; Co</li>');
  expect(read).not.toHaveBeenCalled();
  // HEAD answers like GET, without a body.
  const head = await app!.inject({ method: 'HEAD', url: '/' });
  expect(head.statusCode).toBe(200);
  expect(head.headers.etag).toBe((await get('/')).headers.etag);
});
