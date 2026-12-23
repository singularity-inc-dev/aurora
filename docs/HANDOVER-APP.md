# The handover app

What the new screens do, how to switch them on, and what is not proven yet. Settings and email are explained in `GO-LIVE-CHECKLIST.md`, real merges in `GITHUB-APP.md`.

## Switch it on

1. **Database first.** Run `web/supabase/migrations/013_jobs.sql` in the Supabase SQL editor (after 001 to 012). It only adds tables and columns. Do this before the new code goes live.
2. **Settings.** The same ones as before, in Vercel. `PILOT_CREDITS` is new and optional: how many of Hardy's credits a new space starts with (500 when left out).
3. **Deploy**, then open `/api/health`. `green` must be `true` and `schema.missingMigrations` must be empty.

## Try it (about 15 minutes, use a throwaway repository)

1. Sign up with a name, an email and a PIN. No team is asked for. A team is made later, on the Team page.
2. Agents page: press **Make my key**, then copy the line it shows. Run it in the project folder on the computer where Claude Code or Codex is signed in. The folder must have no uncommitted files, `git push` must work there, and it needs a test command.
3. Home page: write one small job. On the review card, name the files it may change and press **Yes, hand it over**.
4. Leave the helper window open and the computer awake. The result comes to the Results page and by email.
5. Press **Approve**. With the GitHub App connected it merges. Without it, only the ledger is written.

## What Hardy does with each step

- Sends it back when tests fail or were not run, when nothing was changed, when a file outside the job was changed, or when too many lines were changed. After the allowed tries it stops the job and says why.
- Passes a "proof" check only when the agent names a test file that is part of the change and the project's tests passed. Everything else is left for the person to judge.
- Two jobs that touch the same files do not run together. The second one starts from the first one's finished branch, and cannot be approved before it.

## What the helper does when something goes wrong

| Situation | What happens |
| --- | --- |
| Claude Code or Codex hits its usage limit | Waits, tries every 15 minutes, says so in the job's chat. Uses up no try. |
| Not signed in, or it crashes | Counts as a try, with the reason shown. |
| Tests never finish | Stopped after 30 minutes and counted as failed. |
| Files outside the job were changed | The helper puts them back before the next try. |
| `git push` stops working | Counts as a try, so the agent is not run over and over. |
| Your own uncommitted files are in the folder | The step waits and the chat says so. Nothing of yours is touched. |

## Limits

- The tests run on the person's computer, not on Hardy's server. Hardy trusts the helper's report.
- Hardy cannot yet tell when an agent weakens a test inside the files it may change.
- Two separate jobs that ran side by side are not tested together.
- What is typed inside Claude Code's own window is not shown in Aurora. A message written in Aurora reaches the agent at its next step.
- The computer has to stay awake with the helper running.
- The credits shown for agents are an estimate. Only Hardy's credits are charged.
- The signed-in pages are made for a desktop. The phone layout comes later.

## Tested, and not tested

Tested: the unit tests, the whole journey in a browser with two people and real git repositories, and the same journey on a local Postgres with all 13 migrations. A stand-in program played the part of the agent.

Not tested: a signed-in Claude Code or Codex, the live Supabase project, Gemini, the GitHub App, Resend or Gmail, Slack, Discord and Stripe. Try each one once before a customer does.

## See the screens without a server

`pnpm preview:screens` in `web/` opens every screen with made-up people and jobs. It is never part of the real site.
