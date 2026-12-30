# The night watch

Aurora's rules (time limits, repeating jobs, "your computer went quiet") run whenever a screen or an agent calls in. When the only computer goes to sleep, nobody calls in. So a clock from outside has to knock.

1. In Vercel, add `CRON_SECRET`: 16 or more random characters. Redeploy.
2. Pick one clock:
   - **GitHub Actions (free).** In the repo's settings, Secrets and variables, Actions, add `AURORA_URL` (like `https://your-site.vercel.app`) and `CRON_SECRET` (the same value). `.github/workflows/night-watch.yml` then calls every 15 minutes. GitHub runs schedules only from the main branch, and can be some minutes late.
   - **Vercel Cron (Pro plan).** The free plan only allows one run a day, which is too few. On Pro, add `"crons": [{ "path": "/api/tick", "schedule": "*/5 * * * *" }]` to `web/vercel.json`. Vercel sends `CRON_SECRET` by itself.
3. Test it: Actions, Night watch, Run workflow. The log must say `"ok":true`.

What it does: runs the rules for every team with a running or repeating job. If an agent has not called in for 20 minutes, the person who handed the job over gets one mail. It can never approve, merge or spend beyond a job's own limits.
