import { randomBytes, randomUUID } from 'node:crypto';
import { type AdminBalance, adminBalanceSchema, PROBE_TEST, type Role } from '@galaxy/shared';
import { SIM_VERSION } from '@galaxy/sim';
import type { Insertable } from 'kysely';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { RunsTable } from '../../src/db/schema';
import { createAdminViaCli, fixedConfig, get, post, sessionCookie, testApp, totpNow, uniqueName } from '../helpers';

// «Equilibrio» on the server (beta 1.2, E1), for admins only: finished runs by sector and account level bucket. The
// local database is shared with every other test and the owner's own play, so each test puts its runs in a sector of
// its own (no content has it: it comes last, named by its id) on days long past, and reads only that sector.

type Ctx = Awaited<ReturnType<typeof testApp>>;
let ctx: Ctx;
beforeAll(async () => {
  ctx = await testApp({ config: fixedConfig({}) });
});
afterAll(() => ctx.close());

async function player() {
  const res = await post(ctx.app, '/galaxy/api/auth/register', { username: uniqueName('eqb'), password: 'una-clave-larga' });
  const cookie = sessionCookie(res);
  await post(ctx.app, '/galaxy/api/probe-test', { answers: PROBE_TEST.questions.map((q) => q.answers.indexOf('lumen' as never)) }, { cookie });
  return { cookie, id: (res.json() as { id: string }).id };
}

async function staff(role: Role) {
  const { username, password, totpSecret } = await createAdminViaCli(ctx.db, role);
  const login = await post(ctx.app, '/galaxy/api/auth/login', { username, password });
  const res = await post(ctx.app, '/galaxy/api/auth/totp', { challenge: login.json().challenge, code: totpNow(totpSecret) });
  expect(res.statusCode).toBe(200);
  return { cookie: sessionCookie(res) };
}
let admin: Awaited<ReturnType<typeof staff>>;
beforeAll(async () => {
  admin = await staff('admin');
});

const sectorId = () => `eq-${randomBytes(5).toString('hex')}`;
const DAY1 = new Date('2025-03-10T12:00:00Z');

/** A finished run (died at layer 1 by default) of `who` in `sector`, started on DAY1. */
const run = (who: { id: string }, sector: string, over: Partial<Insertable<RunsTable>> = {}) =>
  ctx.db
    .insertInto('galaxy.runs')
    .values({
      account_id: who.id,
      seed: '1',
      sector,
      probe: 'lumen',
      relics: '[]',
      content_version: 0,
      sim_version: SIM_VERSION,
      start_key: randomUUID(),
      started_at: DAY1,
      finished_at: DAY1,
      outcome: 'died',
      ticks: 600,
      depth: 1,
      kills: 1,
      boss_kills: 0,
      level: 1,
      seconds: 10,
      hash: '0123456789abcdef',
      payout: '{}',
      runs_version: 0,
      flags: [],
      suspicious: false,
      ...over,
    })
    .execute();

const read = async (query: string) => {
  const res = await get(ctx.app, `/galaxy/api/admin/balance?${query}`, { cookie: admin.cookie });
  expect(res.statusCode, res.body).toBe(200);
  return adminBalanceSchema.parse(res.json());
};
const sectorOf = (b: AdminBalance, id: string) => b.sectors.find((s) => s.id === id);

describe('quién entra', () => {
  test('un jugador o un moderador no lo ven; un modo o unas fechas malas dan 400', async () => {
    const p = await player();
    const mod = await staff('moderator');
    for (const cookie of [p.cookie, mod.cookie]) {
      expect((await get(ctx.app, '/galaxy/api/admin/balance', { cookie })).statusCode).toBe(403);
      expect((await get(ctx.app, '/galaxy/api/admin/balance.csv', { cookie })).statusCode).toBe(403);
    }
    for (const q of ['mode=duo', 'from=2026-02-30', 'from=2026-12-09&to=2026-12-01', 'from=2024-01-01&to=2026-12-01', 'period=7d']) {
      expect((await get(ctx.app, `/galaxy/api/admin/balance?${q}`, { cookie: admin.cookie })).statusCode, q).toBe(400);
    }
  });

  test('sin fechas, los últimos 7 días; los sectores del contenido vivo salen en su orden y con su nombre', async () => {
    const b = await read('');
    const days = (Date.parse(`${b.to}T00:00:00Z`) - Date.parse(`${b.from}T00:00:00Z`)) / 86_400_000;
    expect(days).toBe(6);
    expect(b.mode).toBe('all');
    const content = await fixedConfig({}).get('content');
    expect(b.sectors.slice(0, content.sectors.length).map((s) => [s.id, s.name])).toEqual(content.sectors.map((s) => [s.id, s.name]));
  });
});

describe('las cifras', () => {
  test('cada nivel cae en su tramo y cada tramo trae sus partidas, jugadores, medianas, extracciones y Núcleos', async () => {
    const sector = sectorId();
    const [a, b, c] = [await player(), await player(), await player()];
    // 1–4: two players, 100 s and 300 s, layers 1 and 4, one extraction with 2 Núcleos.
    await run(a, sector, { account_level: 1, seconds: 100, depth: 1 });
    await run(b, sector, { account_level: 4, seconds: 300, depth: 4, outcome: 'extracted', boss_kills: 2 });
    // 5–9, 30 (and above), and the runs from before the level was kept.
    await run(a, sector, { account_level: 5, seconds: 50 });
    await run(c, sector, { account_level: 30, seconds: 1800, depth: 9, boss_kills: 1 });
    await run(c, sector, { account_level: 31, seconds: 2000, depth: 11, boss_kills: 3, outcome: 'extracted' });
    await run(b, sector, { account_level: null, seconds: 70 });
    const s = sectorOf(await read('from=2025-03-10&to=2025-03-12'), sector)!;
    expect(s.name).toBe(sector);
    expect(s.buckets.map((g) => g.bucket)).toEqual(['1-4', '5-9', '30', 'none']);
    const low = s.buckets[0]!;
    expect(low).toMatchObject({ runs: 2, players: 2, seconds: 200, depth: 2.5, extracted: 0.5, cores: 1, withCore: 0.5, causes: [] });
    expect(s.buckets[2]).toMatchObject({ runs: 2, players: 1, seconds: 1900, depth: 10, extracted: 0.5, cores: 2, withCore: 1 });
    expect(s.total).toMatchObject({ runs: 6, players: 3, extracted: 0.3333, cores: 1, withCore: 0.5 });
    expect(s.total!.seconds).toBe(200);
  });

  test('no cuentan las partidas de prueba, las que no terminaron ni las de fuera de las fechas', async () => {
    const sector = sectorId();
    const p = await player();
    await run(p, sector, { account_level: 2 });
    await run(p, sector, { account_level: 2, flags: ['debug'], suspicious: true });
    await run(p, sector, { account_level: 2, outcome: null, finished_at: null, ticks: null, depth: null, kills: null, boss_kills: null, level: null, seconds: null, hash: null, payout: null });
    await run(p, sector, { account_level: 2, started_at: new Date('2025-03-13T00:00:00Z'), finished_at: new Date('2025-03-13T00:10:00Z') });
    await run(p, sector, { account_level: 2, started_at: new Date('2025-03-09T23:59:59Z'), finished_at: new Date('2025-03-10T00:10:00Z') });
    // The first day starts at 00:00 UTC and the last one ends at 24:00.
    await run(p, sector, { account_level: 2, started_at: new Date('2025-03-10T00:00:00Z') });
    await run(p, sector, { account_level: 2, started_at: new Date('2025-03-12T23:59:59Z') });
    const s = sectorOf(await read('from=2025-03-10&to=2025-03-12'), sector)!;
    expect(s.total!.runs).toBe(3);
    expect(s.buckets).toEqual([expect.objectContaining({ bucket: '1-4', runs: 3, players: 1 })]);
  });

  test('el modo separa las partidas de una sonda de las de grupo (cada jugador cuenta)', async () => {
    const sector = sectorId();
    const [p, q] = [await player(), await player()];
    await run(p, sector, { account_level: 12 });
    const coop = await ctx.db
      .insertInto('galaxy.coop_runs')
      .values({ room_code: 'EQB234', kind: 'private', leader_id: p.id, sector, seed: '3', anomaly: null, rules: '{}', players: '[]', content_version: 0, sim_version: SIM_VERSION })
      .returning('id')
      .executeTakeFirstOrThrow();
    await run(p, sector, { account_level: 12, coop_run_id: coop.id, slot: 0, party_size: 2 });
    await run(q, sector, { account_level: 17, coop_run_id: coop.id, slot: 1, party_size: 2 });
    const range = 'from=2025-03-10&to=2025-03-10';
    expect(sectorOf(await read(range), sector)!.total!.runs).toBe(3);
    const solo = sectorOf(await read(`${range}&mode=solo`), sector)!;
    expect(solo.buckets.map((g) => [g.bucket, g.runs])).toEqual([['10-14', 1]]);
    const group = await read(`${range}&mode=coop`);
    expect(group.mode).toBe('coop');
    expect(sectorOf(group, sector)!.buckets.map((g) => [g.bucket, g.runs])).toEqual([
      ['10-14', 1],
      ['15-19', 1],
    ]);
  });

  test('las causas de la caída: las 3 más comunes de cada tramo y del sector', async () => {
    const sector = sectorId();
    const p = await player();
    const died = (cause: string, source: string | null, n: number) => Promise.all(Array.from({ length: n }, () => run(p, sector, { account_level: 8, death_cause: cause, death_source: source })));
    await died('fauna', 'crawler', 3);
    await died('shot', 'spitter', 2);
    await died('static', null, 1);
    await died('core', 'eco', 1);
    await run(p, sector, { account_level: 8, outcome: 'extracted' });
    const s = sectorOf(await read('from=2025-03-10&to=2025-03-10'), sector)!;
    expect(s.buckets[0]!.causes).toEqual([
      { cause: 'fauna', source: 'crawler', runs: 3 },
      { cause: 'shot', source: 'spitter', runs: 2 },
      { cause: 'core', source: 'eco', runs: 1 },
    ]);
    expect(s.total!.causes).toEqual(s.buckets[0]!.causes);
  });
});

describe('CSV', () => {
  test('sale con su nombre de archivo, su cabecera y una fila por sector y tramo', async () => {
    const sector = sectorId();
    const p = await player();
    await run(p, sector, { account_level: 3, seconds: 120, depth: 2 });
    const res = await get(ctx.app, '/galaxy/api/admin/balance.csv?from=2025-03-10&to=2025-03-11&mode=solo', { cookie: admin.cookie });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toBe('attachment; filename="equilibrio-solo-2025-03-10-2025-03-11.csv"');
    const lines = res.body.replace(/^\uFEFF/, '').trim().split('\n');
    expect(lines[0]).toMatch(/^sector,nombre,nivel,partidas,/);
    expect(lines.filter((l) => l.startsWith(`${sector},`))).toEqual([`${sector},${sector},todos,1,1,120,2,0,0,0,,,,,,`, `${sector},${sector},1 a 4,1,1,120,2,0,0,0,,,,,,`]);
  });
});
