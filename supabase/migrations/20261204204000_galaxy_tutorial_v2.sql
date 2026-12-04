-- Galaxy Survivor (tutorial plan, deliveries D–G; GDD §12.2): the guided tutorial keeps more than its chapter.
--   step              the exact step inside the current chapter, so a reload resumes there (cleared on a new chapter);
--   rush_at           when PERKINS sped up the refinery's first load: once per account, forever (a restart keeps it);
--   material_gift_at  when PERKINS topped up the material for the refinery's guided load: once per account;
--   tips              the ids of the PERKINS tips already seen on a first visit (Taller, Colisionador…);
--   replay            'station' while a finished or skipped player replays the new station chapter (their done_at or
--                     skipped_at stay, so co-op is never blocked by a replay);
--   station_offer_at  when the new station chapter was offered and answered; null means it is still to be offered.
-- Every existing finished or skipped player is offered the new station chapter once; new and in-progress rows are not
-- (the default). Only columns with defaults or nulls are added: the server before this one keeps working.

alter table galaxy.tutorial
  add column step text check (step ~ '^[a-z0-9-]{1,40}$'),
  add column rush_at timestamptz,
  add column material_gift_at timestamptz,
  add column tips text[] not null default '{}',
  add column replay text check (replay = 'station'),
  add column station_offer_at timestamptz default now();

update galaxy.tutorial set station_offer_at = null where done_at is not null or skipped_at is not null;
