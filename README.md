# Aurora

- Aurora is a team handover tool for software teams of 2 to 10 people.
- Each person owns an area of one product and directs their own agent.
- People decide while signed in. Agents build only after a handover.
- Hardy is the neutral referee across different people's agents. It checks claims before work starts.
- Work comes back as a short list of decisions. Nothing shared changes until its owner approves.
- Two parts: a web app in `web/` (the demo for judges) and a Paperclip plugin in `plugin/` (the pilot build).

**Live link:** `<LIVE_URL_PLACEHOLDER>` (not set yet). Demo team: "Enter as Asha / Tom / Rui" on the first screen.

## The 5 rules

1. **Overlap is refused, and the keeper is named.** Two owners cannot hold the same files. The area owner keeps them, otherwise the earlier claim.
2. **Spend stops at the cap.** A handover that costs more than the owner's limit is refused. A running handover stops at its cap.
3. **Approve is the only thing that merges.** It works once, only for the owner, only for the exact commit handed back.
4. **Agents get no merge, deploy, send or delete.** Only people do.
5. **Every action goes in a ledger.** Each row is hashed with the one before it, so edits are detectable.

## How a handover flows

1. The owner adds tasks: a title, the files it changes, a cost estimate.
2. The owner picks tasks and taps **Hand over**.
3. Hardy checks: file overlap, allowed branches, budget. A refusal is written to the ledger.
4. The owner's agent works. A tick watches time and spend and stops anything over its limits.
5. The work comes back as Ready, Blocked or Failed, with evidence.
6. The owner taps **Approve** (merge, once) or **Decline**.
7. Each step is a row in the ledger.

## Environment variables (names only)

Set in Vercel, Project Settings, Environment Variables. Never commit values.

Web app (`web/`):

- `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`
- `GEMINI_KEY_1`, `GEMINI_KEY_2`, `GEMINI_KEY_3`, `GEMINI_KEY_4`, `GEMINI_MODEL`
- `AUTH_SECRET`, `DEFAULT_CAP_CENTS`, `ALLOWED_ORIGIN`
- `GITHUB_TOKEN`, `GITHUB_REPO`, `GITHUB_BASE`
- `DEFAULT_WORKER`, `AGENT_IDLE_MINUTES`, `WORKER_STEP_CENTS`
- `VITE_API_BASE` (browser build, optional)

Billing branch only (`claude/aurora-stripe`, not in this branch): `STRIPE_SECRET_KEY`, `APP_URL`. The webhook signing secret's name is not in the code yet.

Plugin and email service: see `email-service/.env.example` and [DEPLOY.md](DEPLOY.md).

## Migrations, in order

Web app, run in the Supabase SQL editor (`web/supabase/migrations/`):

1. `001_aurora_demo.sql`
2. `002_hardy_core.sql`
3. `003_agent_bridge.sql`
4. `004_accounts.sql`

Plugin (`plugin/migrations/`): `001_task_events` · `002_night_runs` · `003_morning_briefing` · `004_invites_and_pull_requests` · `005_invite_agent_user` · `006_handover` · `007_claims` · `008_conflicts` · `009_join_attempts` · `010_shared_files` · `011_run_flags` · `012_handover_notes` · `013_replay`.

## More

- [What is real, mocked, not built](docs/WHAT-IS-REAL.md)
- [3-minute demo script](docs/DEMO-SCRIPT.md)
- [Submission write-up](docs/SUBMISSION.md)
- [Testing and running it](docs/TESTING.md) (the old README)
- [First real run](FIRST-REAL-RUN.md) · [Deploy](DEPLOY.md) · [Product spec](aurora-v1-spec.md)
