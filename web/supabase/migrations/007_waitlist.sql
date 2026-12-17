-- Run after 006. The landing page's "Join a pilot" list. Safe to re-run.
-- Only the server (service key) reads or writes it; row level security stays on with no policies, so the public key sees nothing.
create table if not exists public.waitlist (
  id         bigint generated always as identity primary key,
  email      text not null,
  email_key  text generated always as (lower(email)) stored,
  team_size  text not null check (team_size in ('solo','2-4','5-10','11+')),
  answer     text check (answer is null or char_length(answer) <= 300),
  created_at timestamptz not null default now()
);
create unique index if not exists waitlist_email_key on public.waitlist (email_key);
alter table public.waitlist enable row level security;
