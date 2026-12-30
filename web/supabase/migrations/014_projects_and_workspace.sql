-- Run after 013. Several projects in one team, the shared workspace, live agent view, repeating jobs.
-- Additive only: nothing is dropped or rewritten. Safe to re-run. Row level security on and no policies: only the server's service key can read or write.

-- One small table for everything a team shares besides jobs. `kind` says what a row is:
-- project (a further code project), note (shared notes), chat (workspace chat), live (what an agent is changing right now, replaced and then deleted),
-- here (who has the workspace open, replaced every few seconds), repeat (a job that is handed over again by itself).
create table if not exists public.space_rows (
  id         text primary key,
  project_id text not null references public.projects (id) on delete cascade,   -- the team
  kind       text not null check (kind in ('project','note','chat','live','here','repeat')),
  data       jsonb not null default '{}'::jsonb,
  rev        integer not null default 1,                                        -- compare-and-set counter
  updated_at timestamptz not null default now()
);
create index if not exists space_rows_kind on public.space_rows (project_id, kind, updated_at);
alter table public.space_rows enable row level security;

-- Which project a job and an agent belong to. Empty = the team's first project, which stays where it always was (public.projects).
alter table public.task_events add column if not exists repo_id text;
alter table public.agents      add column if not exists repo_id text;
alter table public.agents      add column if not exists live    boolean not null default false;   -- true = its owner shows the lines while they are written
alter table public.agents      add column if not exists info    jsonb;                            -- the branch names the helper sees in that folder
