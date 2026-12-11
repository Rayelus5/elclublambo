import type { RunClaim } from '@galaxy/shared';

/**
 * What destroyed the probe (beta 1.2, SIM 1.24.0) as `galaxy.runs` keeps it for «Equilibrio»: only for a run that
 * ended in death (solo, what the client sent; co-op, what the referee saw). Null when nobody said (a client before
 * 1.24.0) and for a death nothing in the content caused.
 */
export function deathColumns(outcome: RunClaim['outcome'], death: RunClaim['death']): { death_cause: string | null; death_source: string | null } {
  if (outcome !== 'died' || !death) return { death_cause: null, death_source: null };
  return { death_cause: death.by, death_source: death.source };
}
