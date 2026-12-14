import { coopRulesOf, parseConfig } from '@galaxy/shared';
import { DEFAULT_CONTENT, runSummary } from '@galaxy/sim';
import { expect, test } from 'vitest';
import { CoopRun, type StartGate } from '../../src/coop/relay';
import { refereeView } from '../../src/coop/view';

// Scaling step 4a: what pays a group run is a plain view of the referee (it crosses from a worker thread), the same
// whether the referee played on the main thread, in a worker or in recover()'s replay.

const T0 = 1_000_000;
const NO_GATE: StartGate = { waitMs: 0, countdownMs: 0 };

function run(n = 2) {
  const players = Array.from({ length: n }, (_, i) => ({ username: `p${i}`, probe: 'lumen', relics: [], bonuses: [], variant: null }));
  const base = { id: 'r', seed: '424242', sector: 'outer-nebula', anomaly: null, content: DEFAULT_CONTENT, contentVersion: 0, rules: coopRulesOf(parseConfig('coop', {})), players, startedAt: new Date(T0).toISOString() };
  const slots = players.map((p, i) => ({ accountId: `a${i}`, username: p.username, runRowId: `row${i}` }));
  return new CoopRun('r', 'room', base, slots, T0, NO_GATE);
}
const socket = () => ({ readyState: 1, send() {}, close() {} });

function played() {
  const r = run();
  r.attach(0, socket(), T0);
  r.attach(1, socket(), T0);
  r.input(0, 1, 0, -1);
  for (let t = T0; t <= T0 + 5_200; t += 16) r.pump(t);
  return r;
}

test('la vista del árbitro es la de la simulación, plana', () => {
  const r = played();
  expect(r.closed).toBeGreaterThan(300);
  const view = refereeView(r.referee);
  expect(view.summary).toEqual(runSummary(r.referee));
  expect(view.status).toBe(r.referee.status);
  expect(view.tick).toBe(r.referee.tick);
  view.probes.forEach((p, i) => {
    const probe = r.referee.probes[i]!;
    expect(p).toEqual({ kills: probe.kills, level: probe.level, death: probe.death, revives: probe.revives });
  });
  expect(structuredClone(view)).toEqual(view);
});

test('el final de la partida lleva su registro y su vista', () => {
  const r = played();
  const e = r.ending();
  expect(e.closed).toBe(r.closed);
  expect(e.log).toEqual(r.log());
  expect(e.view.tick).toBe(r.referee.tick);
  expect(e.idle).toHaveLength(2);
  expect(e.gone).toEqual([null, null]);
  expect(e.cpu.steps).toBeGreaterThan(0);
  expect(r.snapshot()).toEqual({ log: r.log(), closed: r.closed });
});
