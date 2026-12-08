import { randomUUID } from 'node:crypto';
import type { CodexProgress } from '@galaxy/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { get, post, randomIp, sessionCookie, testApp, uniqueName } from '../helpers';

// The Códice (M7b-2) counts what the account has done. Nov plan B4: a sector's later Core forms open by the most Cores
// purged in one run there, and only runs of SIM 1.9.0 on met those forms (review B, M6): an older run that purged
// layer 3 fought the first form three times.

type Ctx = Awaited<ReturnType<typeof testApp>>;
let ctx: Ctx;
beforeAll(async () => {
  ctx = await testApp();
});
afterAll(() => ctx.close());

async function finishedRun(accountId: string, sector: string, simVersion: string, bossKills: number) {
  await ctx.db
    .insertInto('galaxy.runs')
    .values({
      account_id: accountId,
      seed: '1',
      sector,
      probe: 'lumen',
      relics: '[]',
      content_version: 0,
      sim_version: simVersion,
      start_key: randomUUID(),
      started_at: new Date(),
      finished_at: new Date(),
      outcome: 'died',
      seconds: 300 * (bossKills + 1),
      depth: bossKills + 1,
      boss_kills: bossKills,
      flags: [],
    })
    .execute();
}

test('las formas del Núcleo solo cuentan las partidas de la SIM 1.9.0 en adelante', async () => {
  const res = await post(ctx.app, '/galaxy/api/auth/register', { username: uniqueName('cdx'), password: 'una-clave-larga' }, { ip: randomIp() });
  const cookie = sessionCookie(res);
  const id = (res.json() as { id: string }).id;
  await finishedRun(id, 'outer-nebula', '1.8.3', 3);
  await finishedRun(id, 'outer-nebula', '1.9.0', 1);
  await finishedRun(id, 'frost-rings', '1.10.0', 2);
  await finishedRun(id, 'frost-rings', 'raro', 3);

  const codex = (await get(ctx.app, '/galaxy/api/codex', { cookie })).json() as CodexProgress;
  // Every finished run still counts for the Cores purged and the longest run.
  expect(codex.sectors['outer-nebula']).toEqual({ maxSeconds: 1200, bossKills: 4, maxBossKills: 1 });
  expect(codex.sectors['frost-rings']).toEqual({ maxSeconds: 1200, bossKills: 5, maxBossKills: 2 });
  expect(codex.bossKills).toBe(9);
  // The wiki (1.1, C1): the runs that count and their extractions.
  expect(codex.runs).toBe(4);
  expect(codex.extractions).toBe(0);
});

// The wiki (1.1, C1): every season that has started, with whether the account played it (a run that counts finished
// while it was open). A week of 2021 picked at random under ids of its own, and a draft that never shows; both back to
// draft and removed at the end, so no other file meets them.
test('el Códice sabe qué temporadas han empezado y en cuáles has jugado', async () => {
  const tag = randomUUID().slice(0, 6);
  const PAST = `cxp-${tag}`;
  const DRAFT = `cxd-${tag}`;
  const start = new Date(Date.UTC(2021, 0, 4 + Math.floor(Math.random() * 300)));
  const end = new Date(start.getTime() + 7 * 86_400_000);
  const row = (id: string, state: 'draft' | 'closed') => ({ id, name: `Prueba ${id}`, starts_at: start, ends_at: end, state, rules: '{}', route: '{}' });
  await ctx.db.insertInto('galaxy.seasons').values([row(PAST, 'closed'), row(DRAFT, 'draft')]).execute();
  try {
    const res = await post(ctx.app, '/galaxy/api/auth/register', { username: uniqueName('cdx'), password: 'una-clave-larga' }, { ip: randomIp() });
    const cookie = sessionCookie(res);
    const id = (res.json() as { id: string }).id;
    const before = (await get(ctx.app, '/galaxy/api/codex', { cookie })).json() as CodexProgress;
    expect(before.seasons?.find((s) => s.id === PAST)).toEqual({ id: PAST, name: `Prueba ${PAST}`, startsAt: start.toISOString(), current: false, played: false });
    expect(before.seasons?.some((s) => s.id === DRAFT)).toBe(false);
    expect(before.runs).toBe(0);

    const mid = new Date(start.getTime() + 2 * 86_400_000);
    await ctx.db
      .insertInto('galaxy.runs')
      .values({ account_id: id, seed: '1', sector: 'outer-nebula', probe: 'lumen', relics: '[]', content_version: 0, sim_version: '1.21.0', start_key: randomUUID(), started_at: mid, finished_at: mid, outcome: 'extracted', seconds: 600, depth: 2, boss_kills: 1, flags: [] })
      .execute();
    const after = (await get(ctx.app, '/galaxy/api/codex', { cookie })).json() as CodexProgress;
    expect(after.seasons?.find((s) => s.id === PAST)?.played).toBe(true);
    expect(after.runs).toBe(1);
    expect(after.extractions).toBe(1);
  } finally {
    await ctx.db.updateTable('galaxy.seasons').set({ state: 'draft' }).where('id', 'in', [PAST, DRAFT]).execute();
    await ctx.db.deleteFrom('galaxy.seasons').where('id', 'in', [PAST, DRAFT]).execute();
  }
});
