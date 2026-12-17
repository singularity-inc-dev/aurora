# What is real, mocked, and not built

Checked against the code on the main branch. "Real" means the code exists and has tests. It does not mean it has run in production.

Aurora is the neutral referee across different people's agents. Nothing below claims it is the only one.

| Area | Status | Detail |
|------|--------|--------|
| Front page (`/`) | Real | The standalone landing page, ported as it was (3D particle scene, countdown, "Join a pilot" form, privacy page at `#/privacy`). The countdown runs to one date in `web/src/config.ts` (the date that page already showed); after it the page says "Pilots are open" with an Open app button. "Try the demo" enters the labelled demo team. |
| "Join a pilot" list | Real, stores only | `/api/waitlist` saves email, team size and the optional answer (migration 007, one row per email). It does not send any email or write to a sheet, and the privacy page text still describes the old set-up: see the open points in the pull request. |
| Teams and PIN accounts | Real | Create a team, add members, scrypt-hashed PINs with lockout, signed sessions. Data is scoped per team. |
| Session signing | Real | Needs `AUTH_SECRET` (16+ characters). No fallback key; without it sign-in is refused. |
| Rate limits | Real, per instance | Sign-in, team create, add member, repo link, demo entry, agent bridge and Hardy chat. Counted in memory on each server instance, so it is not a global quota. |
| Demo team (Asha, Tom, Rui) | Mocked | Fixed sample data, no PIN, labelled DEMO. If the server cannot be reached, the app switches to an in-browser "offline demo" with example data; nothing is saved. |
| Demo and GitHub | Blocked in code | The demo team never reaches a real GitHub merge, even with `GITHUB_TOKEN` set. Tested. |
| Claim overlap check | Real | Pure code in `packages/hardy-core`. Refuses and names the keeper. |
| Area owners (CODEOWNERS) | Mocked in the web app | Fixed areas for the demo team only. Real teams use "earlier claim". The plugin reads real CODEOWNERS files. |
| Credit cap | Real | Checked before a handover and reserved atomically. The tick stops a run at its cap. |
| Team credits | Real, one shared balance | Handovers take credits. The balance is one number for the whole deployment, not one per team. |
| Handover and tick rules | Real | Time limits, step time-outs, retries, window end. Tested. |
| Approve merges once | Real | Owner only, exact commit, double tap refused. |
| Merge on GitHub | Real if configured, real teams only | Only when `GITHUB_TOKEN` and `GITHUB_REPO` are set and the branch came from an agent on its own machine. Otherwise the merge is recorded in the ledger only, and the app says so. |
| Repo link | Real, display only | A team admin can link a GitHub address. It is shown as a link; nothing merges or pushes to it. Needs migration 006. |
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
