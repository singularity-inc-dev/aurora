# First real run: connect your own agent

For one owner. Do this on your own machine, next to your own Claude Code or Codex.
Hardy never sees your agent's keys. Hardy only sees the branch name, the commit id, the file list and the test result.

## Set up once
1. Open the live Aurora site. One person presses Create a team (name, your name, a PIN of 6+ characters) and becomes admin. The admin adds everyone else on the Team page, then each person signs in with team, name and PIN.
2. Mint your agent token. In a terminal: sign in, then ask for a token.
   ```bash
   curl -s -X POST "$AURORA_URL/api/auth/signin" -H 'content-type: application/json' -d '{"project":"YOUR-TEAM","name":"YOUR-NAME","pin":"YOUR-PIN"}'
   ```
   Copy the `token` from the answer into `SESSION`, then:
   ```bash
   curl -s -X POST "$AURORA_URL/api/agent/token" -H "authorization: Bearer $SESSION"
   ```
3. Put the new token in your shell. It lasts 7 days. Never paste it in chat or commit it.
   ```bash
   export AURORA_URL=https://your-site.vercel.app
   export AURORA_AGENT_TOKEN=paste-the-token-here
   ```
4. Copy `tools/aurora-agent/aurora-agent.mjs` next to your repo. It needs Node 18 or newer.

## Each handover
5. In Aurora, open Handover. Pick your tasks. Set "Who does the work" to "My own agent". Press Hand over.
6. If Hardy refuses, read the reason. An overlapping claim names who keeps the file. Fix the claim and try again.
7. In your repo, fetch your note: `node aurora-agent.mjs next`. It prints the task, the branch, the allowed files, the time and the budget.
8. Create the branch named in the note and start your agent on that brief. Change only the allowed files.
9. Keep Hardy informed. In a second terminal run `node aurora-agent.mjs watch`. If Hardy hears nothing for the idle time (15 minutes by default), the task stops with "stopped: agent idle".
10. When the agent is done, commit and push the branch yourself: `git push origin <branch>`.
11. Report it: `node aurora-agent.mjs report --test-cmd "npm test"`. Use `--tests not-tested` if you ran nothing. Not tested is never Ready.
12. Hardy checks the report. Files outside the allowed list fail it. No changes fails it.
13. In Aurora, open the Cockpit. The task is in "Needs you". Read the evidence. Press Approve or Decline.
14. Approve merges once, for the exact commit you reported. If the branch moved after your report, Approve refuses.

## To merge on GitHub for real (optional)
15. Create the Aurora GitHub App and set its three settings in Vercel, then run migration 010: see `docs/GITHUB-APP.md`. Each team links its own repo and presses "Connect GitHub" once.
16. Redeploy. Now Approve opens a pull request from your branch and squash-merges that exact commit.
17. Without those two variables, Approve only writes to the ledger. Nothing reaches GitHub.

## One-time database step
18. Run `web/supabase/migrations/003_agent_bridge.sql` and then `004_accounts.sql` in Supabase, after 001 and 002.

## Check it worked
19. Open `/api/health`. It must say green.
20. Open the Ledger. Every step is there and the chain verifies.

## Know the limits
- The test result is your agent's own claim. Hardy does not run your tests and cannot read your branch. The report says so.
- Hardy cannot scan your branch for secrets. Do that on your machine before you push.
- Agent tokens are for the agent API only. They can never approve, decline, hand over or tick.
