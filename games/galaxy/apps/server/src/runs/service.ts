import { randomBytes, randomInt } from 'node:crypto';
import {
  checkRun,
  parseConfig,
  dailyFactor,
  dailySegments,
  runComponents,
  runMaterial,
  runPayout,
  type FinishRunRequest,
  type AccountConfig,
  type LabConfig,
  type PlanetariumConfig,
  probeLevelBonuses,
  probeMaxLevel,
  type ProbesConfig,
  type RunResult,
  type RunsConfig,
  type RunStart,
  type SeasonConfig,
  sectorPay,
  type SectorsConfig,
  sectorStatus,
  type StartRunRequest,
  startingWeapon,
  activeBoosts,
  boostFactor,
  type RedshiftConfig,
  redshiftBonuses,
  type BoostCurrency,
  type BoostsConfig,
  type RunClaim,
  type RunFlag,
  TEST_FLAG,
} from '@galaxy/shared';
import { capLootUpTo, type Content, decodeLog, eventLootUpTo, fromBase64, logTicks, satelliteSignalsUpTo } from '@galaxy/sim';
import { type Kysely, sql } from 'kysely';
import type { DB } from '../db/schema';
import { madridDay } from '../economy/day';
import { credit, getWallet } from '../economy/wallet';
import { HttpError } from '../errors';
import { ensureHangar, relicSnapshot, sectorAccess, testedProbe } from './hangar';
import { probeLevels } from './levels';
import { accountLabEffects } from '../lab/levels';
import { redshiftRank } from '../lab/redshift';
import { planetariumXp } from '../planetarium/service';
import { creditRunProgress } from '../social/progress';
import { grantPortraits } from '../cosmetics/service';
import { type AuditActor, writeAudit } from '../audit';
import { accountLevel } from '../social/progress';
import { deathColumns } from './death';

// Starting and finishing runs (GDD §5.1, §11.3 bis, §14.7). The server seeds the run and snapshots the equipped
// relics; the result comes back once, with the recorded inputs, and is checked, paid and kept. Both run inside an
// idempotent operation (routes.ts); the config they need is read before the transaction.

export interface StartContext {
  content: Content;
  sectors: SectorsConfig;
  probes: ProbesConfig;
  lab: LabConfig;
  planetarium: PlanetariumConfig;
  contentVersion: number;
  /** The season's anomaly now (M7d-3), already checked against the content; null, none. */
  anomaly: string | null;
  /** The prestige's config (M7e-2): each rank adds its bonus to the run. */
  redshift: RedshiftConfig;
  /** The season whose Laboratorio core counts now (`labSeasonId`), or null. */
  labSeason: string | null;
  /** The account levels' thresholds (beta 1.2, E1): the player's level is snapshotted with the run. */
  account: AccountConfig;
  now: Date;
  /** An admin's test run (debug mode, 2026-11-15), started with a content draft: who started it, for the audit. */
  test?: AuditActor;
  /**
   * The test run plays a config draft (the content editor, 2026-11-16): a new sector or probe in it can be tried before
   * anyone can open or own it, so its lock and the hangar's probe do not apply.
   */
  draft?: boolean;
}

/** A run's seed: 64 random bits, in decimal. */
export function newRunSeed(): string {
  return randomBytes(8).readBigUInt64BE().toString();
}

export type LoadoutContext = Pick<StartContext, 'content' | 'probes' | 'lab' | 'planetarium' | 'redshift' | 'labSeason' | 'account'>;

/**
 * What a run snapshots of a player at its start (solo and co-op): the equipped relics, the probe's level bonuses and
 * starting weapon (GDD §6, M4b-1: a variant its level no longer opens starts as the base), the Laboratorio's stat
 * bonuses and its push on the pay (M4b-2; both cores since the shop and lab plan, F2a: a season that ends during the
 * run changes nothing), the planetarium's experience (M4c-2), the prestige's bonus (M7e-2) and the account level
 * (beta 1.2: kept with the run for «Equilibrio», and what the simulation's difficulty will follow).
 */
export async function loadoutSnapshot(trx: Kysely<DB>, accountId: string, probe: string, slots: number, ctx: LoadoutContext) {
  const relics = await relicSnapshot(trx, accountId, slots);
  const probeDef = ctx.content.probes.find((p) => p.id === probe)!;
  const saved = (await probeLevels(trx, accountId))[probe];
  const level = Math.min(saved?.level ?? 1, probeMaxLevel(ctx.probes));
  const lab = await accountLabEffects(trx, accountId, ctx.lab, ctx.labSeason);
  const xp = await planetariumXp(trx, accountId, ctx.planetarium);
  const prestige = redshiftBonuses(await redshiftRank(trx, accountId), ctx.redshift);
  const bonuses = [...probeLevelBonuses(level, ctx.probes), ...lab.bonuses, ...(xp > 0 ? [{ stat: 'xp' as const, value: xp }] : []), ...prestige];
  const weapon = startingWeapon(probeDef, level, saved?.variant ?? null, ctx.content);
  const accountLevelNow = await accountLevel(trx, accountId, ctx.account);
  return { relics, bonuses, variant: weapon === probeDef.weapon ? null : weapon, payout: lab.payout, skin: saved?.skin ?? null, accountLevel: accountLevelNow };
}

export async function startRun(trx: Kysely<DB>, accountId: string, req: StartRunRequest, key: string, ctx: StartContext): Promise<RunStart> {
  const sector = ctx.content.sectors.find((s) => s.id === req.sector);
  if (!sector) throw new HttpError(400, 'invalid_input');
  const hangar = await ensureHangar(trx, accountId);
  // The probe test comes first (GDD §12.2): no run without the starting probe it gives.
  if ((await testedProbe(trx, accountId)) === null) throw new HttpError(409, 'probe_test_required');
  const tryingDraft = !!ctx.draft && !!ctx.test;
  if ((!tryingDraft && req.probe !== hangar.probe) || !ctx.content.probes.some((p) => p.id === req.probe)) throw new HttpError(400, 'invalid_input');
  // Only an open sector (GDD §5.5, §13.1): its condition met, or the season now open (a draft's test run tries any).
  if (!tryingDraft) {
    const access = await sectorAccess(trx, accountId, ctx.probes.minRunSeconds);
    if (!sectorStatus(sector, access.stats, ctx.sectors, access.totals).unlocked) throw new HttpError(409, 'sector_locked');
  }
  const { relics, bonuses, variant, payout, skin, accountLevel: ownLevel } = await loadoutSnapshot(trx, accountId, req.probe, hangar.slots, ctx);
  // An admin's test run may play as another account level (beta 1.2, the debug mode): the run plays and replays with
  // it (`upgrades.accountLevel`), and `account_level` keeps the account's own.
  const level = ctx.test && req.accountLevel !== undefined ? req.accountLevel : ownLevel;
  const seed = newRunSeed();
  const row = await trx
    .insertInto('galaxy.runs')
    .values({
      account_id: accountId,
      seed,
      sector: req.sector,
      probe: req.probe,
      relics: JSON.stringify(relics),
      upgrades: JSON.stringify({ bonuses, variant, payout, anomaly: ctx.anomaly, skin, accountLevel: level }),
      content_version: ctx.contentVersion,
      sim_version: req.simVersion,
      start_key: key,
      started_at: ctx.now,
      // What its sector pays, fixed at the start (2026-11-16).
      sector_factor: sectorPay(ctx.sectors, req.sector),
      // The account level it starts with (beta 1.2, «Equilibrio»).
      account_level: ownLevel,
      ...(ctx.test ? { flags: [TEST_FLAG], suspicious: true } : {}),
    })
    .returning(['id', 'started_at'])
    .executeTakeFirstOrThrow();
  if (ctx.test) await writeAudit(trx, { actor: ctx.test, action: 'run.test', targetType: 'run', targetId: row.id, after: { flags: [TEST_FLAG] }, reason: 'draft' });
  return {
    id: row.id,
    seed,
    sector: req.sector,
    probe: req.probe,
    relics,
    bonuses,
    variant,
    anomaly: ctx.anomaly,
    skin,
    accountLevel: level,
    content: ctx.content,
    contentVersion: ctx.contentVersion,
    startedAt: new Date(row.started_at).toISOString(),
  };
}

/** The Laboratorio's push on a run's pay, as snapshotted at its start (none for runs started before M4b-2). */
function payoutBoost(upgrades: unknown): { coins: number; dust: number; material: number } {
  const p = (upgrades as { payout?: Partial<Record<'coins' | 'dust' | 'material', unknown>> } | null)?.payout ?? {};
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, 1) : 0);
  return { coins: n(p.coins), dust: n(p.dust), material: n(p.material) };
}

export interface FinishContext {
  runs: RunsConfig;
  runsVersion: number;
  content: Content;
  /** The account level and the season (M5a): experience and points for a run that is not suspicious. */
  account: AccountConfig;
  season: SeasonConfig;
  /** The temporary global multipliers (M6d-5): those running at the finish pay this run. */
  boosts: BoostsConfig;
  now: Date;
}

/** The most bytes of recorded inputs a run keeps (galaxy.run_inputs checks the same). */
export const MAX_INPUT_BYTES = 2_000_000;

/** The decoded log's last tick, or 400 bad_inputs. */
function inputsOf(b64: string, probes: number): { bytes: Uint8Array; lastTick: number } {
  try {
    const bytes = fromBase64(b64);
    if (bytes.length > MAX_INPUT_BYTES) throw new RangeError('bad_log');
    const log = decodeLog(bytes);
    if (log.probes !== probes) throw new RangeError('bad_log');
    return { bytes, lastTick: logTicks(log) };
  } catch {
    throw new HttpError(400, 'bad_inputs');
  }
}

/**
 * The admin's own open solo run becomes a test run (debug mode, 2026-11-15), before the debug menu changes play: it is
 * flagged and kept out of everything that pays or counts, once, with its audit trace.
 */
export async function markTestRun(trx: Kysely<DB>, actor: AuditActor, accountId: string, runId: string): Promise<void> {
  const run = await trx
    .selectFrom('galaxy.runs')
    .select(['id', 'finished_at', 'flags'])
    .where('id', '=', runId)
    .where('account_id', '=', accountId)
    .where('coop_run_id', 'is', null)
    .forUpdate()
    .executeTakeFirst();
  if (!run) throw new HttpError(404, 'run_not_found');
  if (run.finished_at) throw new HttpError(409, 'run_finished');
  if (run.flags.includes(TEST_FLAG)) return;
  const flags = [...run.flags, TEST_FLAG];
  await trx.updateTable('galaxy.runs').set({ flags, suspicious: true }).where('id', '=', run.id).execute();
  await writeAudit(trx, { actor, action: 'run.test', targetType: 'run', targetId: run.id, before: { flags: run.flags }, after: { flags }, reason: 'debug' });
}

const NO_PAY = { coins: 0, dust: 0, signals: 0, material: 0, components: 0, satellites: 0 };

/**
 * Closes a test run (debug mode, 2026-11-15) with what the client says it did, and pays and counts nothing: no day's run
 * time, no currency, no portraits, no inputs kept (the debug actions are not in them), no experience or points.
 */
async function finishTestRun(trx: Kysely<DB>, accountId: string, run: { id: string; started_at: Date | string; flags: string[] }, req: FinishRunRequest, ctx: FinishContext): Promise<RunResult> {
  const { inputs: _inputs, test: _test, ...claimed } = req;
  const wall = Math.max(0, (ctx.now.getTime() - new Date(run.started_at).getTime()) / 1000);
  const seconds = Math.max(0, Math.floor(Math.min(claimed.ticks / 60, wall)));
  const flags = run.flags.includes(TEST_FLAG) ? run.flags : [...run.flags, TEST_FLAG];
  await trx
    .updateTable('galaxy.runs')
    .set({
      finished_at: ctx.now,
      outcome: claimed.outcome,
      ticks: claimed.ticks,
      depth: claimed.depth,
      kills: claimed.kills,
      boss_kills: claimed.bossKills,
      level: claimed.level,
      seconds,
      hash: claimed.hash,
      payout: JSON.stringify({ ...NO_PAY, layers: [], share: 0, daily: [], claimed: claimed.loot, test: true }),
      runs_version: ctx.runsVersion,
      flags,
      suspicious: true,
      claim: JSON.stringify({ ticks: claimed.ticks, depth: claimed.depth, kills: claimed.kills, bossKills: claimed.bossKills, level: claimed.level }),
    })
    .where('id', '=', run.id)
    .execute();
  return {
    id: run.id,
    outcome: claimed.outcome,
    ticks: claimed.ticks,
    depth: claimed.depth,
    kills: claimed.kills,
    level: claimed.level,
    payout: { ...NO_PAY },
    breakdown: { layers: [], share: 0, daily: [] },
    wallet: await getWallet(trx, accountId),
    progress: { xp: 0, level: await accountLevel(trx, accountId, ctx.account), levelUp: false, points: 0 },
    test: true,
  };
}

export async function finishRun(trx: Kysely<DB>, accountId: string, runId: string, req: FinishRunRequest, key: string, ctx: FinishContext): Promise<RunResult> {
  const run = await trx
    .selectFrom('galaxy.runs')
    .select(['id', 'sector', 'started_at', 'finished_at', 'upgrades', 'seed', 'content_version', 'flags', 'sector_factor'])
    .where('id', '=', runId)
    .where('account_id', '=', accountId)
    // A co-op player's row is paid by its run (coop/settle.ts), never through the solo finish.
    .where('coop_run_id', 'is', null)
    .forUpdate()
    .executeTakeFirst();
  if (!run) throw new HttpError(404, 'run_not_found');
  if (run.finished_at) throw new HttpError(409, 'run_finished');
  const startedAt = new Date(run.started_at).getTime();
  if ((ctx.now.getTime() - startedAt) / 1000 > ctx.runs.expireHours * 3600) throw new HttpError(410, 'run_expired');
  // A test run (debug mode): flagged on the server, or given up by the client (a resend after its session lapsed too).
  if (req.test || run.flags.includes(TEST_FLAG)) return finishTestRun(trx, accountId, run, req, ctx);
  // Real time is counted once: a run that overlaps another finished one only has the time since that finish.
  const overlap = await trx
    .selectFrom('galaxy.runs')
    .select((eb) => eb.fn.max('finished_at').as('last'))
    .where('account_id', '=', accountId)
    .where('id', '<>', run.id)
    .where('finished_at', '>', new Date(startedAt))
    // A test run's time is not real play: it never shortens another run's.
    .where(sql<boolean>`not (${TEST_FLAG} = any(flags))`)
    .executeTakeFirst();
  const from = overlap?.last ? Math.max(startedAt, new Date(overlap.last).getTime()) : startedAt;
  const wallSeconds = Math.max(0, (ctx.now.getTime() - from) / 1000);
  const { bytes, lastTick } = inputsOf(req.inputs, 1);

  const { inputs: _inputs, test: _test, ...claimed } = req;
  const sector = ctx.content.sectors.find((s) => s.id === run.sector);
  // A solo run is not replayed here: its satellites and its in-run events (2026-11-16) are bounded by the ones its seed
  // had in the layers it reached and whose time had come in the ticks it played, with the content it started with.
  const started = await contentAt(trx, run.content_version, ctx.content);
  const layerSeconds = started.sectors.find((s) => s.id === run.sector)?.layerSeconds ?? sector?.layerSeconds ?? 300;
  const bonus = (depth: number, ticks: number) => eventLootUpTo(String(run.seed), started, run.sector, { depth, ticks, layerSeconds });
  // The level cap's cards (SIM 1.28.0): bounded by the claimed level and the time, with the content it started with.
  const capLoot = (level: number, ticks: number) => capLootUpTo(started, level, ticks);
  const check = checkRun(claimed, { wallSeconds, layerSeconds: sector?.layerSeconds ?? 300, cfg: ctx.runs, logTicks: lastTick, bonus, capLoot });
  const satellites = satelliteSignalsUpTo(String(run.seed), started.satellites, { depth: check.claim.depth, ticks: check.claim.ticks, layerSeconds });
  return settleRun(trx, accountId, { run, claim: check.claim, claimed, flags: check.flags, penalized: check.penalized, wallSeconds, inputs: bytes, pointsFactor: 1, satellites, sector: { id: run.sector, factor: run.sector_factor } }, key, ctx);
}

const contentCache = new Map<number, Content>();

/**
 * The content a run started with: its version in the history (kept: versions never change), the defaults for version
 * 0 (as the replays do), or today's when that version is gone or no longer reads.
 */
async function contentAt(trx: Kysely<DB>, version: number, today: Content): Promise<Content> {
  if (version <= 0) return parseConfig('content', {});
  const kept = contentCache.get(version);
  if (kept) return kept;
  const row = await trx.selectFrom('galaxy.game_config_versions').select('data').where('key', '=', 'content').where('version', '=', version).executeTakeFirst();
  if (!row) return today;
  try {
    const content = parseConfig('content', row.data);
    if (contentCache.size > 32) contentCache.clear();
    contentCache.set(version, content);
    return content;
  } catch {
    return today;
  }
}

/** What a run is paid on: its row, the figures kept (and those sent), the checks' verdict and its real time. */
export interface SettleInput {
  run: { id: string; upgrades: unknown };
  claim: RunClaim;
  /** What the client sent (solo) or the referee saw (co-op), before any clipping. */
  claimed: RunClaim;
  flags: RunFlag[];
  penalized: boolean;
  wallSeconds: number;
  /** The run's recorded inputs (solo); a co-op run keeps its log in coop_run_inputs. */
  inputs: Uint8Array | null;
  /** The factor on its season points (co-op: by the number of players, multiplayer plan). */
  pointsFactor: number;
  /** What its sector pays, as snapshotted at its start (2026-11-16): loot, material, components and points. */
  sector: { id: string; factor: number };
  /**
   * The most satellite signals this run can be paid (SIM 1.10.0): solo, the ones its seed had up to its depth; co-op,
   * the referee's simulation is the run itself (each player gets every signal, no share).
   */
  satellites: number;
}

/**
 * Pays a finished run and keeps it (solo and co-op): the day's run time and its yield, the loot by layer, signals,
 * material and components, the row's figures, the inputs and the account's progress.
 */
export async function settleRun(trx: Kysely<DB>, accountId: string, s: SettleInput, key: string, ctx: FinishContext): Promise<RunResult> {
  const { run, claim, claimed, wallSeconds } = s;
  const check = { flags: s.flags, penalized: s.penalized };
  const seconds = Math.max(0, Math.floor(Math.min(claim.ticks / 60, wallSeconds)));

  // The day's run time, locked: two runs finishing at once cannot both claim the full rate.
  const day = madridDay(ctx.now);
  await trx.insertInto('galaxy.run_days').values({ account_id: accountId, day, seconds: 0 }).onConflict((oc) => oc.columns(['account_id', 'day']).doNothing()).execute();
  const today = await trx.selectFrom('galaxy.run_days').select('seconds').where('account_id', '=', accountId).where('day', '=', day).forUpdate().executeTakeFirstOrThrow();
  const segments = dailySegments(today.seconds, seconds, ctx.runs);
  const factor = dailyFactor(segments);
  await trx
    .updateTable('galaxy.run_days')
    .set({ seconds: sql`seconds + ${seconds}` })
    .where('account_id', '=', accountId)
    .where('day', '=', day)
    .execute();

  const boost = payoutBoost(run.upgrades);
  // The global multipliers running now (M6d-5), before the per-run caps; the signal chance never above 1.
  const boosted = activeBoosts(ctx.boosts, ctx.now).map((b) => ({ id: b.id, name: b.name, currency: b.currency, factor: b.factor }));
  const global = (c: BoostCurrency) => boostFactor(ctx.boosts, c, ctx.now);
  const pay = runPayout(claim, ctx.runs, factor, check.penalized, boost, { coins: global('coins'), dust: global('dust') }, s.sector.factor);
  // More satellite signals claimed than the run could have had (SIM 1.10.0): an honest client never does that. The
  // bags also hold the level cap's signals (SIM 1.28.0, `capLoot`, already bounded): they are not the satellites'.
  const inBags = claim.loot.reduce((n, l) => n + (l.signals ?? 0), 0);
  const fromLevels = Math.min(claim.capLoot?.signals ?? 0, inBags);
  const picked = inBags - fromLevels;
  const flags = [...check.flags, ...(pay.capped ? ['payout_cap' as const] : []), ...(picked > s.satellites ? ['satellite_cap' as const] : [])];
  let signals = 0;
  const chance = Math.min(1, ctx.runs.signalChancePerBoss * factor * global('signal'));
  for (let k = 0; k < claim.bossKills; k++) if (randomInt(1_000_000) < chance * 1_000_000) signals++;
  // The abandoned satellites' signals (SIM 1.10.0): what was picked up, within the run's bound and the cap; a run that
  // cheated gets none.
  const fromSatellites = s.penalized ? 0 : Math.max(0, Math.min(picked, s.satellites, ctx.runs.caps.satelliteSignals));
  signals += fromSatellites + (s.penalized ? 0 : fromLevels);
  const ref = { run: run.id };
  if (pay.coins > 0) await credit(trx, accountId, 'coins', pay.coins, 'run', ref, key);
  if (pay.dust > 0) await credit(trx, accountId, 'dust', pay.dust, 'run', ref, key);
  if (signals > 0) await credit(trx, accountId, 'signal', signals, 'run', ref, key);
  // Raw material for the station's refinery (GDD §10.3), paid like the loot.
  const material = runMaterial(claim, ctx.runs, factor, check.penalized, boost.material, global('material'), s.sector.factor);
  if (material > 0) await credit(trx, accountId, 'material', material, 'run', ref, key);
  // Components from the breakable props (SIM 1.7.0), paid like the material.
  const components = runComponents(claim, ctx.runs, factor, check.penalized, global('material'), s.sector.factor);
  if (components > 0) await credit(trx, accountId, 'components', components, 'run', ref, key);

  // `levels`: the signals of the level cap's cards (SIM 1.28.0), only when there were any.
  const levelSignals = s.penalized ? 0 : fromLevels;
  const payout = { coins: pay.coins, dust: pay.dust, signals, material, components, satellites: fromSatellites, ...(levelSignals ? { levels: levelSignals } : {}) };
  await trx
    .updateTable('galaxy.runs')
    .set({
      finished_at: ctx.now,
      outcome: claim.outcome,
      ticks: claim.ticks,
      depth: claim.depth,
      kills: claim.kills,
      boss_kills: claim.bossKills,
      level: claim.level,
      seconds,
      hash: claim.hash,
      payout: JSON.stringify({ ...payout, layers: pay.layers, share: pay.share, daily: segments, claimed: claimed.loot, boosts: boosted, sector: s.sector }),
      runs_version: ctx.runsVersion,
      flags,
      suspicious: flags.length > 0,
      // What the client sent, next to what was kept: the replayer plays to these ticks and compares against them.
      claim: JSON.stringify({ ticks: claimed.ticks, depth: claimed.depth, kills: claimed.kills, bossKills: claimed.bossKills, level: claimed.level }),
      ...deathColumns(claim.outcome, claimed.death),
    })
    .where('id', '=', run.id)
    .execute();
  if (s.inputs) await trx.insertInto('galaxy.run_inputs').values({ run_id: run.id, inputs: Buffer.from(s.inputs) }).execute();
  // The Núcleos it beat give their portraits the first time (Nov plan C2); never from a run the checks doubted.
  if (claim.bossKills > 0 && flags.length === 0) {
    const row = await trx.selectFrom('galaxy.runs').select('sector').where('id', '=', run.id).executeTakeFirst();
    const sector = row ? ctx.content.sectors.find((x) => x.id === row.sector) : undefined;
    if (sector) await grantPortraits(trx, accountId, { boss: sector.boss, deepBoss: sector.deepBoss, depth: claim.depth, bossKills: claim.bossKills });
  }
  const progress = await creditRunProgress(
    trx,
    accountId,
    { seconds, depth: claim.depth, bossKills: claim.bossKills, outcome: claim.outcome, suspicious: flags.length > 0 },
    { account: ctx.account, season: ctx.season },
    ctx.now,
    s.pointsFactor,
    s.sector.factor,
  );

  return {
    id: run.id,
    outcome: claim.outcome,
    ticks: claim.ticks,
    depth: claim.depth,
    kills: claim.kills,
    level: claim.level,
    payout,
    breakdown: { layers: pay.layers, share: pay.share, daily: segments, boosts: boosted, sector: s.sector, ...(claim.capLoot && claim.capLoot.picks > 0 ? { capLoot: { ...claim.capLoot } } : {}) },
    wallet: await getWallet(trx, accountId),
    progress,
  };
}
