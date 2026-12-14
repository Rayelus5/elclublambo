import { type CoopPlayer, coopSimOptions } from '@galaxy/shared';
import { type Content, createReplayer, decodeLog } from '@galaxy/sim';
import type { CoopRunBase, Gone } from './relay';
import { type RefereeView, refereeView } from './view';

// Paying a group run the server lost (a restart, a referee thread that died; GDD §18): its saved log is replayed to
// where it stopped, and the payment reads what the referee would have had. Pure and plain in and out, so it runs in a
// thread of its own (referee/replay-thread.ts): a long run replayed on the main thread froze every player for seconds
// (load test, 2026-12-14).

/** What replaying a run starts from: how it began, and its saved log (null: none) and ticks. */
export interface CoopReplayInput {
  seed: string;
  content: Content;
  sector: string;
  anomaly: string | null;
  rules: CoopRunBase['rules'];
  players: CoopPlayer[];
  inputs: Uint8Array | null;
  ticks: number | null;
}

/** What the payment needs from the replay: the referee's view, who left and with what, and the players per layer. */
export interface CoopReplayResult {
  view: RefereeView;
  gone: (Gone | null)[];
  playersByLayer: number[];
}

/** Replays a run's log to its last tick (or its saved ticks, whichever is later). */
export function replayCoopLog(input: CoopReplayInput): CoopReplayResult {
  const { players } = input;
  const opts = coopSimOptions({ seed: input.seed, content: input.content, sector: input.sector, anomaly: input.anomaly, rules: input.rules, players });
  const log = input.inputs && input.inputs.length > 0 ? decodeLog(input.inputs) : { probes: players.length, events: [] };
  const lastTick = log.events.length >= 6 ? log.events[log.events.length - 6]! : 0;
  const replayer = createReplayer(opts, log, Math.max(lastTick, input.ticks ?? 0, 1));
  // Who left, and the loot up to then, and the players each layer started with, as the referee had them.
  const gone: (Gone | null)[] = players.map(() => null);
  const playersByLayer: number[] = [replayer.sim.players];
  while (replayer.next()) {
    const sim = replayer.sim;
    for (const e of sim.events) {
      if (e.t === 'presence' && e.life === 'left') {
        const p = sim.probes[e.probe]!;
        gone[e.probe] = { tick: sim.tick, kills: p.kills, level: p.level, bossKills: sim.bossKills, loot: sim.loot.map((l) => ({ ...l })) };
      }
    }
    playersByLayer[sim.layer - 1] ??= sim.players;
  }
  return { view: refereeView(replayer.sim), gone, playersByLayer };
}
