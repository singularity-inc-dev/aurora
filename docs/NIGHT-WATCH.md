# The night watch

Aurora's rules (time limits, repeating jobs, "your computer went quiet") run whenever a screen or an agent calls in. When the only computer goes to sleep, nobody calls in. So a clock from outside has to knock.

**The clock in the database (used for the pilot).** `web/supabase/night-watch.sql` runs once in Supabase. It makes its own secret, keeps it in the database's vault, saves only its fingerprint in `app_settings`, and calls `/api/tick` every 5 minutes. There is nothing to copy. Run the file again to get a new secret.

**Or another clock.** Add `CRON_SECRET` (16 or more random characters) in Vercel and redeploy. Then use GitHub Actions (repo secrets `AURORA_URL` and `CRON_SECRET`; its runs can be hours apart) or Vercel Cron on the Pro plan.

What it does: runs the rules for every team with a running or repeating job. If an agent has not called in for 20 minutes, the person who handed the job over gets one mail. It can never approve, merge or spend beyond a job's own limits.
