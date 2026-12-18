-- Run after 011. A one-line record for each "Send a test email to me" press, so the server can allow 3 an hour. Additive only. Safe to re-run.
-- Nothing about the message is stored: only who pressed it and when.
create table if not exists public.mail_tests (
  id         text primary key default gen_random_uuid()::text,
  team       text not null,
  member     text not null,
  created_at timestamptz not null default now()
);
create index if not exists mail_tests_member_created on public.mail_tests (member, created_at);
alter table public.mail_tests enable row level security;
