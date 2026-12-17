# Remove the demo team from the database

Migration `web/supabase/migrations/008_remove_demo.sql` deletes everything that belongs to the demo team (`project_id = 'demo'`). Nothing else is touched. It drops no table and no column. It has **not** been run against any database by anyone but you.

## What it deletes

| Table | What goes |
| --- | --- |
| `task_events` | the demo tasks (Webhook tests, Currency rounding fix, ...) |
| `runs` | their runs |
| `branch_commits` | their stored commits |
| `handover_notes` | the demo handover notes |
| `owner_caps` | the demo caps (Asha, Tom, Rui) |
| `ledger` | every ledger row of the demo team |

Two things to know before you run it:

1. **Stripe test events.** Until now, the ledger rows the Stripe webhook wrote had no team, so the database filed them under `demo`. They are test-mode records. The migration deletes them with the rest, and the counts list them on their own line (`ledger (of which billing rows)`). From now on new Stripe rows go under their own label (`aurora-team`) and are never part of any team's ledger. The Stripe tables (`stripe_events`, `stripe_customers`, `team_credits`) are not touched, so the credit balance stays as it is.
2. **Ledger chains.** Deleting rows must not make another team's chain look broken. So the migration first keeps, for each deleted ledger row, only its position and hashes (no names, no text) in a new table `ledger_erased`. Aurora reads that table when it checks a chain. Do not delete `ledger_erased`.

## 1. Back up first (Supabase)

1. Open your project in Supabase.
2. **Database → Backups**. If you are on a plan with daily backups, press **Create backup** (or note the time of the latest one). On the free plan there is no one-click backup, so use step 3 instead.
3. Download your own copy: **Table Editor**, open each of the six tables above, then **Export → CSV**. Also export `projects` and `members`. Keep the files somewhere private; they contain your team's data.

## 2. Look at the counts without changing anything

In the Supabase **SQL Editor**, paste this and press Run. It only reads.

```sql
select 'task_events' as table_name, count(*) from public.task_events where project_id = 'demo'
union all select 'runs', count(*) from public.runs where project_id = 'demo'
union all select 'branch_commits', count(*) from public.branch_commits where task_id in (select task_id from public.task_events where project_id = 'demo')
union all select 'handover_notes', count(*) from public.handover_notes where project_id = 'demo'
union all select 'owner_caps', count(*) from public.owner_caps where project_id = 'demo'
union all select 'ledger', count(*) from public.ledger where project_id = 'demo'
union all select 'ledger (billing rows)', count(*) from public.ledger where project_id = 'demo' and kind = 'billing'
union all select 'all other teams: ledger rows', count(*) from public.ledger where project_id <> 'demo';
```

Check that "all other teams" is the number you expect. Those rows are kept.

## 3. Run it

Open `web/supabase/migrations/008_remove_demo.sql`, paste the whole file into the SQL Editor, press Run. The last result is a table with a **before** and an **after** column for each table. Every **after** must be `0`. If any is not, the script stops with an error and changes nothing.

If you want a dry run first, change the last word `commit;` to `rollback;`, run it, read the counts, then put `commit;` back and run again.

## 4. Check afterwards

1. The same counts query as in step 2 should now show 0 for every demo line.
2. Open `https://<your-site>/api/health`. `"chain": {"ok": true, ...}` means every team's chain still checks out.
3. Sign in to a real team and open the Ledger screen. It should show that team's rows, and the chain line should say it is intact.
4. Run `009_onboarding.sql` (adds two columns for the guided setup) if you have not.

## If something looks wrong

Restore from the backup you made in step 1. Because the migration is one transaction, a failure part-way changes nothing.
