import { type CoopOutcome, type RunClaim, type RunResult } from '@galaxy/shared';
import { type Kysely } from 'kysely';
import type { ConfigReader } from '../config/reader';
import type { DB } from '../db/schema';
import { runOperation } from '../economy/operations';
import { missionConfigs } from '../missions/service';
import { type LiveSink, Notices } from '../realtime/notices';
import { creditRunExtras } from '../runs/extras';
import { settleRun } from '../runs/service';
import { invalidateLeaderboard } from '../social/leaderboard';
import { invalidateTournamentRankings } from '../tournaments/scoring';
import type { CoopSlot, Gone } from './relay';
import type { RefereeView } from './view';

// Paying a co-op run (multiplayer plan, phase 6), from what the referee saw. Each player is paid on its own row, in
// its own operation (key `coop:<run>`), so paying twice (a restart, a retry) pays nothing more:
//   - the group's: depth, Cores and the shared loot of every layer × the loot factor for the players that layer
//     started with (coop.loot, by n);
//   - the player's own: its kills and level; and everything solo runs apply (daily yield, the Laboratorio's push,
//     global boosts, signals, material, components, caps);
//   - its season points × the factor for the players who launched (coop.points).
// A player who left is paid as abandoned with the loot up to when it went. An interrupted run (a restart) pays as an
// extraction of the loot so far. If a player's pay fails, the run stays «running»: the next recovery pays the ones
// still unpaid (the paid ones answer from their operation).

export interface CoopSettlement {
  coopRunId: string;
  slots: CoopSlot[];
  /** The referee as it ended (scaling step 4a: plain, from the main thread, a worker or recover()'s replay). */
  view: RefereeView;
  gone: (Gone | null)[];
  playersByLayer: number[];
  outcome: CoopOutcome;
  /** Who spent most of the run in play without moving (phase 6c): their row gets the `coop_idle` flag. */
  idle?: boolean[];
}

export interface SettleDeps {
  db: Kysely<DB>;
  config: ConfigReader;
  now: () => Date;
  log?: { error: (obj: object, msg: string) => void };
  /** Where an achievement's notice goes once a player's pay is saved (real-time notices plan). */
  live?: LiveSink;
}

// Satellite signals (SIM 1.10.0) are not shared out: every player gets each one the group picked up.
const scaled = (loot: { coins: number; dust: number; components: number; signals?: number }[], factorOf: (layer: number) => number) =>
  loot.map((l, i) => {
    const f = factorOf(i);
    return { coins: Math.floor(l.coins * f), dust: Math.floor(l.dust * f), components: Math.floor(l.components * f), signals: l.signals ?? 0 };
  });

/** Pays every player once; returns each one's result (null for a player whose pay failed, logged by the caller). */
export async function settleCoop(deps: SettleDeps, s: CoopSettlement): Promise<(RunResult | null)[]> {
  const [{ value: runs, version: runsVersion }, content, account, season, boosts, route, coop] = await Promise.all([
    deps.config.getVersioned('runs'),
    deps.config.get('content'),
    deps.config.get('account'),
    deps.config.get('season'),
    deps.config.get('boosts'),
    deps.config.get('seasonRoute'),
    deps.config.get('coop'),
  ]);
  const missions = await missionConfigs(deps.config);
  const now = deps.now();
  const summary = s.view.summary;
  const n = s.slots.length;
  const lootFactor = (layer: number) => {
    const players = s.playersByLayer[layer] ?? s.playersByLayer[s.playersByLayer.length - 1] ?? n;
    return coop.loot[Math.min(coop.loot.length, Math.max(1, players)) - 1] ?? 1;
  };
  const pointsFactor = coop.points[Math.min(coop.points.length, Math.max(1, n)) - 1] ?? 1;
  const results: (RunResult | null)[] = [];
  for (let slot = 0; slot < n; slot++) {
    const who = s.slots[slot]!;
    const gone = s.gone[slot];
    const probe = s.view.probes[slot]!;
    const outcome: RunClaim['outcome'] = gone ? 'abandoned' : s.outcome === 'died' ? 'died' : 'extracted';
    const claim: RunClaim = {
      outcome,
      ticks: gone ? gone.tick : summary.ticks,
      depth: gone ? Math.max(1, gone.loot.length) : summary.depth,
      kills: gone ? gone.kills : probe.kills,
      bossKills: gone ? gone.bossKills : summary.bossKills,
      level: gone ? gone.level : probe.level,
      loot: scaled(gone ? gone.loot : summary.loot, lootFactor),
      hash: summary.hash,
      // What brought this player down the last time (beta 1.2), from the referee's simulation.
      death: outcome === 'died' && probe.death ? { ...probe.death } : null,
      // The level cap's cards the group picked (SIM 1.28.0), from the referee: its signal goes to every player still in
      // the group at the end, like the satellites'.
      ...(!gone && summary.capLoot ? { capLoot: { ...summary.capLoot } } : {}),
    };
    const out = new Notices();
    const result = await runOperation(deps.db, who.accountId, `coop:${s.coopRunId}`, 'coop.finish', `coop:${s.coopRunId}:${slot}`, async (trx) => {
      const row = await trx.selectFrom('galaxy.runs').select(['id', 'upgrades', 'started_at', 'finished_at', 'sector', 'sector_factor']).where('id', '=', who.runRowId).forUpdate().executeTakeFirstOrThrow();
      const wallSeconds = Math.max(0, (now.getTime() - new Date(row.started_at).getTime()) / 1000);
      const r = await settleRun(
        trx,
        who.accountId,
        { run: row, claim, claimed: claim, flags: s.idle?.[slot] ? ['coop_idle'] : [], penalized: false, wallSeconds, inputs: null, pointsFactor, satellites: runs.caps.satelliteSignals, sector: { id: row.sector, factor: row.sector_factor } },
        `coop:${s.coopRunId}`,
        { runs, runsVersion, content, account, season, boosts, now },
      );
      // The teammates this player revived count for the group missions and achievements (phase 7).
      await creditRunExtras(trx, who.accountId, row.id, r, `coop:${s.coopRunId}`, { season, perPoint: route.currency.perPoint, missions, now }, { revives: probe.revives }, out);
      return r;
    }).catch((err: unknown) => {
      deps.log?.error({ err: (err as Error).name, run: s.coopRunId, slot }, 'coop_pay_failed');
      return null;
    });
    if (result) out.flush(deps.live);
    results.push(result);
  }
  if (results.some((r) => r === null)) return results;
  await deps.db
    .updateTable('galaxy.coop_runs')
    .set({ state: s.outcome === 'interrupted' ? 'interrupted' : 'ended', outcome: s.outcome, ticks: summary.ticks, depth: summary.depth, boss_kills: summary.bossKills, hash: summary.hash, ended_at: now })
    .where('id', '=', s.coopRunId)
    .where('state', '=', 'running')
    .execute();
  invalidateLeaderboard();
  invalidateTournamentRankings(s.slots.map((x) => x.accountId));
  return results;
}
