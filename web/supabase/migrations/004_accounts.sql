-- Run after 003. Real teams and PIN accounts. Safe to re-run. Existing rows become the demo project.
create table if not exists public.projects (
  id         text primary key default gen_random_uuid()::text,
  name       text not null,
  name_key   text generated always as (lower(name)) stored,
  created_at timestamptz not null default now()
);
create unique index if not exists projects_name_key on public.projects (name_key);

create table if not exists public.members (
  id              text primary key default gen_random_uuid()::text,
  project_id      text not null references public.projects (id) on delete cascade,
  name            text not null,
  name_key        text generated always as (lower(name)) stored,
  role            text not null check (role in ('admin','member')),
  pin_hash        text not null,           -- scrypt, hex. Never returned by any API.
  pin_salt        text not null,           -- random per member, hex
  failed_attempts integer not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now()
);
create unique index if not exists members_project_name on public.members (project_id, name_key);  -- unique (project_id, lower(name))

alter table public.task_events    add column if not exists project_id text not null default 'demo';
alter table public.runs           add column if not exists project_id text not null default 'demo';
alter table public.handover_notes add column if not exists project_id text not null default 'demo';
alter table public.ledger         add column if not exists project_id text not null default 'demo';
alter table public.owner_caps     add column if not exists project_id text not null default 'demo';
-- owner_caps was keyed by owner alone; it is now keyed by (project, owner).
alter table public.owner_caps drop constraint if exists owner_caps_pkey;
alter table public.owner_caps add primary key (project_id, owner);
create index if not exists task_events_project on public.task_events (project_id);
create index if not exists ledger_project on public.ledger (project_id);

alter table public.projects enable row level security;
alter table public.members  enable row level security;   -- no policies: only the server's service key can read or write
