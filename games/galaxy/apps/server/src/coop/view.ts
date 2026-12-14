import { type Death, type RunSummary, runSummary, type Sim, type SimStatus } from '@galaxy/sim';

// What paying a group run needs of its referee (scaling step 4a), as a plain object: the referee may play in a worker
// thread and only plain data crosses back. recover() builds the same view from its replay.

/** The referee as the pay reads it: how it ended, its summary (hash included) and each probe's own numbers. */
export interface RefereeView {
  status: SimStatus;
  tick: number;
  summary: RunSummary;
  probes: { kills: number; level: number; death: Death | null; revives: number }[];
}

/** The plain view of a referee's simulation. */
export function refereeView(sim: Sim): RefereeView {
  return {
    status: sim.status,
    tick: sim.tick,
    summary: runSummary(sim),
    probes: sim.probes.map((p) => ({ kills: p.kills, level: p.level, death: p.death ? { ...p.death } : null, revives: p.revives })),
  };
}
