-- Run after 014. A person's own conversations with Hardy, so past ones can be opened again on any computer.
-- Additive only: nothing is dropped or rewritten. Safe to re-run. Row level security on and no policies: only the server's service key can read or write.
-- Private: a chat belongs to one member and goes when that member goes. The jobs handed over in it stay with the team.

create table if not exists public.talks (
  id         text primary key,
  project_id text not null references public.projects (id) on delete cascade,   -- the team
  member_id  text not null references public.members (id) on delete cascade,    -- the only person who can read it
  repo_id    text,                                                              -- which of the team's projects; empty = the first one
  title      text not null,
  pinned     boolean not null default false,
  jobs       jsonb not null default '[]'::jsonb,                                -- the jobs handed over in it, for the dot in the list
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists talks_mine on public.talks (member_id, updated_at desc);
alter table public.talks enable row level security;

create table if not exists public.talk_lines (
  id         text primary key,
  talk_id    text not null references public.talks (id) on delete cascade,
  who        text not null check (who in ('me','hardy')),
  body       text not null,
  task_id    text,                                                              -- set when this line handed over a job. No link: the words stay when a draft is deleted.
  created_at timestamptz not null default now()
);
create index if not exists talk_lines_talk on public.talk_lines (talk_id, created_at);
alter table public.talk_lines enable row level security;
