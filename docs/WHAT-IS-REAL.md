# What is real, mocked, and not built

Checked against the code on the main branch. "Real" means the code exists and has tests. It does not mean it has run in production.

Aurora is the neutral referee across different people's agents. Nothing below claims it is the only one.

| Area | Status | Detail |
|------|--------|--------|
| Front page (`/`) | Real | The standalone landing page, ported as it was (3D particle scene, countdown, "Join a pilot" form, privacy page at `#/privacy`). The countdown runs to one date in `web/src/config.ts` (the date that page already showed); after it the page says "Pilots are open" with an Open app button. The "Beta Version" button goes to the sign-in and team-creation screen. |
| "Join a pilot" list | Real, stores only | `/api/waitlist` saves email, team size and the optional answer (migration 007, one row per email). It does not send any email or write to a sheet,. The privacy page was rewritten to match the code on 18 December 2026. |
| Teams and PIN accounts | Real | Create a team (needs an email), scrypt-hashed PINs with lockout, signed sessions. Roles and membership are read from the database on every request. Data is scoped per team. |
| Email codes (OTP) | Real, tested with a stub mailer only | 6 digits, stored as a hash, 10 minutes, 5 tries, single use, 3 sends an hour. Needs Resend or SMTP settings and migration 011. No real email has been sent by this code yet. |
| Invites and joining | Real, tested with a stub mailer only | Admin invites by email; a one-use, 7-day link bound to that address. The admin always sees the link (box with Copy link, and again in the open-invites list) and can send it by hand; if the email fails the invite is kept and the reason is given in plain words. No open sign-up into a team. |
| Agent choice | Real | Asked at each handover ("Who does this task?": Hardy's built-in agent, or your own agent on your machine); the last choice is remembered in the browser. It is not a member setting any more; the old `members.agent_tool` column stays in the database and is not read or written. |
| Email status and test | Real, tested with fakes only | Team page, admin only: Working / Not set up / Failing with a plain reason, and "Send a test email to me" (3 an hour, counted in the database; needs migration 012). SMTP is checked by logging in without sending; Resend can only be checked by sending. With email off there is no verify banner and role changes and the admin hand-over are disabled. |
| Forgot PIN | Real, tested with a stub mailer only | Code by email, then a new PIN. Sessions already open are not ended (they are stateless). |
| Admin hand-over | Real, tested with a stub mailer only | Code plus PIN from the admin, then the member accepts within 48 hours; the old admin becomes a member. |
| Storage | Real | Production never falls back to memory: without Supabase settings the API says `storage_unavailable`. `/api/health` shows mode and migration checks. Not run against a live Supabase from here. |
| Session signing | Real | Needs `AUTH_SECRET` (16+ characters). No fallback key; without it sign-in is refused. |
| Rate limits | Real, per instance | Sign-in, team create, add member, repo link, agent bridge and Hardy chat. Counted in memory on each server instance, so it is not a global quota. |
| Claim overlap check | Real | Pure code in `packages/hardy-core`. Refuses and names the keeper. |
| Area owners (CODEOWNERS) | Not in the web app | Real teams use "earlier claim". The plugin reads real CODEOWNERS files. |
| Credit cap | Real | Checked before a handover and reserved atomically. The tick stops a run at its cap. |
| Team credits | Real, one shared balance | Handovers take credits. The balance is one number for the whole deployment, not one per team. |
| Handover and tick rules | Real | Time limits, step time-outs, retries, window end. Tested. |
| Approve merges once | Real | Owner only, exact commit, double tap refused. |
| Merge on GitHub | Real if configured, any team; tested only against a pretend GitHub | Only when the server has the GitHub App settings, the team linked a repo and connected the App to it, and the branch came from an agent on its own machine. Otherwise the merge is recorded in the ledger only, and the app says so. Uninstalled, suspended, repo removed, protected branch, conflict, moved branch, already merged and rate limit each have their own message. There is no shared token. |
| Repo link | Real | A team admin links a GitHub address (`owner/name` or a URL). It is the repository a connected App merges into. Needs migration 006. |
| Hash-chained ledger | Real | One chain per team. Each row hashes the one before it in the same team's chain. The Ledger page shows Verified or the broken row. Not anchored outside the database. Older rows written as one shared chain still verify. |
| Built-in worker | Mocked | A Gemini-based worker writes sample work, not a full engineering agent. Needs `GEMINI_KEY_*`. |
| Own-machine agent bridge | Real, little field use | An agent polls the API for work and reports back (`tools/aurora-agent`). |
| Agent on a real repository (plugin) | Real in test beds | Isolated per-person agents, checks gate, handback email, merge replay. Not yet run end to end with a real Claude agent. |
| Collision audit | Real | Read-only tool that measures overlap in a team's git history. |
| Stripe (test mode only) | Real, test mode | Checkout for a 500-credit pack and a seat subscription, billing portal, and a webhook that checks Stripe's signature and records each event once. A live key is refused. No real money moves. |
| Pricing | Not decided | Prices on screen are examples. |
| Auto top-up | Not built | |
| Per-owner GitHub approval ("your own review") | Not built | Spec gap. |
| Risk tiers, generated screens | Not built | Planned for later milestones. |
| Slack, phone, WhatsApp channels | Not built | Email only in the plugin. |
| Tests | Real | `pnpm test` in `web/` and in `packages/hardy-core`. |
