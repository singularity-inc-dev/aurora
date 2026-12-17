-- Run after 007. Removes the demo team (project_id = 'demo') and all of its rows. Read docs/REMOVE-DEMO.md first, and take a backup.
-- One transaction. It does not drop any table or column. Real teams' rows are not touched.
--
-- What it does, in order:
--   1. counts the demo rows in every table that holds team data (the "before" column),
--   2. keeps the position of each demo ledger row (sequence number and hashes only, no text) in a new table, ledger_erased,
--      so the hash chain of every other team still verifies after the rows are gone,
--   3. deletes the demo rows, children first,
--   4. counts again (the "after" column) and stops with an error, undoing everything, if any demo row is left,
--   5. shows the before/after counts, then commits.
-- To only look at the counts without changing anything, replace the final "commit;" with "rollback;".

begin;

create temporary table demo_counts (table_name text primary key, before_rows bigint, after_rows bigint) on commit drop;

-- 1. before
insert into demo_counts (table_name, before_rows) values
  ('branch_commits', (select count(*) from public.branch_commits where task_id in (select task_id from public.task_events where project_id = 'demo'))),
  ('runs',           (select count(*) from public.runs           where project_id = 'demo')),
  ('handover_notes', (select count(*) from public.handover_notes where project_id = 'demo')),
  ('owner_caps',     (select count(*) from public.owner_caps     where project_id = 'demo')),
  ('task_events',    (select count(*) from public.task_events    where project_id = 'demo')),
  ('ledger',         (select count(*) from public.ledger         where project_id = 'demo')),
  ('ledger (of which billing rows)', (select count(*) from public.ledger where project_id = 'demo' and kind = 'billing'));

-- 2. keep the links of the erased ledger rows (no names, no text)
create table if not exists public.ledger_erased (
  seq        integer primary key,
  prev_hash  text not null,
  hash       text not null,
  project_id text not null,
  erased_at  timestamptz not null default now()
);
alter table public.ledger_erased enable row level security;  -- only the server's service key can read it
insert into public.ledger_erased (seq, prev_hash, hash, project_id)
  select seq, prev_hash, hash, project_id from public.ledger where project_id = 'demo'
  on conflict (seq) do nothing;

-- 3. delete, children first
delete from public.branch_commits where task_id in (select task_id from public.task_events where project_id = 'demo');
delete from public.runs           where project_id = 'demo';
delete from public.handover_notes where project_id = 'demo';
delete from public.owner_caps     where project_id = 'demo';
delete from public.task_events    where project_id = 'demo';
delete from public.ledger         where project_id = 'demo';

-- 4. after, and a safety stop
update demo_counts set after_rows = case table_name
  when 'branch_commits' then (select count(*) from public.branch_commits where task_id in (select task_id from public.task_events where project_id = 'demo'))
  when 'runs'           then (select count(*) from public.runs           where project_id = 'demo')
  when 'handover_notes' then (select count(*) from public.handover_notes where project_id = 'demo')
  when 'owner_caps'     then (select count(*) from public.owner_caps     where project_id = 'demo')
  when 'task_events'    then (select count(*) from public.task_events    where project_id = 'demo')
  when 'ledger'         then (select count(*) from public.ledger         where project_id = 'demo')
  else (select count(*) from public.ledger where project_id = 'demo' and kind = 'billing') end;

do $$
begin
  if exists (select 1 from demo_counts where after_rows <> 0) then
    raise exception 'Demo rows are still there. Nothing was changed.';
  end if;
end $$;

-- 5. the answer: before and after, per table
select table_name, before_rows, after_rows from demo_counts order by table_name;

commit;
