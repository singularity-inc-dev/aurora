-- Run after 001. Adds what Hardy's tick, worker and gate need. Safe to re-run.

alter table public.task_events add column if not exists ready_state text check (ready_state in ('ready','blocked','failed'));
alter table public.task_events add column if not exists evidence    jsonb;
alter table public.task_events add column if not exists agent_note  text;    -- text the agent wrote: the API always labels it "written by the agent"
alter table public.task_events add column if not exists acceptance  jsonb not null default '[]'::jsonb;  -- static checks the gate runs: [{"path","contains"}]

-- One run per handed-over task. Every state change is UPDATE ... WHERE state = old (compare-and-swap).
create table if not exists public.runs (
  task_id              text primary key references public.task_events(task_id),
  note_id              text not null,
  owner                text not null,
  state                text not null check (state in ('running','handed_back','blocked','failed','stopped')),
  started_at           timestamptz not null,
  last_step_at         timestamptz not null,
  window_end           timestamptz not null,
  handover_cap_cents   integer not null check (handover_cap_cents >= 0),
  task_cap_cents       integer not null check (task_cap_cents >= 0),
  task_spent_cents     integer not null default 0 check (task_spent_cents >= 0),
  task_minutes         integer not null check (task_minutes >= 5),
  step_timeout_minutes integer not null default 60,
  retries              integer not null default 0,
  max_retries          integer not null default 1,
  step_count           integer not null default 0,
  ticket_done          boolean not null default false,
  blocked_reason       text
);
create index if not exists runs_state on public.runs (state);

-- The agent's patch, stored as a commit on the task's branch. The gate runs on exactly these files.
create table if not exists public.branch_commits (
  task_id     text primary key references public.task_events(task_id),
  base_sha    text not null,
  head_sha    text not null,
  files       jsonb not null,
  summary     text not null default '',
  created_at  timestamptz not null default now()
);

alter table public.runs           enable row level security;
alter table public.branch_commits enable row level security;

update public.task_events set acceptance = '[{"path":"tests/webhooks/signature.test.js","contains":"signature"}]' where task_id = 't-webhook-tests';
update public.task_events set acceptance = '[{"path":"db/migrations/ledger/002_ledger_v2.sql","contains":"create table"}]' where task_id = 't-ledger-migration';
update public.task_events set acceptance = '[{"path":"src/invoices/pdf.js","contains":"export"}]' where task_id = 't-invoice-pdf';
update public.task_events set ready_state = 'ready', evidence = '[{"check":"tests","ok":true,"detail":"seeded demo handback"}]'::jsonb
  where task_id in ('t-rounding','t-sigcheck','t-ratelimit') and ready_state is null;

-- Conflict card demo: two Ready heads that both write src/fees.
insert into public.task_events (task_id,owner,agent,title,branch,claims,est_cents,status,approved_at,finished_at,checks_result,ready_state,evidence,head_sha,branch_head,pr_ref) values
 ('t-fee-a','tom','claude-code','Fee rounding (version A)','feat/fee-rounding-a','{src/fees}',200,'handed_back',now()-interval '8 hours',now()-interval '2 hours','passed','ready','[{"check":"tests","ok":true,"detail":"seeded demo handback"}]'::jsonb,'1a2b3c4','1a2b3c4','PR #216'),
 ('t-fee-b','rui','codex','Fee tax rules (version B)','feat/fee-tax-b','{src/fees/rules}',180,'handed_back',now()-interval '8 hours',now()-interval '2 hours','passed','ready','[{"check":"tests","ok":true,"detail":"seeded demo handback"}]'::jsonb,'5d6e7f8','5d6e7f8','PR #217')
on conflict do nothing;
