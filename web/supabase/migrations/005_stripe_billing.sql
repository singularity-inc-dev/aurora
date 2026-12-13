-- Run after 003 (004 is on another branch and does not matter here). Stripe billing, TEST mode. Safe to re-run.
-- Only the server's service key reads or writes these tables (row level security on, no policies).

create table if not exists public.team_credits (
  team_id        text primary key,
  credits        integer not null default 0 check (credits >= 0),
  seats          integer not null default 0 check (seats >= 0),
  seat_status    text,
  seats_event_at timestamptz,          -- newest Stripe event that set the seats, so an old event cannot overwrite a newer one
  updated_at     timestamptz not null default now()
);
-- Starter balance for the demo team (the number the Credits screen always showed). Set it to 0 here if you want to start empty.
insert into public.team_credits (team_id, credits) values ('aurora-team', 190) on conflict (team_id) do nothing;

create table if not exists public.stripe_events (
  event_id       text primary key,     -- Stripe's evt_... id: the idempotency key
  type           text not null,
  team_id        text,
  summary        text not null,
  stripe_created timestamptz not null,
  received_at    timestamptz not null default now(),
  ledger_seq     integer               -- the ledger row written for this event
);

create table if not exists public.stripe_customers (
  team_id         text primary key,
  customer_id     text not null unique,
  subscription_id text,
  created_at      timestamptz not null default now()
);

alter table public.team_credits    enable row level security;
alter table public.stripe_events   enable row level security;
alter table public.stripe_customers enable row level security;

-- The ledger gets a 'billing' kind.
alter table public.ledger drop constraint if exists ledger_kind_check;
alter table public.ledger add constraint ledger_kind_check check (kind in ('agents','manual','handovers','approval','blocked','billing'));

-- One transaction: record the event id, then apply it. The same id twice changes nothing.
create or replace function public.apply_stripe_event(p jsonb) returns jsonb language plpgsql as $$
declare n integer; seq integer; team text := p->>'team_id'; created timestamptz := (p->>'created')::timestamptz;
begin
  insert into public.stripe_events (event_id, type, team_id, summary, stripe_created)
  values (p->>'event_id', p->>'type', team, p->>'summary', created)
  on conflict (event_id) do nothing;
  get diagnostics n = row_count;
  if n = 0 then
    select ledger_seq into seq from public.stripe_events where event_id = p->>'event_id';
    return jsonb_build_object('applied', false, 'ledgered', seq is not null);
  end if;
  if team is not null then
    insert into public.team_credits (team_id) values (team) on conflict (team_id) do nothing;
    update public.team_credits set credits = credits + coalesce((p->>'credits')::integer, 0), updated_at = now() where team_id = team;
    if jsonb_typeof(p->'seats') = 'number' then
      update public.team_credits set seats = (p->>'seats')::integer, seat_status = p->>'seat_status', seats_event_at = created, updated_at = now()
      where team_id = team and (seats_event_at is null or created >= seats_event_at);
    end if;
  end if;
  return jsonb_build_object('applied', true, 'ledgered', false);
end $$;
