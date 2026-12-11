import { randomUUID } from 'node:crypto';
import { type AdminRunList, type AdminStats, type FinishRunRequest, PROBE_TEST, type Role, type RunResult, type RunStart, TEST_FLAG, type Wallet } from '@galaxy/shared';
import { DEFAULT_CONTENT, encodeLog, SIM_VERSION, toBase64 } from '@galaxy/sim';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createAdminViaCli, get, post, put, sessionCookie, testApp, totpNow, uniqueName } from '../helpers';

// Test runs of the admin debug mode (2026-11-15): an admin's solo run becomes a test run when the debug menu changes
// play (POST /runs/:id/test) or starts as one (a content draft, POST /runs with test). A test run pays nothing, counts
// for nothing (season, missions, ranking, unlocks, the panel's statistics) and leaves an audit trace.

let clock = new Date(Date.now() - 3_600_000);
type Ctx = Awaited<ReturnType<typeof testApp>>;
let ctx: Ctx;
beforeAll(async () => {
  ctx = await testApp({ now: () => clock });
});
afterAll(() => ctx.close());

const answers = PROBE_TEST.questions.map((q) => q.answers.indexOf('lumen' as never));

async function player() {
  const username = uniqueName('tst');
  const res = await post(ctx.app, '/galaxy/api/auth/register', { username, password: 'una-clave-larga' });
  const cookie = sessionCookie(res);
  await post(ctx.app, '/galaxy/api/probe-test', { answers }, { cookie });
  return { cookie, username, id: (res.json() as { id: string }).id };
}

async function staff(role: Role) {
  const { username, password, totpSecret } = await createAdminViaCli(ctx.db, role);
  const login = await post(ctx.app, '/galaxy/api/auth/login', { username, password });
  const res = await post(ctx.app, '/galaxy/api/auth/totp', { challenge: login.json().challenge, code: totpNow(totpSecret, clock) });
  expect(res.statusCode).toBe(200);
  const cookie = sessionCookie(res);
  await post(ctx.app, '/galaxy/api/probe-test', { answers }, { cookie });
  const id = (await ctx.db.selectFrom('galaxy.accounts').select('id').where('username', '=', username).executeTakeFirstOrThrow()).id;
  return { cookie, username, id };
}

const start = (cookie: string, test?: true) =>
  post(ctx.app, '/galaxy/api/runs', { sector: 'outer-nebula', probe: 'lumen', simVersion: SIM_VERSION, ...(test ? { test } : {}) }, { cookie, headers: { 'idempotency-key': randomUUID() } });
const markTest = (cookie: string, id: string) => post(ctx.app, `/galaxy/api/runs/${id}/test`, {}, { cookie });
const finish = (cookie: string, id: string, body: FinishRunRequest) => post(ctx.app, `/galaxy/api/runs/${id}/finish`, body, { cookie, headers: { 'idempotency-key': randomUUID() } });
const wallet = async (cookie: string) => (await get(ctx.app, '/galaxy/api/gacha', { cookie })).json().wallet as Wallet;
const row = (id: string) => ctx.db.selectFrom('galaxy.runs').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
const audits = (id: string) => ctx.db.selectFrom('galaxy.admin_audit_log').select(['action', 'reason', 'actor_id']).where('target_id', '=', id).orderBy('id').execute();

const INPUTS = toBase64(encodeLog({ probes: 1, events: [1, 0, 0, 127, 0, -1] }));
const body = (over: Partial<FinishRunRequest> = {}): FinishRunRequest => ({
  outcome: 'extracted',
  ticks: 6 * 3600,
  depth: 2,
  kills: 900,
  bossKills: 1,
  level: 20,
  loot: [{ coins: 40, dust: 12 }, { coins: 30, dust: 9 }],
  hash: '0123456789abcdef',
  inputs: INPUTS,
  ...over,
});

/** Everything a paid run would have touched for this account: wallet, the day's run time, experience and the ledger. */
async function trail(accountId: string, cookie: string, runId: string) {
  // The wallet first: its first read can credit the welcome signals, which is not the run's doing.
  const purse = await wallet(cookie);
  const days = await ctx.db.selectFrom('galaxy.run_days').select('seconds').where('account_id', '=', accountId).execute();
  const xp = await ctx.db.selectFrom('galaxy.account_xp').select('xp').where('account_id', '=', accountId).executeTakeFirst();
  const ledger = await ctx.db.selectFrom('galaxy.ledger').select('id').where('account_id', '=', accountId).execute();
  const inputs = await ctx.db.selectFrom('galaxy.run_inputs').select('run_id').where('run_id', '=', runId).execute();
  return { wallet: purse, days: days.map((d) => Number(d.seconds)), xp: Number(xp?.xp ?? 0), ledger: ledger.length, inputs: inputs.length };
}

let admin: Awaited<ReturnType<typeof staff>>;
/** An admin with no run at all, logged in before the clock moves on (its TOTP session is dated by it). */
let fresh: Awaited<ReturnType<typeof staff>>;
/** An admin who tries config drafts (the content editor, 2026-11-16), logged in before the clock moves on too. */
let drafter: Awaited<ReturnType<typeof staff>>;
beforeAll(async () => {
  admin = await staff('admin');
  fresh = await staff('admin');
  drafter = await staff('admin');
});

describe('quién puede', () => {
  test('empezar de prueba o marcar una incursión pide admin con doble factor', async () => {
    const p = await player();
    expect((await start(p.cookie, true)).statusCode).toBe(403);
    const mod = await staff('moderator');
    expect((await start(mod.cookie, true)).statusCode).toBe(403);
    // An admin role without a TOTP session (the role given to an account already logged in) is not enough.
    await ctx.db.insertInto('galaxy.account_roles').values({ account_id: p.id, role: 'admin' }).execute();
    expect((await start(p.cookie, true)).statusCode).toBe(403);
    const run = (await start(p.cookie)).json() as RunStart;
    expect((await markTest(p.cookie, run.id)).statusCode).toBe(403);
  });
});

describe('empezar de prueba', () => {
  test('la fila nace marcada y queda en la auditoría', async () => {
    const res = await start(admin.cookie, true);
    expect(res.statusCode).toBe(200);
    const run = res.json() as RunStart;
    const r = await row(run.id);
    expect(r.flags).toContain('debug');
    expect(r.suspicious).toBe(true);
    expect(await audits(run.id)).toEqual([{ action: 'run.test', reason: 'draft', actor_id: admin.id }]);
  });
});

// Beta 1.2 (SIM 1.24.0): the run plays as the account's level, which an admin's test run may change.
describe('nivel de cuenta', () => {
  const startAs = (cookie: string, extra: Record<string, unknown>) =>
    post(ctx.app, '/galaxy/api/runs', { sector: 'outer-nebula', probe: 'lumen', simVersion: SIM_VERSION, ...extra }, { cookie, headers: { 'idempotency-key': randomUUID() } });

  test('una incursión normal juega con el nivel de la cuenta y lo guarda', async () => {
    const p = await player();
    const run = (await startAs(p.cookie, {})).json() as RunStart;
    expect(run.accountLevel).toBe(1);
    expect(await row(run.id)).toMatchObject({ upgrades: { accountLevel: 1 }, account_level: 1 });
  });

  test('solo una incursión de prueba elige otro nivel: juega y se repite con él, y la fila guarda el de la cuenta', async () => {
    const p = await player();
    expect((await startAs(p.cookie, { accountLevel: 20 })).statusCode).toBe(400);
    expect((await startAs(p.cookie, { accountLevel: 20, test: true })).statusCode).toBe(403);
    const res = await startAs(admin.cookie, { accountLevel: 20, test: true });
    expect(res.statusCode).toBe(200);
    const run = res.json() as RunStart;
    expect(run.accountLevel).toBe(20);
    // «Equilibrio» reads the column, the replay the upgrades (beta 1.2): the admin's own level stays in the column.
    expect(await row(run.id)).toMatchObject({ upgrades: { accountLevel: 20 }, account_level: 1 });
  });
});

describe('marcar una incursión empezada', () => {
  test('marca una vez, aunque se pida dos, y solo la propia, en solitario y sin terminar', async () => {
    const run = (await start(admin.cookie)).json() as RunStart;
    const first = await markTest(admin.cookie, run.id);
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ id: run.id, test: true });
    expect((await markTest(admin.cookie, run.id)).statusCode).toBe(200);
    expect(await audits(run.id)).toEqual([{ action: 'run.test', reason: 'debug', actor_id: admin.id }]);
    const r = await row(run.id);
    expect(r.flags.filter((f) => f === 'debug')).toHaveLength(1);
    expect(r.suspicious).toBe(true);

    const p = await player();
    const theirs = (await start(p.cookie)).json() as RunStart;
    expect((await markTest(admin.cookie, theirs.id)).statusCode).toBe(404);
    expect((await markTest(admin.cookie, randomUUID())).statusCode).toBe(404);

    const done = (await start(admin.cookie)).json() as RunStart;
    clock = new Date(clock.getTime() + 13 * 60_000);
    expect((await finish(admin.cookie, done.id, body())).statusCode).toBe(200);
    expect((await markTest(admin.cookie, done.id)).statusCode).toBe(409);
  });
});

describe('terminar una incursión de prueba', () => {
  test('no paga nada ni deja rastro de paga, y la fila queda cerrada y marcada', async () => {
    const run = (await start(admin.cookie)).json() as RunStart;
    clock = new Date(clock.getTime() + 13 * 60_000);
    expect((await markTest(admin.cookie, run.id)).statusCode).toBe(200);
    const before = await trail(admin.id, admin.cookie, run.id);
    const res = await finish(admin.cookie, run.id, body({ test: true }));
    expect(res.statusCode).toBe(200);
    const r = res.json() as RunResult;
    expect(r.test).toBe(true);
    expect(r.payout).toEqual({ coins: 0, dust: 0, signals: 0, material: 0, components: 0, satellites: 0 });
    expect(r.progress).toMatchObject({ xp: 0, levelUp: false, points: 0 });
    expect(await trail(admin.id, admin.cookie, run.id)).toEqual(before);
    const kept = await row(run.id);
    expect(kept.finished_at).not.toBeNull();
    expect(kept.outcome).toBe('extracted');
    expect(kept.depth).toBe(2);
    expect(kept.flags).toContain('debug');
    expect(kept.suspicious).toBe(true);
  });

  test('fila marcada sin test en el cuerpo no paga', async () => {
    const run = (await start(admin.cookie)).json() as RunStart;
    clock = new Date(clock.getTime() + 13 * 60_000);
    await markTest(admin.cookie, run.id);
    const before = await trail(admin.id, admin.cookie, run.id);
    const r = (await finish(admin.cookie, run.id, body())).json() as RunResult;
    expect(r.test).toBe(true);
    expect(await trail(admin.id, admin.cookie, run.id)).toEqual(before);
  });

  test('finish de un no admin con test=true no paga', async () => {
    const p = await player();
    const run = (await start(p.cookie)).json() as RunStart;
    clock = new Date(clock.getTime() + 13 * 60_000);
    const before = await trail(p.id, p.cookie, run.id);
    const res = await finish(p.cookie, run.id, body({ test: true }));
    expect(res.statusCode).toBe(200);
    expect((res.json() as RunResult).test).toBe(true);
    expect(await trail(p.id, p.cookie, run.id)).toEqual(before);
    expect((await row(run.id)).flags).toContain('debug');
  });

  test('una incursión normal sigue pagando como siempre', async () => {
    const p = await player();
    const run = (await start(p.cookie)).json() as RunStart;
    clock = new Date(clock.getTime() + 13 * 60_000);
    const r = (await finish(p.cookie, run.id, body())).json() as RunResult;
    expect(r.test).toBeUndefined();
    expect(r.payout.coins).toBeGreaterThan(0);
  });
});

describe('el panel', () => {
  test('las estadísticas no cuentan las incursiones de prueba', async () => {
    const stats = async () => (await get(ctx.app, '/galaxy/api/admin/stats?period=24h', { cookie: admin.cookie })).json() as AdminStats;
    const total = (s: AdminStats) => s.runs.buckets.reduce((a, b) => a + b.count, 0);
    const before = await stats();
    const run = (await start(admin.cookie, true)).json() as RunStart;
    clock = new Date(clock.getTime() + 13 * 60_000);
    await finish(admin.cookie, run.id, body());
    const after = await stats();
    expect(total(after)).toBe(total(before));
    expect(after.runs.outcomes).toEqual(before.runs.outcomes);
  });

  test('la lista de sospechosas las deja fuera y no se pueden desmarcar', async () => {
    const run = (await start(admin.cookie, true)).json() as RunStart;
    clock = new Date(clock.getTime() + 13 * 60_000);
    await finish(admin.cookie, run.id, body());
    const all = (await get(ctx.app, `/galaxy/api/admin/runs?player=${admin.username}`, { cookie: admin.cookie })).json() as AdminRunList;
    expect(all.runs.find((r) => r.id === run.id)?.flags).toContain('debug');
    const flagged = (await get(ctx.app, `/galaxy/api/admin/runs?player=${admin.username}&suspicious=true`, { cookie: admin.cookie })).json() as AdminRunList;
    expect(flagged.runs.some((r) => r.id === run.id)).toBe(false);
    const res = await post(ctx.app, `/galaxy/api/admin/runs/${run.id}/mark`, { suspicious: false, reason: 'Era buena' }, { cookie: admin.cookie });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('run_test');
  });
});

// A test run is not play (pending minor from the debug mode, 2026-11-16): it does not tick the first run of the
// onboarding, nor finish the tutorial for an account that had none.
describe('una incursión de prueba no cuenta como jugada', () => {
  test('ni para la primera incursión del inicio ni para el tutorial', async () => {
    const run = (await start(fresh.cookie, true)).json() as RunStart;
    clock = new Date(clock.getTime() + 13 * 60_000);
    expect((await finish(fresh.cookie, run.id, body())).statusCode).toBe(200);
    expect((await get(ctx.app, '/galaxy/api/onboarding', { cookie: fresh.cookie })).json()).toMatchObject({ firstRun: false });
    // An admin's tutorial starts skipped; what matters is that the test run did not make it «done».
    expect((await get(ctx.app, '/galaxy/api/tutorial', { cookie: fresh.cookie })).json().status).not.toBe('done');
  });
});

// The content editor (2026-11-16, P2): a test run may play a config draft — the draft over what is live, a new sector of
// it included (before anyone can open it). Admins only, and only as a test run.
describe('una incursión de prueba con un borrador', () => {
  test('juega el contenido del borrador, también un sector nuevo que nadie tiene abierto', async () => {
    const a = drafter;
    const draft = (await post(ctx.app, '/galaxy/api/admin/config-drafts', { title: 'Sector de prueba' }, { cookie: a.cookie })).json() as { id: string };
    const sector = { ...DEFAULT_CONTENT.sectors[0]!, id: 'draft-sector', name: 'Sector del borrador' };
    expect((await put(ctx.app, `/galaxy/api/admin/config-drafts/${draft.id}/field`, { key: 'content', field: 'sectors', value: [...DEFAULT_CONTENT.sectors, sector], revision: 0 }, { cookie: a.cookie })).statusCode).toBe(200);
    expect((await put(ctx.app, `/galaxy/api/admin/config-drafts/${draft.id}/field`, { key: 'content', field: 'hitCap', value: 0.33, revision: 1 }, { cookie: a.cookie })).statusCode).toBe(200);
    const res = await post(
      ctx.app,
      '/galaxy/api/runs',
      { sector: 'draft-sector', probe: 'lumen', simVersion: SIM_VERSION, test: true, draft: draft.id },
      { cookie: a.cookie, headers: { 'idempotency-key': randomUUID() } },
    );
    expect(res.statusCode).toBe(200);
    const run = res.json() as RunStart;
    expect(run.sector).toBe('draft-sector');
    expect(run.content.hitCap).toBe(0.33);
    expect((await row(run.id)).flags).toContain(TEST_FLAG);
  });

  test('sin «prueba» no vale, y un jugador no puede', async () => {
    const a = drafter;
    const draft = (await post(ctx.app, '/galaxy/api/admin/config-drafts', { title: 'Sin prueba' }, { cookie: a.cookie })).json() as { id: string };
    const send = (cookie: string, extra: object) =>
      post(ctx.app, '/galaxy/api/runs', { sector: 'outer-nebula', probe: 'lumen', simVersion: SIM_VERSION, draft: draft.id, ...extra }, { cookie, headers: { 'idempotency-key': randomUUID() } });
    expect((await send(a.cookie, {})).statusCode).toBe(400);
    const p = await player();
    expect((await send(p.cookie, { test: true })).statusCode).toBe(403);
  });
});

