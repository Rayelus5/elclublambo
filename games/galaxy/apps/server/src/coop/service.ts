import { activeAnomaly, type CoopClientMessage, sectorPay, type CoopOutcome, type CoopPlayer, coopRulesOf, type LiveEvent, parseConfig } from '@galaxy/shared';
import { type Content, SIM_VERSION } from '@galaxy/sim';
import { type Kysely, sql } from 'kysely';
import type { ConfigReader } from '../config/reader';
import type { DB } from '../db/schema';
import { inTransaction } from '../db/tx';
import { HttpError } from '../errors';
import { labSeasonId } from '../lab/levels';
import { ensureHangar, testedProbe } from '../runs/hangar';
import { loadoutSnapshot, newRunSeed } from '../runs/service';
import type { RefereePool } from '../referee/pool';
import { type CoopReplayer, inlineCoopReplayer } from '../referee/replay-thread';
import { SERVER_GONE_MS } from '../servers';
import { leavesToUndo } from './leaves';
import type { LiveRun } from './live-run';
import { CoopRun, type CoopRunBase, type CoopSlot, type PlaySocket, type RunEnding, type RunSnapshot, START_GATE, type StartGate } from './relay';
import type { Room } from './rooms';
import { settleCoop } from './settle';

// The co-op runs of this server (multiplayer plan, phase 6): launching a room's run (every player's probe snapshotted
// like a solo run's, one row each), the clock that closes their ticks, saving their logs every few seconds, paying
// them when they end, and paying the ones a restart left behind (from their last saved log). With referee threads
// (scaling step 4a) a run's referee plays in a worker (RemoteRun) and this clock only saves; without, here (CoopRun).

const CLOCK_MS = 16;
/** With only runs in threads, the clock here just saves their logs (scaling step 4a minors): no need for 60 turns a second. */
const SAVE_CLOCK_MS = 1_000;
const SAVE_EVERY_MS = 5_000;
/** A run whose log was not saved for this long belongs to no live server: it is paid as interrupted. */
const ORPHAN_MS = 30_000;
const INLINE_REPLAYER = inlineCoopReplayer();
const RECOVER_EVERY_MS = 60_000;

export interface CoopDeps {
  db: Kysely<DB>;
  config: ConfigReader;
  now?: () => Date;
  log?: { error: (obj: object, msg: string) => void; info: (obj: object, msg: string) => void };
  /** Pay orphaned runs at start and every minute (off in tests, which call recover() themselves). */
  autoRecover?: boolean;
  /** How a run's start waits for its players and counts down (relay.ts START_GATE; shorter in tests). */
  startGate?: StartGate;
  /** The referee threads (scaling step 4a); none: every referee plays on the main thread. */
  referees?: RefereePool | null;
  /** Who replays a lost run to pay it (production: a thread of its own; by default, the calling thread). */
  replayer?: CoopReplayer;
  /**
   * This server's id (galaxy.servers, servers.ts): its runs carry it, and recover() leaves alone the stale runs of a
   * server that still beats (blue/green minors M10). None: runs without an owner, paid by today's rule.
   */
  serverId?: string;
}

export class CoopService {
  private readonly runs = new Map<string, LiveRun>();
  private readonly ends = new Map<string, { promise: Promise<void>; resolve: () => void }>();
  private readonly savedAt = new Map<string, number>();
  private readonly saving = new Set<string>();
  private clock: NodeJS.Timeout | null = null;
  private clockMs = 0;
  /** The left_at written for each run's on-purpose leaves (slot → when), undone at the end if the referee never saw them. */
  private readonly leaves = new Map<string, Map<number, Date>>();
  private recovery: NodeJS.Timeout | null = null;
  private firstRecovery: NodeJS.Timeout | null = null;
  private readonly now: () => Date;
  /** Told when a run ended, with its room (the room routes wait again and tell its members). */
  onRunEnded: (roomId: string, runId: string) => Promise<void> = async () => {};
  /** Tells an account something on its live socket (phase 6c: the result of a run it had left). */
  notify: (accountId: string, event: LiveEvent) => void = () => {};

  constructor(private readonly deps: CoopDeps) {
    this.now = deps.now ?? (() => new Date());
    if (deps.autoRecover) {
      const recover = () => void this.recover(this.now()).catch((err) => this.deps.log?.error({ err: (err as Error).name }, 'coop_recover_failed'));
      this.firstRecovery = setTimeout(recover, 5_000);
      this.firstRecovery.unref();
      this.recovery = setInterval(recover, RECOVER_EVERY_MS);
      this.recovery.unref();
    }
  }

  /** No more recovery passes, the first one included (a draining process leaves orphans to the new one; jobs.ts). */
  stopRecovery(): void {
    if (this.firstRecovery) clearTimeout(this.firstRecovery);
    if (this.recovery) clearInterval(this.recovery);
    this.firstRecovery = null;
    this.recovery = null;
  }

  /** This server's id in galaxy.servers (blue/green minors M10); null without one. */
  get serverId(): string | null {
    return this.deps.serverId ?? null;
  }

  get(runId: string): LiveRun | null {
    return this.runs.get(runId) ?? null;
  }

  size(): number {
    return this.runs.size;
  }

  /**
   * The group runs playing now, for the admin's server load (2026-11-17): how many, their players with the run open, the
   * share of a CPU core their referees take together, the worst step's p99 (ms) and the referee threads (0: the main).
   */
  liveStats(): { runs: number; connected: number; coreShare: number; p99: number; workers: number } {
    let runs = 0;
    let connected = 0;
    let coreShare = 0;
    let p99 = 0;
    for (const run of this.runs.values()) {
      if (run.ended) continue;
      runs++;
      connected += run.connectedCount();
      const cpu = run.cpu();
      coreShare += cpu.coreShare;
      p99 = Math.max(p99, cpu.p99);
    }
    return { runs, connected, coreShare, p99, workers: this.deps.referees?.size() ?? 0 };
  }

  /**
   * Launches a room's run: every member's hangar probe and loadout snapshotted, the run and one row per player kept,
   * and the clock started a moment later. The room's checks (leader, everyone ready, sector) are the caller's.
   */
  async launch(room: Room): Promise<string> {
    const features = await this.deps.config.get('features');
    if (!features.coop) throw new HttpError(403, 'coop_disabled');
    if (!features.runs) throw new HttpError(503, 'runs_disabled');
    const [{ value: content, version: contentVersion }, probes, lab, planetarium, redshift, season, coopCfg, sectorsCfg, account] = await Promise.all([
      this.deps.config.getVersioned('content'),
      this.deps.config.get('probes'),
      this.deps.config.get('lab'),
      this.deps.config.get('planetarium'),
      this.deps.config.get('redshift'),
      this.deps.config.get('season'),
      this.deps.config.get('coop'),
      this.deps.config.get('sectors'),
      this.deps.config.get('account'),
    ]);
    const now = this.now();
    const anomaly = activeAnomaly(season, content, now)?.id ?? null;
    const labSeason = labSeasonId(lab, season, now);
    const rules = coopRulesOf(coopCfg);
    const seed = newRunSeed();
    const members = [...room.members].sort((a, b) => a.joinedAt - b.joinedAt);
    const n = members.length;
    const pointsFactor = coopCfg.points[n - 1] ?? 1;
    const { id, slots, players } = await inTransaction(this.deps.db, async (trx) => {
      const players: CoopPlayer[] = [];
      const snapshots: { accountId: string; payout: unknown; accountLevel: number }[] = [];
      for (const m of members) {
        if ((await testedProbe(trx, m.accountId)) === null) throw new HttpError(409, 'probe_test_required');
        const hangar = await ensureHangar(trx, m.accountId);
        const snap = await loadoutSnapshot(trx, m.accountId, hangar.probe, hangar.slots, { content, probes, lab, planetarium, redshift, labSeason, account });
        // Its account level at launch (beta 1.2, SIM 1.24.0): the group's average gives the fauna more life.
        players.push({ username: m.username, probe: hangar.probe, relics: snap.relics, bonuses: snap.bonuses, variant: snap.variant, skin: snap.skin, accountLevel: snap.accountLevel });
        snapshots.push({ accountId: m.accountId, payout: snap.payout, accountLevel: snap.accountLevel });
      }
      const row = await trx
        .insertInto('galaxy.coop_runs')
        .values({
          room_code: room.code,
          kind: room.kind,
          leader_id: room.leader,
          sector: room.sector,
          seed,
          anomaly,
          rules: JSON.stringify(rules),
          players: JSON.stringify(players),
          content_version: contentVersion,
          sim_version: SIM_VERSION,
          started_at: now,
          server_id: this.deps.serverId ?? null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      const slots: CoopSlot[] = [];
      for (let slot = 0; slot < n; slot++) {
        const p = players[slot]!;
        const r = await trx
          .insertInto('galaxy.runs')
          .values({
            account_id: snapshots[slot]!.accountId,
            seed,
            sector: room.sector,
            probe: p.probe,
            relics: JSON.stringify(p.relics),
            upgrades: JSON.stringify({ bonuses: p.bonuses, variant: p.variant, payout: snapshots[slot]!.payout, anomaly, skin: p.skin ?? null, accountLevel: p.accountLevel ?? 1 }),
            content_version: contentVersion,
            sim_version: SIM_VERSION,
            start_key: `coop:${row.id}`,
            started_at: now,
            coop_run_id: row.id,
            slot,
            party_size: n,
            points_factor: pointsFactor,
            // What its sector pays, fixed at the start (2026-11-16).
            sector_factor: sectorPay(sectorsCfg, room.sector),
            // Each player's own account level (beta 1.2, «Equilibrio»).
            account_level: snapshots[slot]!.accountLevel,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        slots.push({ accountId: snapshots[slot]!.accountId, username: p.username, runRowId: r.id });
      }
      await trx.insertInto('galaxy.coop_run_inputs').values({ coop_run_id: row.id, inputs: Buffer.alloc(0), ticks: 0, updated_at: now }).execute();
      return { id: row.id, slots, players };
    });
    const base: CoopRunBase = { id, seed, sector: room.sector, anomaly, content, contentVersion, rules, players, startedAt: now.toISOString() };
    // The clock waits for every player's socket, then counts down (the start gate): no fixed lead any more.
    const t0 = Date.now();
    const gate = this.deps.startGate ?? START_GATE;
    const pool = this.deps.referees;
    // No thread up (none yet, or a broken bundle that keeps failing to start): the main thread referees, as before.
    const run: LiveRun = pool?.up()
      ? pool.start(
          { id, roomId: room.id, base, slots, t0, gate },
          {
            ended: (ending) => void this.finish(run, ending),
            dropped: (snap, err) => {
              // A thread that died was logged once by the pool, with its own error; a run that failed, here.
              if (err) this.deps.log?.error({ err, run: id }, 'coop_pump_failed');
              void this.drop(run, snap);
            },
            desync: (slot, tick) => this.desync(id, slot, tick),
          },
        )
      : new CoopRun(id, room.id, base, slots, t0, gate);
    this.runs.set(id, run);
    let resolve!: () => void;
    const promise = new Promise<void>((r) => (resolve = r));
    this.ends.set(id, { promise, resolve });
    this.savedAt.set(id, Date.now());
    this.startClock();
    return id;
  }

  /**
   * A player's play socket: it plays its slot and gets the run (its hello goes out on the next turn, once the socket's
   * own listeners are in place); closing it starts the grace.
   */
  connect(runId: string, accountId: string, socket: PlaySocket): { run: LiveRun; slot: number } | null {
    const run = this.runs.get(runId);
    if (!run || run.ended) return null;
    const slot = run.slotOf(accountId);
    if (slot < 0) return null;
    setImmediate(() => {
      if (socket.readyState === 1 && !run.ended) run.attach(slot, socket, Date.now());
    });
    return { run, slot };
  }

  /** A staff socket watching a run live (phase 7); null when the run is not playing here. */
  watch(runId: string, socket: PlaySocket): LiveRun | null {
    const run = this.runs.get(runId);
    if (!run || run.ended) return null;
    setImmediate(() => {
      if (socket.readyState === 1 && !run.ended) run.watch(socket);
    });
    return run;
  }

  disconnect(run: LiveRun, slot: number, socket: PlaySocket): void {
    run.detach(slot, socket, Date.now());
  }

  message(run: LiveRun, slot: number, msg: CoopClientMessage, socket: PlaySocket): void {
    if (msg.t === 'in') run.input(slot, msg.mx, msg.my, msg.aim);
    else if (msg.t === 'pick') run.pick(slot, msg.i, msg.seq);
    else if (msg.t === 'dash') run.dash(slot, msg.a);
    else if (msg.t === 'leave') this.leaveOnPurpose(run, slot);
    else if (msg.t === 'ping') socket.send(JSON.stringify({ t: 'pong', at: msg.at }));
    else if (msg.t === 'mark') run.mark(slot, msg.kind, msg.x, msg.y, Date.now());
    else if (msg.t === 'sum') {
      // A thread answers later, through its handlers.
      if (run.sum(slot, msg.tick, msg.h) === 'desync') this.desync(run.id, slot, msg.tick);
    }
  }

  /** A world that went its own way: the client rebuilds it; the log says so (a determinism bug to look into). */
  private desync(run: string, slot: number, tick: number): void {
    this.deps.log?.info({ run, slot, tick }, 'coop_desync');
  }

  /** A member left the room while its run plays: it leaves the run for good. */
  leaveRun(runId: string, accountId: string): void {
    const run = this.runs.get(runId);
    const slot = run?.slotOf(accountId) ?? -1;
    if (run && slot >= 0) this.leaveOnPurpose(run, slot);
  }

  /**
   * A player leaves the run on purpose (phase 6c): out of it for good, and their row keeps when, for the wait of whoever
   * leaves group runs often (rooms: coop.abandon*). Losing the connection, or a room closed for everyone, is not this.
   */
  private leaveOnPurpose(run: LiveRun, slot: number): void {
    const first = !run.ended && !run.hasLeft(slot);
    run.leave(slot);
    if (!first) return;
    const at = this.now();
    const marked = this.leaves.get(run.id) ?? new Map<number, Date>();
    marked.set(slot, at);
    this.leaves.set(run.id, marked);
    void this.deps.db
      .updateTable('galaxy.runs')
      .set({ left_at: at })
      .where('id', '=', run.slots[slot]!.runRowId)
      .where('left_at', 'is', null)
      .execute()
      .catch((err: unknown) => this.deps.log?.error({ err: (err as Error).name, run: run.id, slot }, 'coop_left_failed'));
  }

  /** Everyone leaves the run (a closed room, or a test): resolves once it ended and was paid. */
  async abandon(runId: string): Promise<void> {
    const run = this.runs.get(runId);
    if (!run) return;
    for (let slot = 0; slot < run.slots.length; slot++) run.leave(slot);
    await this.ends.get(runId)?.promise;
  }

  /** 16 ms while some run plays on the main thread; otherwise a slow one that only saves the threads' logs. */
  private startClock(): void {
    let inline = false;
    for (const run of this.runs.values()) if (run instanceof CoopRun && !run.ended) inline = true;
    const want = inline ? CLOCK_MS : SAVE_CLOCK_MS;
    if (this.clock && this.clockMs === want) return;
    if (this.clock) clearInterval(this.clock);
    this.clockMs = want;
    this.clock = setInterval(() => this.pump(), want);
  }

  private pump(): void {
    const now = Date.now();
    for (const run of this.runs.values()) {
      if (run.ended) continue;
      // A referee in a thread runs on its own clock; this one only saves its log.
      if (run instanceof CoopRun) {
        let ending: RunEnding | null = null;
        try {
          if (run.pump(now)) ending = run.ending();
        } catch (err) {
          // A run that cannot go on (or end) is taken out of the clock (its players are told); the next recovery pays it
          // from its saved log, like one a restart left behind.
          this.deps.log?.error({ err: (err as Error).name, run: run.id }, 'coop_pump_failed');
          void this.drop(run, snapshotOf(run));
          continue;
        }
        if (ending) {
          void this.finish(run, ending);
          continue;
        }
      }
      if (now - (this.savedAt.get(run.id) ?? 0) >= SAVE_EVERY_MS) void this.save(run);
    }
    if (this.runs.size === 0) {
      if (this.clock) clearInterval(this.clock);
      this.clock = null;
    } else if (this.clockMs === CLOCK_MS) {
      // The last run on the main thread ended: the slow clock is enough for the threads'.
      this.startClock();
    }
  }

  /** Saves a run's log: the one given, or the run's now (asked of its thread, which may no longer have it). */
  private async save(run: LiveRun, given?: RunSnapshot): Promise<void> {
    if (this.saving.has(run.id)) return;
    this.saving.add(run.id);
    this.savedAt.set(run.id, Date.now());
    try {
      const snap = given ?? (await run.snapshot());
      await this.deps.db
        .updateTable('galaxy.coop_run_inputs')
        .set({ inputs: Buffer.from(snap.log), ticks: snap.closed, updated_at: this.now() })
        .where('coop_run_id', '=', run.id)
        .execute();
    } catch (err) {
      // A run that ended meanwhile is saved by its end.
      if (given || !run.ended) this.deps.log?.error({ err: (err as Error).name, run: run.id }, 'coop_save_failed');
    } finally {
      this.saving.delete(run.id);
    }
  }

  /**
   * A run this server lost while it still beats (a broken referee, a failed pay; review of 2026-12-15): it no longer
   * names this server, so whoever recovers next pays it, a draining color's included (which no longer recovers).
   */
  private async release(runId: string): Promise<void> {
    if (!this.deps.serverId) return;
    await this.deps.db
      .updateTable('galaxy.coop_runs')
      .set({ server_id: null })
      .where('id', '=', runId)
      .where('state', '=', 'running')
      .execute()
      .catch((err: unknown) => this.deps.log?.error({ err: (err as Error)?.name ?? 'Error', run: runId }, 'coop_release_failed'));
  }

  /** Waits for a save in flight, then saves the last log (the last write is always the fullest log). */
  private async saveLast(run: LiveRun, snap: RunSnapshot): Promise<void> {
    while (this.saving.has(run.id)) await new Promise((r) => setTimeout(r, 10));
    await this.save(run, snap);
  }

  /**
   * The leaves the referee never saw (they reached its thread after the end) were no abandon: their left_at goes, before
   * the pay closes the rows. Only a left_at this process wrote, still the same.
   */
  private async undoLateLeaves(run: LiveRun, ending: RunEnding): Promise<void> {
    const marked = this.leaves.get(run.id);
    this.leaves.delete(run.id);
    if (!marked) return;
    for (const [slot, at] of leavesToUndo(marked, ending.left)) {
      await this.deps.db
        .updateTable('galaxy.runs')
        .set({ left_at: null })
        .where('id', '=', run.slots[slot]!.runRowId)
        .where('left_at', '=', at)
        .where('finished_at', 'is', null)
        .execute()
        .catch((err: unknown) => this.deps.log?.error({ err: (err as Error).name, run: run.id, slot }, 'coop_left_undo_failed'));
    }
  }

  /** Takes a broken run out of the clock without paying it (recover() will), saving its log when it could be read. */
  private async drop(run: LiveRun, snap: RunSnapshot | null): Promise<void> {
    this.leaves.delete(run.id);
    this.runs.delete(run.id);
    run.ended = true;
    try {
      if (snap) await this.saveLast(run, snap);
    } finally {
      await this.release(run.id);
      run.closeAll(1011, 'error');
      this.savedAt.delete(run.id);
      await this.onRunEnded(run.roomId, run.id).catch(() => {});
      this.ends.get(run.id)?.resolve();
      this.ends.delete(run.id);
    }
  }

  private async finish(run: LiveRun, ending: RunEnding): Promise<void> {
    const outcome: CoopOutcome = ending.view.status === 'extracted' ? 'extracted' : 'died';
    try {
      await this.saveLast(run, ending);
      await this.undoLateLeaves(run, ending);
      const results = await settleCoop(
        { db: this.deps.db, config: this.deps.config, now: this.now, log: this.deps.log, live: { send: (id, e) => this.notify(id, e) } },
        { coopRunId: run.id, slots: run.slots, view: ending.view, gone: ending.gone, playersByLayer: ending.playersByLayer, outcome, idle: ending.idle },
      );
      for (let slot = 0; slot < run.slots.length; slot++) {
        const result = results[slot] ?? null;
        // Who is still on the run hears it there; who went (or lost the link) hears it on the live socket.
        if (run.hasSocket(slot)) run.sendTo(slot, { t: 'end', outcome, result });
        else if (result) this.notify(run.slots[slot]!.accountId, { type: 'coopResult', outcome, result });
      }
      run.tellWatchers({ t: 'end', outcome, result: null });
      // What the referee cost (2026-11-16): ms per step and the share of a core, to size the homelab.
      this.deps.log?.info({ run: run.id, players: run.slots.length, ticks: ending.view.tick, ...ending.cpu }, 'coop_cpu');
    } catch (err) {
      this.deps.log?.error({ err: (err as Error).name, run: run.id }, 'coop_settle_failed');
      run.broadcast({ t: 'end', outcome, result: null });
      await this.release(run.id);
    } finally {
      run.closeAll(1000, 'end');
      this.runs.delete(run.id);
      this.savedAt.delete(run.id);
      await this.onRunEnded(run.roomId, run.id).catch(() => {});
      this.ends.get(run.id)?.resolve();
      this.ends.delete(run.id);
    }
  }

  /**
   * Pays the runs no live server plays (a restart left them «running», their log not saved for a while): each is
   * replayed from its saved log and paid as an extraction of its loot so far. Returns the ids paid now.
   */
  async recover(now: Date): Promise<string[]> {
    const stale = await this.deps.db
      .selectFrom('galaxy.coop_runs as c')
      .leftJoin('galaxy.coop_run_inputs as i', 'i.coop_run_id', 'c.id')
      .select(['c.id', 'c.seed', 'c.sector', 'c.anomaly', 'c.rules', 'c.players', 'c.content_version', 'c.room_code', 'i.inputs', 'i.ticks'])
      .where('c.state', '=', 'running')
      .where(sql<boolean>`coalesce(i.updated_at, c.started_at) < ${new Date(now.getTime() - ORPHAN_MS)}`)
      // Only a run whose server is gone (no beat for 60 s): one without an owner (before 2026-12-15), this server's own
      // (it lost it), or one whose server stopped beating. A color stuck for a moment keeps its live runs.
      .where((eb) =>
        eb.or([
          eb('c.server_id', 'is', null),
          ...(this.deps.serverId ? [eb('c.server_id', '=', this.deps.serverId)] : []),
          eb.not(
            eb.exists(
              eb
                .selectFrom('galaxy.servers as s')
                .select(sql`1`.as('one'))
                .whereRef('s.id', '=', 'c.server_id')
                .where('s.beat_at', '>', new Date(now.getTime() - SERVER_GONE_MS)),
            ),
          ),
        ]),
      )
      .execute();
    const paid: string[] = [];
    for (const row of stale) {
      if (this.runs.has(row.id)) continue;
      try {
        await this.settleFromLog(row, 'interrupted', now);
        paid.push(row.id);
      } catch (err) {
        this.deps.log?.error({ err: (err as Error).name, run: row.id }, 'coop_recover_run_failed');
      }
    }
    return paid;
  }

  /** Pays an ended run again (nothing more is paid: each player's operation answers with what it paid). */
  async settleAgain(runId: string): Promise<void> {
    const row = await this.deps.db
      .selectFrom('galaxy.coop_runs as c')
      .leftJoin('galaxy.coop_run_inputs as i', 'i.coop_run_id', 'c.id')
      .select(['c.id', 'c.seed', 'c.sector', 'c.anomaly', 'c.rules', 'c.players', 'c.content_version', 'c.room_code', 'c.outcome', 'i.inputs', 'i.ticks'])
      .where('c.id', '=', runId)
      .executeTakeFirstOrThrow();
    await this.settleFromLog(row, row.outcome ?? 'interrupted', this.now());
  }

  /** Forgets a live run without paying it (what a crash does; for tests): its log is saved first. */
  async forget(runId: string): Promise<void> {
    const run = this.runs.get(runId);
    if (!run) return;
    this.runs.delete(runId);
    await this.save(run);
    run.release?.();
    this.savedAt.delete(runId);
    run.ended = true;
  }

  private async settleFromLog(
    row: { id: string; seed: string; sector: string; anomaly: string | null; rules: unknown; players: unknown; content_version: number; inputs: Buffer | null; ticks: number | null },
    outcome: CoopOutcome,
    now: Date,
  ): Promise<void> {
    const content = await this.contentOf(row.content_version);
    const players = row.players as CoopPlayer[];
    // The replay runs off the main thread in production: a long run would freeze every player meanwhile.
    const { view, gone, playersByLayer } = await (this.deps.replayer ?? INLINE_REPLAYER).replay({
      seed: String(row.seed),
      content,
      sector: row.sector,
      anomaly: row.anomaly,
      rules: row.rules as CoopRunBase['rules'],
      players,
      inputs: row.inputs && row.inputs.length > 0 ? new Uint8Array(row.inputs) : null,
      ticks: row.ticks,
    });
    const runRows = await this.deps.db.selectFrom('galaxy.runs').select(['id', 'account_id', 'slot']).where('coop_run_id', '=', row.id).orderBy('slot').execute();
    const slots: CoopSlot[] = runRows.map((r, i) => ({ accountId: r.account_id, username: players[i]?.username ?? '', runRowId: r.id }));
    // How it really ended, if its log reaches the end (a payment retried after a failure); otherwise interrupted.
    const status = view.status;
    const real: CoopOutcome = status === 'dead' ? 'died' : status === 'extracted' ? 'extracted' : outcome;
    await settleCoop({ db: this.deps.db, config: this.deps.config, now: () => now, log: this.deps.log, live: { send: (id, e) => this.notify(id, e) } }, { coopRunId: row.id, slots, view, gone, playersByLayer, outcome: real });
  }

  private async contentOf(version: number): Promise<Content> {
    if (version > 0) {
      const stored = await this.deps.db.selectFrom('galaxy.game_config_versions').select('data').where('key', '=', 'content').where('version', '=', version).executeTakeFirst();
      if (stored) {
        try {
          return parseConfig('content', stored.data) as Content;
        } catch {
          // Fall through to today's content.
        }
      }
    }
    return (await this.deps.config.get('content')) as Content;
  }

  /**
   * On shutdown: the clock stops and every live run's log is saved (the next start pays them as interrupted); a run in
   * a thread stops playing there once its last log is taken (scaling step 4a minors), and a thread that does not answer
   * in 2 s leaves the last saved log (under 5 s old).
   */
  async close(): Promise<void> {
    if (this.clock) clearInterval(this.clock);
    this.stopRecovery();
    this.clock = null;
    await Promise.all(
      [...this.runs.values()].map(async (run) => {
        this.saving.delete(run.id);
        let snap: RunSnapshot | undefined;
        try {
          snap = await run.snapshot(true);
        } catch (err) {
          // Its thread did not answer: the last saved log stays.
          this.deps.log?.error({ err: (err as Error).name, run: run.id }, 'coop_save_failed');
          return;
        }
        await this.save(run, snap);
      }),
    );
    for (const run of this.runs.values()) run.closeAll(4503, 'restart');
  }
}

/** A main-thread run's log now, or null when it cannot be read (a broken run keeps its saved one). */
function snapshotOf(run: CoopRun): RunSnapshot | null {
  try {
    return run.snapshot();
  } catch {
    return null;
  }
}
