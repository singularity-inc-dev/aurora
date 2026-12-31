-- Run after 016. Requests for a refund. Each one is answered by a person; nothing in the app pays money back by itself.
-- Additive only: nothing is dropped or rewritten. Safe to re-run. Row level security on and no policies: only the server's service key can read or write.
-- To answer a request: pay it back in Stripe, then change "state" (and "answer", which the customer sees) here in the table editor.

create table if not exists public.refund_requests (
  id         text primary key,                      -- the number the customer sees, like R-7K2M9Q
  project_id text not null,                         -- the team. No link to the projects table on purpose: a request outlives a deleted account
  member_id  text not null,                         -- who asked
  name       text not null,
  email      text,
  rule       text not null check (rule in ('right', 'ours', 'fault', 'mind', 'late')),
  payment    text not null,                         -- the ledger line of the payment, or 'other'
  answers    jsonb not null default '{}'::jsonb,
  state      text not null default 'sent' check (state in ('sent', 'looking', 'agreed', 'paid', 'declined')),
  answer     text,                                  -- our answer, shown to the customer
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists refund_requests_team on public.refund_requests (project_id, created_at desc);
-- One open request for one payment, also when somebody presses twice.
create unique index if not exists refund_requests_open on public.refund_requests (project_id, payment) where state in ('sent', 'looking', 'agreed') and payment <> 'other';
alter table public.refund_requests enable row level security;
