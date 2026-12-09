-- Galaxy Survivor, beta 1.2 (E1, «Equilibrio»): what the panel needs to read the game's balance from real runs, kept
-- from before anything about difficulty changes so the owner has a baseline.
--   account_level  the player's account level when the run started (from their experience and the live `account`
--                  thresholds), snapshotted for solo runs and for each player of a group run; null for runs started
--                  before this migration.
--   death_cause    what destroyed the probe (fauna, elite, core, shot, blast, hazard, static), and
--   death_source   the content id of what did it (an enemy, a Núcleo…); both null until the simulation reports them
--                  (SIM 1.24.0), and for runs that did not end that way.
-- Nullable columns only, written with the run's start or its finish (runs_finish_once keeps them fixed afterwards):
-- the server before this one keeps working. Grants and RLS are the table's (galaxy_api, 20261107020626).

alter table galaxy.runs
  add column account_level smallint check (account_level >= 1),
  add column death_cause text check (length(death_cause) between 1 and 32),
  add column death_source text check (length(death_source) between 1 and 64);

comment on column galaxy.runs.account_level is 'The account level when the run started (null before beta 1.2).';
comment on column galaxy.runs.death_cause is 'What destroyed the probe: fauna, elite, core, shot, blast, hazard or static (null until SIM 1.24.0).';
comment on column galaxy.runs.death_source is 'The content id of what destroyed the probe (null until SIM 1.24.0, or when nothing in the content did).';
