-- Aurora demo backend. Run once in the Supabase SQL editor.
-- Tables follow the event-log model in CLAUDE.md (one row per task), plus a handover note, an owner cap and a hash-chained ledger.
-- Row level security is on with no policies: only the server's service key can read or write. The browser never talks to Supabase.

create table if not exists public.task_events (
  task_id        text primary key,
  owner          text not null,
  agent          text not null default '',
  task_kind      text not null default 'feature',
  title          text not null,
  branch         text not null,
  claims         text[] not null default '{}',   -- repo-relative paths; a plain path covers everything below it
  est_cents      integer not null default 0 check (est_cents >= 0),
  status         text not null check (status in ('proposed','handed_over','handed_back')),
  proposed_at    timestamptz,
  approved_at    timestamptz,
  started_at     timestamptz,
  finished_at    timestamptz,
  checks_result  text check (checks_result in ('passed','failed','not-tested')),
  outcome        text check (outcome in ('accepted','rejected','blocked','failed')),
  reject_reason  text,
  handed_off_to  text,
  head_sha       text,   -- branch head at handback; Approve must name exactly this
  branch_head    text,   -- branch head now
  pr_ref         text,
  merged_at      timestamptz
);
create index if not exists task_events_owner_status on public.task_events (owner, status);

create table if not exists public.owner_caps (
  owner        text primary key,
  cap_cents    integer not null check (cap_cents >= 0),
  spent_cents  integer not null default 0 check (spent_cents >= 0)
);

create table if not exists public.handover_notes (
  id                text primary key,
  owner             text not null,
  away_label        text not null,
  task_ids          text[] not null default '{}',
  cap_cents         integer not null check (cap_cents >= 0),
  allowed_branches  text not null,
  report_back       text not null,
  created_at        timestamptz not null default now()
);

-- Each row hashes its own fields plus the previous row's hash (sha256, see api/_lib/ledger.ts).
-- seq is the primary key, so two writers can never both extend the chain from the same row.
create table if not exists public.ledger (
  seq         integer primary key,
  ts          text not null,        -- ISO-8601 UTC string, part of the hash input
  who         text not null,
  what        text not null,
  allowed_by  text not null,
  model       text not null,
  kind        text not null check (kind in ('agents','manual','handovers','approval','blocked')),
  prev_hash   text not null,
  hash        text not null unique
);

alter table public.task_events    enable row level security;
alter table public.owner_caps     enable row level security;
alter table public.handover_notes enable row level security;
alter table public.ledger         enable row level security;

-- Demo seed (safe to re-run). Ledger rows are seeded by the API on first read so their hashes are computed by the same code that verifies them.
insert into public.owner_caps (owner, cap_cents) values ('asha',800),('tom',1200),('rui',600) on conflict do nothing;

insert into public.task_events (task_id,owner,agent,title,branch,claims,est_cents,status,proposed_at,approved_at,started_at,finished_at,checks_result,handed_off_to,head_sha,branch_head,pr_ref) values
 ('t-webhook-tests','asha','claude-code','Webhook tests','feat/webhook-tests','{tests/webhooks}',300,'proposed',now()-interval '3 hours',null,null,null,null,'Tom''s agent',null,null,null),
 ('t-ledger-migration','asha','cursor','Ledger migration','feat/ledger-v2','{db/migrations/ledger,src/ledger}',350,'proposed',now()-interval '3 hours',null,null,null,null,'Hardy',null,null,null),
 ('t-invoice-pdf','asha','codex','Invoice PDF','feat/invoice-pdf','{src/invoices}',200,'proposed',now()-interval '3 hours',null,null,null,null,null,null,null,null),
 ('t-schema-tweak','asha','cursor','Payments schema tweak','feat/schema-tweak','{payments/schema.sql}',100,'proposed',now()-interval '3 hours',null,null,null,null,'Hardy',null,null,null),
 ('t-refund-api','tom','claude-code','Refund API','feat/refund-api','{src/refunds,payments/schema.sql}',400,'handed_over',null,now()-interval '2 hours',now()-interval '2 hours',null,null,null,null,null,null),
 ('t-webhook-retries','rui','claude-code','Webhook retries','feat/webhook-retries','{src/webhooks}',250,'handed_over',null,now()-interval '1 hour',now()-interval '1 hour',null,null,null,null,null,null),
 ('t-rounding','asha','cursor','Currency rounding fix','fix/currency-rounding','{src/money}',150,'handed_back',null,now()-interval '9 hours',null,now()-interval '1 hour','passed',null,'c3e7b10','c3e7b10','PR #211'),
 ('t-sigcheck','asha','claude-code','Webhook signature check','feat/webhook-sig','{src/webhooks/sig}',180,'handed_back',null,now()-interval '9 hours',null,now()-interval '2 hours','passed',null,'b4c9a77','f00d1e2','PR #209'),
 ('t-ratelimit','tom','codex','Rate limit on /charge','feat/rate-limit','{src/charge}',220,'handed_back',null,now()-interval '9 hours',null,now()-interval '1 hour','passed',null,'a91f3c2','a91f3c2','PR #214')
on conflict do nothing;
