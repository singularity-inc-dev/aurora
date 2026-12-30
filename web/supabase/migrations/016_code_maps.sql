-- Run after 015. The project map: which files a project has, and who changed each one last, as read from git by the helper.
-- Additive only: nothing is dropped or rewritten. Safe to re-run. Row level security on and no policies: only the server's service key can read or write.
-- Names, sizes and commit titles only. Never the code itself, and no email addresses.

create table if not exists public.code_maps (
  id         text primary key,                                                  -- team and project in one
  project_id text not null references public.projects (id) on delete cascade,   -- the team
  repo_id    text,                                                              -- which of the team's projects; empty = the first one
  sum        jsonb not null default '{}'::jsonb,                                -- how many files, and the parts of the code, for the small picture on the project's box
  data       jsonb not null default '{}'::jsonb,                                -- files, sizes and the last few changes of each
  updated_at timestamptz not null default now()
);
create index if not exists code_maps_team on public.code_maps (project_id);
alter table public.code_maps enable row level security;
