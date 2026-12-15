-- Galaxy Survivor, blue/green deploys' minors (2026-12-15, spec «PRE en la SSD y detalles», M10): each game server
-- beats here every 15 s, and each group run names the server that plays it. recover() pays a run whose log went stale
-- only when that server stopped beating (60 s), so a color stuck for a moment no longer sees its live runs paid as
-- interrupted by the other one.
--   galaxy.servers       one row per running process: its id (random at start), its color in a blue/green deploy
--                        (null outside one) and its last beat. A process deletes its row on shutdown; rows that stopped
--                        beating a day ago are deleted by the next beat of any server.
--   coop_runs.server_id  the server that plays the run; null for runs started before this migration (and by a server
--                        from before it), which keep today's rule. No foreign key: servers' rows come and go.
-- Backward compatible: the previous server never reads or writes either, and keeps working for its 40 minutes.

create table galaxy.servers (
  id uuid primary key,
  color text check (color in ('blue', 'green')),
  started_at timestamptz not null default now(),
  beat_at timestamptz not null default now()
);

comment on table galaxy.servers is 'Game server processes and their last heartbeat (blue/green deploys, M10).';

alter table galaxy.servers enable row level security;
create policy galaxy_api_all on galaxy.servers for all to galaxy_api using (true) with check (true);
grant select, insert, update, delete on galaxy.servers to galaxy_api;

alter table galaxy.coop_runs add column server_id uuid;

comment on column galaxy.coop_runs.server_id is 'The server (galaxy.servers.id) that plays the run; null before 2026-12-15.';
