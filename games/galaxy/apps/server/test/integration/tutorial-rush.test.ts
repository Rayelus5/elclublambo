import { randomUUID } from 'node:crypto';
import { PROBE_TEST, type StationView, type TutorialView } from '@galaxy/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { get, post, put, sessionCookie, testApp, uniqueName } from '../helpers';

// PERKINS speeds up the refinery's first load (tutorial plan, delivery D): only in the station chapter (or a veteran's
// replay of it), once per account forever, and only with material in the queue. Under the station's lock, the whole
// queue becomes ready to collect at once; no wallet moves until the player collects it.

/** The material PERKINS tops a player up to on reaching the station (live config `tutorial`). */
const MATERIAL = 30;
const H = 3_600_000;
let clock = new Date('2026-11-20T10:00:00.000Z');
const later = (hours: number) => (clock = new Date(clock.getTime() + hours * H));
let ctx: Awaited<ReturnType<typeof testApp>>;
beforeAll(async () => {
  ctx = await testApp({ now: () => clock, configOverrides: { tutorial: { materialGift: MATERIAL } } });
});
afterAll(() => ctx.close());

async function player() {
  const res = await post(ctx.app, '/galaxy/api/auth/register', { username: uniqueName('rush'), password: 'una-clave-larga' });
  const cookie = sessionCookie(res);
  await post(ctx.app, '/galaxy/api/probe-test', { answers: PROBE_TEST.questions.map((q) => q.answers.indexOf('lumen' as never)) }, { cookie });
  return { cookie, id: (res.json() as { id: string }).id };
}
const view = async (cookie: string) => (await get(ctx.app, '/galaxy/api/tutorial', { cookie })).json() as TutorialView;
const send = async (cookie: string, body: object) => (await put(ctx.app, '/galaxy/api/tutorial', body, { cookie })).json() as TutorialView;
const station = async (cookie: string) => (await get(ctx.app, '/galaxy/api/station', { cookie })).json() as StationView;
const load = (cookie: string, amount: number) => post(ctx.app, '/galaxy/api/station/refinery/load', { amount }, { cookie, headers: { 'idempotency-key': randomUUID() } });
const collect = (cookie: string) => post(ctx.app, '/galaxy/api/station/refinery/collect', {}, { cookie, headers: { 'idempotency-key': randomUUID() } });
const rush = (cookie: string) => post(ctx.app, '/galaxy/api/tutorial/rush', undefined, { cookie });
const ledger = async (id: string) => (await ctx.db.selectFrom('galaxy.ledger').select(sql<number>`count(*)::int`.as('n')).where('account_id', '=', id).executeTakeFirstOrThrow()).n;
/** A veteran as the migration left them: finished before the new station chapter. */
const veteran = (id: string, rushAt: Date | null) =>
  ctx.db
    .insertInto('galaxy.tutorial')
    .values({ account_id: id, chapter: 'done', done_at: clock, station_offer_at: null, rush_at: rushAt })
    .onConflict((oc) => oc.column('account_id').doUpdateSet({ chapter: 'done', done_at: clock, station_offer_at: null, rush_at: rushAt }))
    .execute();

test('PERKINS acelera una vez la primera carga en el capítulo de la estación, sin tocar la cartera', async () => {
  expect((await rush('')).statusCode).toBe(401);
  const p = await player();
  const early = await rush(p.cookie);
  expect(early.statusCode).toBe(409);
  expect(early.json()).toEqual({ error: 'tutorial_rush_unavailable' });
  expect((await send(p.cookie, { action: 'advance', chapter: 'station' })).rush).toBe(true);
  // Nothing loaded yet: nothing to speed up, and the rush is still there.
  const empty = await rush(p.cookie);
  expect(empty.statusCode).toBe(409);
  expect(empty.json()).toEqual({ error: 'refinery_empty' });
  expect((await view(p.cookie)).rush).toBe(true);

  expect((await load(p.cookie, MATERIAL)).statusCode).toBe(200);
  later(0.25);
  const before = await station(p.cookie);
  const count = await ledger(p.id);
  const res = await rush(p.cookie);
  expect(res.statusCode).toBe(200);
  const sped = res.json() as StationView;
  expect(sped.refinery).toMatchObject({ queue: 0, ready: MATERIAL, nextAt: null });
  expect(sped.wallet).toEqual(before.wallet);
  expect(await ledger(p.id)).toBe(count);
  expect((await view(p.cookie)).rush).toBe(false);
  // Time goes on and nothing more appears; collecting pays what the rush left ready.
  later(2);
  expect((await station(p.cookie)).refinery).toMatchObject({ queue: 0, ready: MATERIAL });
  const got = await collect(p.cookie);
  expect(got.statusCode).toBe(200);
  expect((got.json() as StationView).wallet['components']).toBe((before.wallet['components'] ?? 0) + MATERIAL);

  // Once in the account's life, restarting the tour included.
  await send(p.cookie, { action: 'restart' });
  await send(p.cookie, { action: 'advance', chapter: 'station' });
  expect((await view(p.cookie)).rush).toBe(false);
});

test('dos aceleraciones a la vez: solo una pasa', async () => {
  const p = await player();
  await send(p.cookie, { action: 'advance', chapter: 'station' });
  expect((await load(p.cookie, MATERIAL)).statusCode).toBe(200);
  const [a, b] = await Promise.all([rush(p.cookie), rush(p.cookie)]);
  expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
  expect((await station(p.cookie)).refinery).toMatchObject({ queue: 0, ready: MATERIAL });
});

test('fuera del capítulo de la estación no hay aceleración, salvo en la repetición de un veterano que no la usó', async () => {
  // Skipped in the station chapter: the tour no longer runs.
  const skipped = await player();
  await send(skipped.cookie, { action: 'advance', chapter: 'station' });
  await send(skipped.cookie, { action: 'skip' });
  expect((await load(skipped.cookie, 10)).statusCode).toBe(200);
  expect((await rush(skipped.cookie)).json()).toEqual({ error: 'tutorial_rush_unavailable' });

  // A veteran who never used it: only while replaying the station chapter.
  const v = await player();
  await veteran(v.id, null);
  expect(await send(v.cookie, { action: 'replay', chapter: 'station' })).toMatchObject({ replay: 'station', rush: true });
  expect((await load(v.cookie, 20)).statusCode).toBe(200);
  const sped = await rush(v.cookie);
  expect(sped.statusCode).toBe(200);
  expect((sped.json() as StationView).refinery).toMatchObject({ queue: 0, ready: 20 });
  await send(v.cookie, { action: 'advance', chapter: 'done' });
  expect((await load(v.cookie, 5)).statusCode).toBe(200);
  expect((await rush(v.cookie)).json()).toEqual({ error: 'tutorial_rush_unavailable' });

  // A veteran who already used it gets no second one in the replay.
  const used = await player();
  await veteran(used.id, clock);
  expect(await send(used.cookie, { action: 'replay', chapter: 'station' })).toMatchObject({ replay: 'station', rush: false });
  expect((await load(used.cookie, 20)).statusCode).toBe(200);
  expect((await rush(used.cookie)).json()).toEqual({ error: 'tutorial_rush_unavailable' });
  expect((await station(used.cookie)).refinery).toMatchObject({ queue: 20, ready: 0 });
});
