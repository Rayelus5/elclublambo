import { randomUUID } from 'node:crypto';
import { PROBE_TEST, type RoomsView, type TutorialView, type Wallet } from '@galaxy/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { credit } from '../../src/economy/wallet';
import { createAdminViaCli, get, post, put, sessionCookie, testApp, uniqueName } from '../helpers';

// The guided tutorial (GDD §12.2; polish phase 3; tutorial plan, deliveries D–G): a new account starts it; it only
// moves forward and remembers the exact step of the current chapter; reaching the station pays the antenna's repair
// and tops up the material once; it can be skipped and started again; an account that already played is done. PERKINS's
// tips are kept once each, and a veteran is offered the new station chapter once, replayed without losing co-op.

/** The material PERKINS tops a player up to (live config `tutorial`, seen here over what the database holds). */
const MATERIAL = 25;
let ctx: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => {
  ctx = await testApp({ configOverrides: { tutorial: { materialGift: MATERIAL } } });
});
afterAll(() => ctx.close());

async function player() {
  const res = await post(ctx.app, '/galaxy/api/auth/register', { username: uniqueName('tut'), password: 'una-clave-larga' });
  const cookie = sessionCookie(res);
  await post(ctx.app, '/galaxy/api/probe-test', { answers: PROBE_TEST.questions.map((q) => q.answers.indexOf('lumen' as never)) }, { cookie });
  return { cookie, id: (res.json() as { id: string }).id };
}
const view = async (cookie: string) => (await get(ctx.app, '/galaxy/api/tutorial', { cookie })).json() as TutorialView;
const send = async (cookie: string, body: object) => (await put(ctx.app, '/galaxy/api/tutorial', body, { cookie })).json() as TutorialView;
const wallet = async (cookie: string) => ((await get(ctx.app, '/galaxy/api/gacha', { cookie })).json() as { wallet: Wallet }).wallet;
const components = async (cookie: string) => (await wallet(cookie))['components'] ?? 0;
const material = async (cookie: string) => (await wallet(cookie))['material'] ?? 0;
const give = (id: string, currency: string, n: number) => credit(ctx.db, id, currency, n, 'test');
const load = (cookie: string, amount: number) => post(ctx.app, '/galaxy/api/station/refinery/load', { amount }, { cookie, headers: { 'idempotency-key': randomUUID() } });
const coopGate = async (cookie: string) => ((await get(ctx.app, '/galaxy/api/rooms', { cookie })).json() as RoomsView).reason;
const row = (id: string) =>
  ctx.db
    .selectFrom('galaxy.tutorial')
    .select(['chapter', 'done_at', 'skipped_at', 'gift_at', 'material_gift_at', 'rush_at', 'station_offer_at', 'replay', 'step', 'tips'])
    .where('account_id', '=', id)
    .executeTakeFirstOrThrow();
/** A veteran as the migration left them: finished (or skipped) before the new station chapter, offered it once. */
const veteran = (id: string, how: 'done' | 'skipped') =>
  ctx.db
    .insertInto('galaxy.tutorial')
    .values({ account_id: id, chapter: how === 'done' ? 'done' : 'hangar', done_at: how === 'done' ? new Date() : null, skipped_at: how === 'skipped' ? new Date() : null, station_offer_at: null })
    .onConflict((oc) => oc.column('account_id').doUpdateSet({ chapter: how === 'done' ? 'done' : 'hangar', done_at: how === 'done' ? new Date() : null, skipped_at: how === 'skipped' ? new Date() : null, station_offer_at: null }))
    .execute();

test('una cuenta nueva empieza el tutorial, solo avanza y al llegar a la estación recibe una vez lo de reparar la antena', async () => {
  expect((await get(ctx.app, '/galaxy/api/tutorial')).statusCode).toBe(401);
  const p = await player();
  expect(await view(p.cookie)).toEqual({ status: 'active', chapter: 'hub', gift: 0, step: null, rush: true, tips: [], stationOffer: false, replay: null });
  expect(await send(p.cookie, { action: 'advance', chapter: 'hangar' })).toMatchObject({ chapter: 'hangar', gift: 0 });
  // Never backwards.
  expect(await send(p.cookie, { action: 'advance', chapter: 'scanner' })).toMatchObject({ chapter: 'hangar' });
  const before = await components(p.cookie);
  const station = await send(p.cookie, { action: 'advance', chapter: 'station' });
  expect(station.chapter).toBe('station');
  expect(station.gift).toBeGreaterThan(0);
  expect(await components(p.cookie)).toBe(before + station.gift);
  expect(await send(p.cookie, { action: 'advance', chapter: 'done' })).toMatchObject({ status: 'done', chapter: 'done', stationOffer: false });
  // Restarting replays the tour, but the gift was once in the account's life.
  expect(await send(p.cookie, { action: 'restart' })).toMatchObject({ status: 'active', chapter: 'hub' });
  await send(p.cookie, { action: 'advance', chapter: 'station' });
  expect(await components(p.cookie)).toBe(before + station.gift);
});

test('se puede saltar, y una cuenta que ya jugó no lo ve', async () => {
  const p = await player();
  expect(await send(p.cookie, { action: 'skip' })).toMatchObject({ status: 'skipped', stationOffer: false });
  const old = await player();
  await ctx.db.insertInto('galaxy.tutorial').values({ account_id: old.id, chapter: 'done', done_at: new Date() }).onConflict((oc) => oc.doNothing()).execute();
  expect(await view(old.cookie)).toMatchObject({ status: 'done', stationOffer: false });
  expect((await put(ctx.app, '/galaxy/api/tutorial', { action: 'advance', chapter: 'nope' }, { cookie: p.cookie })).statusCode).toBe(400);
});

test('recuerda el paso exacto solo en el capítulo actual y lo olvida al avanzar', async () => {
  const p = await player();
  expect(await send(p.cookie, { action: 'step', chapter: 'hub', step: 'hub-wallet' })).toMatchObject({ chapter: 'hub', step: 'hub-wallet' });
  expect((await view(p.cookie)).step).toBe('hub-wallet');
  // Another chapter's step is not kept.
  expect(await send(p.cookie, { action: 'step', chapter: 'scanner', step: 'scanner-pull' })).toMatchObject({ chapter: 'hub', step: 'hub-wallet' });
  expect(await send(p.cookie, { action: 'step', chapter: 'hub', step: 'hub-scanner' })).toMatchObject({ step: 'hub-scanner' });
  // A new chapter starts at its beginning; a step back changes nothing.
  expect(await send(p.cookie, { action: 'advance', chapter: 'scanner' })).toMatchObject({ chapter: 'scanner', step: null });
  await send(p.cookie, { action: 'step', chapter: 'scanner', step: 'scanner-pull' });
  expect(await send(p.cookie, { action: 'advance', chapter: 'hub' })).toMatchObject({ chapter: 'scanner', step: 'scanner-pull' });
  expect((await put(ctx.app, '/galaxy/api/tutorial', { action: 'step', chapter: 'scanner', step: 'Mal Paso' }, { cookie: p.cookie })).statusCode).toBe(400);
  // Out of the tour, no step is kept.
  expect(await send(p.cookie, { action: 'skip' })).toMatchObject({ status: 'skipped', step: null });
  expect(await send(p.cookie, { action: 'step', chapter: 'scanner', step: 'scanner-pull' })).toMatchObject({ status: 'skipped', step: null });
});

test('cada consejo de PERKINS se guarda una vez y se pueden volver a ver todos', async () => {
  const p = await player();
  await send(p.cookie, { action: 'tip', id: 'taller' });
  await send(p.cookie, { action: 'tip', id: 'laboratorio' });
  expect((await send(p.cookie, { action: 'tip', id: 'taller' })).tips).toEqual(['taller', 'laboratorio']);
  expect((await view(p.cookie)).tips).toEqual(['taller', 'laboratorio']);
  expect((await put(ctx.app, '/galaxy/api/tutorial', { action: 'tip', id: 'mercado' }, { cookie: p.cookie })).statusCode).toBe(400);
  expect((await send(p.cookie, { action: 'tipsReset' })).tips).toEqual([]);
  // Two tabs at once: still once.
  await Promise.all([send(p.cookie, { action: 'tip', id: 'colisionador' }), send(p.cookie, { action: 'tip', id: 'colisionador' })]);
  expect((await view(p.cookie)).tips).toEqual(['colisionador']);
});

test('repetir el tutorial borra el paso, los consejos y la repetición, pero no la carga acelerada ni los regalos', async () => {
  const p = await player();
  await send(p.cookie, { action: 'advance', chapter: 'station' });
  await send(p.cookie, { action: 'step', chapter: 'station', step: 'station-cycle' });
  await send(p.cookie, { action: 'tip', id: 'taller' });
  // As if PERKINS had already sped up the first load.
  await ctx.db.updateTable('galaxy.tutorial').set({ rush_at: new Date() }).where('account_id', '=', p.id).execute();
  const before = await wallet(p.cookie);
  const restarted = await send(p.cookie, { action: 'restart' });
  expect(restarted).toEqual({ status: 'active', chapter: 'hub', gift: restarted.gift, step: null, rush: false, tips: [], stationOffer: false, replay: null });
  expect(restarted.gift).toBeGreaterThan(0);
  await send(p.cookie, { action: 'advance', chapter: 'station' });
  const after = await wallet(p.cookie);
  expect(after['components'] ?? 0).toBe(before['components'] ?? 0);
  expect(after['material'] ?? 0).toBe(before['material'] ?? 0);
  const r = await row(p.id);
  expect(r.gift_at).not.toBeNull();
  expect(r.material_gift_at).not.toBeNull();
  expect(r.rush_at).not.toBeNull();
  expect(r.station_offer_at).not.toBeNull();
});

test('al llegar a la estación PERKINS completa el material hasta lo configurado, una sola vez', async () => {
  const poor = await player();
  await give(poor.id, 'material', 10);
  // Two tabs at once: paid once.
  await Promise.all([send(poor.cookie, { action: 'advance', chapter: 'station' }), send(poor.cookie, { action: 'advance', chapter: 'station' })]);
  expect(await material(poor.cookie)).toBe(MATERIAL);
  const paid = await ctx.db.selectFrom('galaxy.ledger').select(['delta', 'ref']).where('account_id', '=', poor.id).where('currency', '=', 'material').where('reason', '=', 'tutorial').execute();
  expect(paid).toHaveLength(1);
  expect(Number(paid[0]!.delta)).toBe(MATERIAL - 10);
  expect(paid[0]!.ref).toEqual({ gift: 'material' });
  // Spent, restarted and back at the station: never again.
  expect((await load(poor.cookie, MATERIAL)).statusCode).toBe(200);
  await send(poor.cookie, { action: 'restart' });
  await send(poor.cookie, { action: 'advance', chapter: 'station' });
  expect(await material(poor.cookie)).toBe(0);

  // Who already has enough is given nothing (and nothing is spent of the gift).
  const rich = await player();
  await give(rich.id, 'material', MATERIAL + 5);
  await send(rich.cookie, { action: 'advance', chapter: 'station' });
  expect(await material(rich.cookie)).toBe(MATERIAL + 5);
  expect((await row(rich.id)).material_gift_at).toBeNull();
  // Without material later on, replaying the station chapter tops it up, once.
  expect((await load(rich.cookie, MATERIAL + 5)).statusCode).toBe(200);
  await send(rich.cookie, { action: 'advance', chapter: 'done' });
  await send(rich.cookie, { action: 'replay', chapter: 'station' });
  expect(await material(rich.cookie)).toBe(MATERIAL);
  expect((await load(rich.cookie, MATERIAL)).statusCode).toBe(200);
  await send(rich.cookie, { action: 'advance', chapter: 'done' });
  await send(rich.cookie, { action: 'replay', chapter: 'station' });
  expect(await material(rich.cookie)).toBe(0);
});

test('solo quien terminó o saltó el tutorial repite el capítulo de la estación, sin perder el juego en grupo', async () => {
  const p = await player();
  // In the middle of the tour there is nothing to replay.
  expect(await send(p.cookie, { action: 'replay', chapter: 'station' })).toMatchObject({ status: 'active', chapter: 'hub', replay: null });
  await send(p.cookie, { action: 'advance', chapter: 'station' });
  expect(await send(p.cookie, { action: 'replay', chapter: 'station' })).toMatchObject({ status: 'active', chapter: 'station', replay: null });
  await send(p.cookie, { action: 'advance', chapter: 'done' });
  const before = await components(p.cookie);
  const replay = await send(p.cookie, { action: 'replay', chapter: 'station' });
  expect(replay).toMatchObject({ status: 'active', chapter: 'station', replay: 'station', step: null, stationOffer: false });
  // No second components gift, and co-op stays open while it replays.
  expect(await components(p.cookie)).toBe(before);
  expect(await coopGate(p.cookie)).not.toBe('tutorial');
  // Its steps are kept; no chapter but the end moves it.
  expect(await send(p.cookie, { action: 'step', chapter: 'station', step: 'station-refinery-load' })).toMatchObject({ step: 'station-refinery-load', replay: 'station' });
  expect(await send(p.cookie, { action: 'advance', chapter: 'results' })).toMatchObject({ chapter: 'station', replay: 'station', step: 'station-refinery-load' });
  expect(await send(p.cookie, { action: 'advance', chapter: 'done' })).toMatchObject({ status: 'done', chapter: 'done', replay: null, step: null, stationOffer: false });
  expect((await row(p.id)).done_at).not.toBeNull();

  // A skipped player replays it too, and skipping the replay leaves them as they were.
  const s = await player();
  await send(s.cookie, { action: 'advance', chapter: 'hangar' });
  await send(s.cookie, { action: 'skip' });
  expect(await send(s.cookie, { action: 'replay', chapter: 'station' })).toMatchObject({ status: 'active', chapter: 'station', replay: 'station' });
  expect(await coopGate(s.cookie)).not.toBe('tutorial');
  expect(await send(s.cookie, { action: 'skip' })).toMatchObject({ status: 'skipped', chapter: 'hangar', replay: null, step: null });
  expect((await row(s.id)).skipped_at).not.toBeNull();
});

test('a un veterano se le ofrece una vez el capítulo nuevo de la estación, y «Ahora no» o verlo lo quitan', async () => {
  const later = await player();
  await veteran(later.id, 'done');
  expect(await view(later.cookie)).toMatchObject({ status: 'done', stationOffer: true });
  expect(await send(later.cookie, { action: 'offer', answer: 'later' })).toMatchObject({ status: 'done', stationOffer: false, replay: null });
  expect(await view(later.cookie)).toMatchObject({ stationOffer: false });

  const watch = await player();
  await veteran(watch.id, 'skipped');
  expect(await view(watch.cookie)).toMatchObject({ status: 'skipped', stationOffer: true });
  expect(await send(watch.cookie, { action: 'replay', chapter: 'station' })).toMatchObject({ status: 'active', chapter: 'station', replay: 'station', stationOffer: false });
  expect(await send(watch.cookie, { action: 'advance', chapter: 'done' })).toMatchObject({ status: 'skipped', replay: null, stationOffer: false });

  // A new player is never offered it, whether they finish or skip the tour.
  const fresh = await player();
  expect(await view(fresh.cookie)).toMatchObject({ stationOffer: false });
  expect(await send(fresh.cookie, { action: 'skip' })).toMatchObject({ status: 'skipped', stationOffer: false });
  // The offer is for players out of the tour.
  const busy = await player();
  await view(busy.cookie);
  await ctx.db.updateTable('galaxy.tutorial').set({ station_offer_at: null }).where('account_id', '=', busy.id).execute();
  expect(await view(busy.cookie)).toMatchObject({ status: 'active', stationOffer: false });
});

test('un admin creado por la CLI empieza con el tutorial saltado y sin la oferta de la estación', async () => {
  const admin = await createAdminViaCli(ctx.db, 'admin');
  const r = await ctx.db
    .selectFrom('galaxy.tutorial as t')
    .innerJoin('galaxy.accounts as a', 'a.id', 't.account_id')
    .select(['t.skipped_at', 't.station_offer_at'])
    .where('a.username', '=', admin.username)
    .executeTakeFirstOrThrow();
  expect(r.skipped_at).not.toBeNull();
  expect(r.station_offer_at).not.toBeNull();
});
