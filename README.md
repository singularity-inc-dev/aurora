# Aurora

- Aurora is a team handover tool for software teams of 2 to 10 people.
- Each person owns an area of one product and directs their own agent.
- People decide while signed in. Agents build only after a handover.
- Hardy is the neutral referee across different people's agents. It checks claims before work starts.
- Work comes back as a short list of decisions. Nothing shared changes until its owner approves.
- Two parts: a web app in `web/` (the Beta Version) and a Paperclip plugin in `plugin/` (the pilot build).

**Live link:** https://web-ivory-eta-90.vercel.app. The front page (`/`) is the landing page (launch countdown, "Join a pilot" list, "Beta Version" button). Every team is real: you create it with your email and a PIN, confirm the email with a 6-digit code, then follow the guided setup. Teammates join only through an emailed invite link.

## The 5 rules

1. **Overlap is refused, and the keeper is named.** Two owners cannot hold the same files. The area owner keeps them, otherwise the earlier claim.
2. **Spend stops at the cap.** A handover that costs more than the owner's limit is refused. A running handover stops at its cap.
3. **Approve is the only thing that merges.** It works once, only for the owner, only for the exact commit handed back.
4. **Agents get no merge, deploy, send or delete.** Only people do.
5. **Every action goes in a ledger.** Each team has its own chain: every row is hashed with the one before it in that team's chain, so edits are detectable.

Approve merges on GitHub only when the team has a linked repo that the server is set up for. Otherwise it says "Recorded in ledger only, GitHub not linked" and merges nothing.

## How a handover flows

1. The owner adds tasks: a title, the files it changes, a cost estimate.
2. The owner picks tasks and taps **Hand over**.
3. Hardy checks: file overlap, allowed branches, budget and team credits. A refusal is written to the ledger.
4. The owner's agent works: either the built-in Gemini worker (sample work) or the owner's own machine through the agent bridge (`tools/aurora-agent`). A tick runs every 30 seconds while someone is signed in and stops anything over its limits.
5. The work comes back as Ready, Blocked or Failed, with evidence.
6. The owner taps **Approve** (merge, once) or **Decline**.
7. Each step is a row in the ledger.

## Environment variables (names only)

Set in Vercel, Project Settings, Environment Variables. Never commit values.

Web app (`web/`):

- `AUTH_SECRET` is required, at least 16 characters. It is the only key that signs sessions. If it is missing or too short, sign-in is refused with a clear error and `/api/health` reports `authSecret: false`. There is no fallback to any other key.
- `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` (required in production: without them the API answers 503 `storage_unavailable` and the app says so; memory storage is for local testing and tests only)
- Email, one of: `RESEND_API_KEY` + `EMAIL_FROM`, or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` + `EMAIL_FROM` (codes and invites; without it those actions answer 503 `email_not_configured`)
- `GEMINI_KEY_1` to `GEMINI_KEY_4`, `GEMINI_MODEL`
- `DEFAULT_CAP_CENTS`, `ALLOWED_ORIGIN`
- `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_SLUG` (real merges, through a GitHub App each team installs on its own repo; see [docs/GITHUB-APP.md](docs/GITHUB-APP.md))
- `DEFAULT_WORKER`, `AGENT_IDLE_MINUTES`, `WORKER_STEP_CENTS`
- `STRIPE_SECRET_KEY` (a `sk_test_` key; a live key is refused), `STRIPE_WEBHOOK_SECRET`, `APP_URL`
- `VITE_API_BASE` (browser build, optional)

Plugin and email service: see `email-service/.env.example` and [DEPLOY.md](DEPLOY.md).

## Migrations, in order

Web app, run in the Supabase SQL editor (`web/supabase/migrations/`):

1. `001_aurora_demo.sql`
2. `002_hardy_core.sql`
3. `003_agent_bridge.sql`
4. `004_accounts.sql`
5. `005_stripe_billing.sql`
6. `006_project_repo_url.sql` (optional: without it, repo links are off and everything else works)
7. `007_waitlist.sql` (optional: without it, the landing page's "Join a pilot" form answers "not switched on yet" and everything else works)
8. `008_remove_demo.sql`
9. `009_onboarding.sql`
10. `010_github_installation.sql`
11. `011_accounts_otp_invites.sql` (emails, codes, invites, admin hand-over; accounts need it)
12. `012_mail_tests.sql` (counts the admin's test emails; only the "Send a test email" button needs it)

A full list with what each unlocks, and the check `GET /api/health` runs per migration, is in [docs/GO-LIVE-CHECKLIST.md](docs/GO-LIVE-CHECKLIST.md).

Plugin (`plugin/migrations/`): `001_task_events` · `002_night_runs` · `003_morning_briefing` · `004_invites_and_pull_requests` · `005_invite_agent_user` · `006_handover` · `007_claims` · `008_conflicts` · `009_join_attempts` · `010_shared_files` · `011_run_flags` · `012_handover_notes` · `013_replay`.

## Limits to know

- Vercel Hobby allows 12 functions. The web app uses exactly 12 (`web/api/*.ts` plus `agent/[action].ts` and `billing/[action].ts`). Add routes inside an existing function, not as a new file.
- Rate limits (per caller address, counted separately on each server instance): sign-in 10 a minute, team create 5, invite and account actions 30 a minute each, repo link 20, agent bridge 120, Hardy chat 20.
- Team credits are one shared balance for the whole deployment, not one per team.

## More

- [Go-live checklist](docs/GO-LIVE-CHECKLIST.md)
- [What is real, mocked, not built](docs/WHAT-IS-REAL.md)
- [GitHub App setup](docs/GITHUB-APP.md)
- [Control audit](AUDIT.md)
- [Removing the old demo team from a database](docs/REMOVE-DEMO.md)
- [Submission write-up](docs/SUBMISSION.md)
- [Testing and running it](docs/TESTING.md) (the old README)
- [First real run](FIRST-REAL-RUN.md) · [Deploy](DEPLOY.md) · [Product spec](aurora-v1-spec.md)
