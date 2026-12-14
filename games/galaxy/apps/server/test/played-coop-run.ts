import { coopRulesOf, parseConfig } from '@galaxy/shared';
import { type Content, DEFAULT_CONTENT } from '@galaxy/sim';
import type { CoopReplayInput } from '../src/coop/replay-log';
import type { RunEnding, RunSnapshot } from '../src/coop/relay';
import { RefereeHost } from '../src/referee/host';
import type { RefereeIn, RefereeOut, RunInit } from '../src/referee/protocol';

// A group run played for real by a referee (two players who keep moving: one leaves halfway, the other at the end),
// and what paying it from its saved log starts from: the tests of the replay that pays a run the server lost.

const T0 = 1_000_000;

function init(content: Content): RunInit {
  const players = [0, 1].map((i) => ({ username: `p${i}`, probe: 'lumen', relics: [], bonuses: [], variant: null }));
  const base = { id: 'played', seed: '424242', sector: 'outer-nebula', anomaly: null, content, contentVersion: 0, rules: coopRulesOf(parseConfig('coop', {})), players, startedAt: new Date(T0).toISOString() };
  const slots = players.map((p, i) => ({ accountId: `a${i}`, username: p.username, runRowId: `row${i}` }));
  return { id: 'played', roomId: 'room-played', base, slots, t0: T0, gate: { waitMs: 0, countdownMs: 0 } };
}

/** What a replay of the run starts from, with its saved log and ticks (null: nothing was saved). */
export function replayInputOf(content: Content, inputs: Uint8Array | null, ticks: number | null): CoopReplayInput {
  const { base } = init(content);
  return { seed: base.seed, content, sector: base.sector, anomaly: base.anomaly, rules: base.rules, players: base.players, inputs, ticks };
}

/** Plays a run for `seconds` and returns how its referee ended it, and the replay input built from its log. */
export function playedCoopRun(seconds = 10): { input: CoopReplayInput; ending: RunEnding } {
  const { ended } = play(DEFAULT_CONTENT, seconds, true);
  if (!ended) throw new Error('the run did not end');
  return { input: replayInputOf(DEFAULT_CONTENT, ended.log, ended.closed), ending: ended };
}

/** A run still going after `seconds` with `content`, as its saved log would replay it (a long replay for the tests). */
export function liveCoopRunInput(content: Content, seconds: number): CoopReplayInput {
  const { snap } = play(content, seconds, false);
  if (!snap) throw new Error('no snapshot');
  return replayInputOf(content, snap.log, snap.closed);
}

function play(content: Content, seconds: number, leave: boolean): { ended: RunEnding | null; snap: RunSnapshot | null } {
  const batches: RefereeOut[][] = [];
  const h = new RefereeHost((b) => batches.push(b), { manual: true });
  const send = (...msgs: RefereeIn[]) => h.handle(msgs);
  send({ t: 'start', run: init(content) }, { t: 'attach', run: 'played', slot: 0, sock: 1, now: T0 }, { t: 'attach', run: 'played', slot: 1, sock: 2, now: T0 });
  send({ t: 'msg', run: 'played', slot: 1, m: { t: 'in', mx: 1, my: 0, aim: -1 }, now: T0 });
  const half = T0 + (seconds * 1000) / 2;
  let t = T0;
  for (let k = 0; t <= T0 + seconds * 1000; t += 16, k++) {
    if (leave && t >= half && t < half + 16) send({ t: 'leave', run: 'played', slot: 0 });
    // Both keep moving (a player who sends nothing for a while counts as gone), back and forth around the start so
    // nobody reaches the static at the map's edge.
    if (k % 60 === 30) {
      const way = Math.floor(k / 60) % 2 ? 1 : -1;
      for (const slot of [0, 1]) send({ t: 'msg', run: 'played', slot, m: { t: 'in', mx: way, my: slot ? way : -way, aim: -1 }, now: t });
    }
    send({ t: 'pump', now: t });
  }
  if (!leave) {
    send({ t: 'snapshot', id: 1, run: 'played' });
    const m = batches.flat().find((x) => x.t === 'snapshot');
    return { ended: null, snap: m?.t === 'snapshot' ? m.snap : null };
  }
  send({ t: 'leave', run: 'played', slot: 1 });
  for (const stop = t + 1000; t <= stop; t += 16) send({ t: 'pump', now: t });
  const m = batches.flat().find((x) => x.t === 'end');
  return { ended: m?.t === 'end' ? m.ending : null, snap: null };
}

/** Probes that never fall, so an empty log replays for as long as asked (a long replay for the tests). */
export function toughContent(): Content {
  return { ...DEFAULT_CONTENT, probes: DEFAULT_CONTENT.probes.map((p) => ({ ...p, hp: 50_000, regen: 50 })) };
}
