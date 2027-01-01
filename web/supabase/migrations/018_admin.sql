-- Run after 017. Aurora's own admin page: who signed in, paused accounts, the keys Hardy thinks with, and a log of what the admin did.
-- Additive only: nothing is dropped or rewritten. Safe to re-run. Row level security on and no policies: only the server's service key can read or write.

alter table public.members add column if not exists blocked_at timestamptz;   -- paused by Aurora's admin: no sign-in and no agent until it is cleared

-- One line per try to sign in. Kept 90 days. No IP address is stored.
create table if not exists public.sign_ins (
  id          text primary key default gen_random_uuid()::text,
  member_id   text not null references public.members (id) on delete cascade,
  project_id  text not null,
  name        text not null,
  email       text,
  ok          boolean not null,
  how         text not null check (how in ('password', 'signup', 'invite', 'reset')),
  device      text,                       -- "Chrome on Windows"
  at          timestamptz not null default now()
);
create index if not exists sign_ins_at on public.sign_ins (at desc);
create index if not exists sign_ins_member on public.sign_ins (member_id, at desc);
alter table public.sign_ins enable row level security;

-- Settings of the whole Aurora server. Keys are sealed (AES-256-GCM with a key made from AUTH_SECRET) before they get here.
create table if not exists public.app_settings (
  name        text primary key,
  value       jsonb not null,
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);
alter table public.app_settings enable row level security;

create table if not exists public.admin_log (
  id          text primary key default gen_random_uuid()::text,
  who         text not null,
  what        text not null,
  at          timestamptz not null default now()
);
create index if not exists admin_log_at on public.admin_log (at desc);
alter table public.admin_log enable row level security;
