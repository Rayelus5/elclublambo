import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LANDING_SEASON_MARKS, landingNotesBlock, landingSeasonBlocks, type LandingSeasonInput, type LandingSeasonView, landingSeasonView, type ReleaseNote } from '@galaxy/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ConfigReader } from '../../src/config/reader';
import { type LandingNotes, type LandingSeason, NOTES_TTL_MS, registerLanding } from '../../src/landing';
import { LANDING_CSP } from '../../src/security/headers';
import { landingSeasonReader } from '../../src/landing-season';
import type { SeasonRow, SeasonStore } from '../../src/season/records';

// The landing's season filled on each request (portada v2, PR 2): the image is built once with the evergreen hero, so
// the season's hero and section come from the server, like the «Novedades»: the season open now, or the next starting
// within 45 days, read from the season records and the live config, kept for a minute; if they cannot be read, the
// build's page. The season comes from a stub here: reading the database is the integration tests' (in CI).

const [NAV, NAV_END] = LANDING_SEASON_MARKS.nav;
const [HERO, HERO_END] = LANDING_SEASON_MARKS.hero;
const [SEC, SEC_END] = LANDING_SEASON_MARKS.section;
const BETA: ReleaseNote = { id: 'v1-1', version: '1.1', date: '2026-12-08', title: 'Título 1.1', summary: 'Resumen 1.1', items: [{ kind: 'nuevo', text: 'Cambio' }] };
const TODAY: ReleaseNote = { ...BETA, id: 'v1-2', version: '1.2', date: '2026-12-09', title: 'Título 1.2' };
/** What the image was built with: the evergreen hero, no season, the 1.1. */
const INDEX = `<!doctype html><title>Galaxy Survivor</title><nav>${NAV}${NAV_END}<a href="#novedades">Novedades</a></nav><section class="hero">${HERO}<h1>Sobrevive a la Estática</h1>${HERO_END}</section>${SEC}${SEC_END}<section id="novedades">${landingNotesBlock([BETA])}</section><footer>fin</footer>`;

const S3 = {
  id: 'season-3',
  name: 'El Gran Frío',
  state: 'scheduled' as const,
  startsAt: '2026-12-31T23:00:00.000Z',
  endsAt: '2027-02-28T23:00:00.000Z',
  rules: { anomaly: 'frost-trail' },
  route: { currency: { name: 'Esquirlas' }, steps: [{ reward: { title: 'Caminante del hielo' }, gifts: [] }], shop: [{ name: 'Lumen escarcha', reward: { skin: 'skin-lumen-escarcha' } }] },
};
const INPUT: Omit<LandingSeasonInput, 'now'> = {
  seasons: [S3],
  anomalies: [{ id: 'frost-trail', name: 'Escarcha', description: 'Algunos enemigos dejan un rastro de hielo' }],
  skins: [{ id: 'skin-lumen-escarcha', rarity: 'epic', animated: true, enabled: true }],
  events: [],
};
const view = (now: Date) => landingSeasonView({ ...INPUT, now });

let dist: string;
let app: FastifyInstance | null = null;
let clock: Date;

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'galaxy-landing-season-'));
  writeFileSync(join(dist, 'index.html'), INDEX);
  writeFileSync(join(dist, 'routes.json'), JSON.stringify({ files: [{ route: '/', file: 'index.html', type: 'text/html; charset=utf-8' }] }));
  // 12 December 2026, noon in Madrid: Season 3 starts in 19 days.
  clock = new Date('2026-12-12T11:00:00.000Z');
});
afterEach(async () => {
  await app?.close();
  app = null;
  rmSync(dist, { recursive: true, force: true });
});

async function start(season?: Partial<LandingSeason>, notes?: Partial<LandingNotes>) {
  app = Fastify();
  await registerLanding(app, dist, {}, { read: async () => [BETA], now: () => clock, ...notes }, season ? { read: async () => null, ...season } : undefined);
  await app.ready();
  return app;
}
const get = (url: string) => app!.inject({ method: 'GET', url });

test('con una temporada que llega, el inicio se viste de ella, con su sección y su enlace en el menú', async () => {
  const read = vi.fn(async (now: Date) => view(now));
  await start({ read });
  const res = await get('/');
  expect(res.statusCode).toBe(200);
  const blocks = landingSeasonBlocks(view(clock)!, clock);
  expect(res.body).toContain(`${HERO}${blocks.hero}${HERO_END}`);
  expect(res.body).toContain(`${SEC}${blocks.section}${SEC_END}`);
  expect(res.body).toContain(`${NAV}<a href="#temporada">Temporada</a>${NAV_END}`);
  expect(res.body).not.toContain('Sobrevive a la Estática');
  expect(read).toHaveBeenLastCalledWith(clock);
});

test('la portada pide la CSP con el reproductor del tráiler; sus otras páginas no', async () => {
  writeFileSync(join(dist, 'aviso-legal.html'), '<!doctype html><title>Aviso legal</title>');
  writeFileSync(join(dist, 'routes.json'), JSON.stringify({ files: [{ route: '/', file: 'index.html', type: 'text/html; charset=utf-8' }, { route: '/aviso-legal', file: 'aviso-legal.html', type: 'text/html; charset=utf-8' }] }));
  await start({ read: async (now: Date) => view(now) });
  expect((await get('/')).headers['content-security-policy']).toBe(LANDING_CSP);
  expect((await get('/aviso-legal')).headers['content-security-policy']).toBeUndefined();
});

test('sin temporada que enseñar sale la portada de la compilación', async () => {
  await start({ read: async () => null });
  expect((await get('/')).body).toBe(INDEX);
});

test('la temporada y las novedades se rellenan juntas, y una que falla no tumba a la otra', async () => {
  const onError = vi.fn();
  await start({ read: async () => Promise.reject(new Error('db down')), onError }, { read: async () => [TODAY, BETA] });
  const res = await get('/');
  expect(res.body).toContain('Título 1.2');
  expect(res.body).toContain('Sobrevive a la Estática');
  expect(onError).toHaveBeenCalledTimes(1);
  // A season that never answers waits no longer than the notes may.
  await app!.close();
  await start({ read: () => new Promise<LandingSeasonView | null>(() => {}), onError }, { timeoutMs: 20 });
  expect((await get('/')).body).toBe(INDEX);
  expect(onError).toHaveBeenCalledTimes(2);
});

test('si la temporada no se puede pintar, la portada sale igual, con sus notas, y no se queda caída', async () => {
  const onError = vi.fn();
  // A view the renderer chokes on (it never comes from a valid record, but the landing must not fall with it).
  let broken = true;
  const read = vi.fn(async (now: Date) => (broken ? ({ ...view(now)!, skins: null } as unknown as LandingSeasonView) : view(now)));
  await start({ read, onError }, { read: async () => [TODAY, BETA] });
  const res = await get('/');
  expect(res.statusCode).toBe(200);
  expect(res.body).toContain('Título 1.2');
  expect(res.body).toContain('Sobrevive a la Estática');
  expect(onError).toHaveBeenCalledTimes(1);
  // The next minute, a good season shows.
  broken = false;
  clock = new Date(clock.getTime() + NOTES_TTL_MS);
  expect((await get('/')).body).toContain('El Gran Frío');
});

test('la temporada se lee una vez por minuto, como las notas', async () => {
  const read = vi.fn(async (now: Date) => view(now));
  await start({ read });
  const first = await get('/');
  clock = new Date(clock.getTime() + NOTES_TTL_MS - 1000);
  expect((await get('/')).body).toBe(first.body);
  expect(read).toHaveBeenCalledTimes(1);
  // On 1 January at 00:00 in Madrid it opens: «Ya disponible».
  clock = new Date('2026-12-31T23:00:00.000Z');
  const open = await get('/');
  expect(open.body).toContain('Ya disponible');
  expect(open.body).not.toContain('data-starts');
});

test('el lector toma las temporadas guardadas y la configuración viva', async () => {
  const store: SeasonStore = { list: async () => [S3 as unknown as SeasonRow], invalidate: () => undefined };
  const live: Record<string, unknown> = {
    content: { anomalies: INPUT.anomalies },
    cosmetics: { skins: INPUT.skins },
    events: { list: [{ name: 'Fuegos de Año Nuevo', description: 'Doce campanadas para estrenar el año. Y más', startsAt: S3.startsAt, endsAt: '2027-01-31T23:00:00.000Z' }] },
  };
  const config = { get: async (k: string) => live[k], getVersioned: async () => ({ value: null, version: 0 }) } as unknown as ConfigReader;
  const read = landingSeasonReader(store, config);
  const v = (await read(clock))!;
  expect(v.state).toBe('upcoming');
  expect(v.anomaly?.name).toBe('Escarcha');
  expect(v.skins.map((s) => s.art)).toEqual(['lumen-escarcha']);
  expect(v.events.map((e) => e.tagline)).toEqual(['Doce campanadas para estrenar el año']);
  // Months before it, nothing; and the config is not read for nothing.
  const get = vi.spyOn(config, 'get');
  expect(await read(new Date('2026-10-01T10:00:00.000Z'))).toBeNull();
  expect(get).not.toHaveBeenCalled();
});
