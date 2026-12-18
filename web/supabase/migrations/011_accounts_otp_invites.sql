-- Run after 010. Email addresses, one-time codes, invites and admin transfers. Additive only: nothing is dropped or rewritten. Safe to re-run.
-- Like every table here, these have row level security on and no policies: only the server's service key can read or write.

alter table public.members add column if not exists email             text;
alter table public.members add column if not exists email_verified_at timestamptz;
-- One address per person inside a team (comparison ignores case).
create unique index if not exists members_project_email on public.members (project_id, lower(email)) where email is not null;

-- One-time codes. The code itself is never stored: only an HMAC of it, keyed by the server's AUTH_SECRET.
create table if not exists public.otp_codes (
  id          text primary key default gen_random_uuid()::text,
  purpose     text not null check (purpose in ('verify_email','reset_pin','role_change','admin_transfer')),
  subject     text not null,                 -- the member id the code belongs to
  team        text not null,
  email       text not null,                 -- where it was sent (lower case); used to count sends per address
  code_hash   text not null,
  attempts    integer not null default 0,    -- wrong tries; the code dies at 5
  expires_at  timestamptz not null,          -- 10 minutes after it was made
  consumed_at timestamptz,                   -- set once, on the first correct use
  created_at  timestamptz not null default now(),
  meta        jsonb
);
create index if not exists otp_codes_subject_created on public.otp_codes (subject, created_at);
create index if not exists otp_codes_email_created   on public.otp_codes (email, created_at);
alter table public.otp_codes enable row level security;

-- Invites. Only a hash of the join link's secret is stored.
create table if not exists public.invites (
  id          text primary key default gen_random_uuid()::text,
  token_hash  text not null unique,
  team        text not null references public.projects (id) on delete cascade,
  name        text not null,
  email       text not null,                 -- lower case; the link works for this address only
  role        text not null check (role in ('admin','member')),
  agent_tool  text check (agent_tool in ('hardy','own')),
  emailed     boolean not null default false, -- true when Aurora sent the link to that address (this is what proves the address)
  expires_at  timestamptz not null,          -- 7 days
  used_at     timestamptz,
  revoked_at  timestamptz,
  created_by  text not null,                 -- member id of the admin
  created_at  timestamptz not null default now()
);
create index if not exists invites_team on public.invites (team);
alter table public.invites enable row level security;

-- Admin hand-over requests: the current admin offers the role, the chosen member accepts or declines within 48 hours.
create table if not exists public.admin_transfers (
  id          text primary key default gen_random_uuid()::text,
  team        text not null references public.projects (id) on delete cascade,
  from_member text not null,
  to_member   text not null,
  status      text not null check (status in ('pending','accepted','declined','cancelled','expired')),
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
create index if not exists admin_transfers_team on public.admin_transfers (team, status);
alter table public.admin_transfers enable row level security;
