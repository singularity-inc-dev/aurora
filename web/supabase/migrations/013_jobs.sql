-- Run after 012. Review cards, steps, connected agents, job chat, step reports, team settings and working alone.
-- Additive only: nothing is dropped or rewritten. Safe to re-run. Row level security on and no policies: only the server's service key can read or write.

-- A person signs up alone. Their space becomes a team when they create one inside Aurora.
alter table public.projects add column if not exists solo     boolean not null default false;
alter table public.projects add column if not exists settings jsonb;              -- report places (secrets encrypted), rules, limits, who owns which files
create index if not exists members_email on public.members (lower(email)) where email is not null;   -- sign in by email

-- What Hardy understood, the steps, the checks and where they stand. card.rev is the compare-and-set counter.
alter table public.task_events add column if not exists card jsonb;

create table if not exists public.agents (
  id           text primary key default gen_random_uuid()::text,
  project_id   text not null references public.projects (id) on delete cascade,
  member_id    text not null references public.members (id) on delete cascade,
  tool         text not null check (tool in ('claude','codex')),
  shared       boolean not null default false,     -- true = teammates' jobs may use it. Only its owner can switch this on.
  last_seen_at timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists agents_project on public.agents (project_id);
alter table public.agents enable row level security;

create table if not exists public.job_messages (
  id         text primary key default gen_random_uuid()::text,
  project_id text not null references public.projects (id) on delete cascade,
  task_id    text not null references public.task_events (task_id) on delete cascade,
  who        text not null,                         -- a person's name in lower case, 'hardy', or 'agent:<id>'
  body       text not null,
  created_at timestamptz not null default now()
);
create index if not exists job_messages_task on public.job_messages (project_id, created_at);
alter table public.job_messages enable row level security;

create table if not exists public.reports (
  id         text primary key default gen_random_uuid()::text,
  project_id text not null references public.projects (id) on delete cascade,
  task_id    text not null references public.task_events (task_id) on delete cascade,
  title      text not null,
  step       text not null,
  lines      jsonb not null default '[]'::jsonb,
  sent       jsonb not null default '{}'::jsonb,    -- per place: sent, off, or a plain reason
  created_at timestamptz not null default now()
);
create index if not exists reports_project on public.reports (project_id, created_at);
alter table public.reports enable row level security;
