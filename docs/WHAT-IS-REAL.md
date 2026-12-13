# What is real, mocked, and not built

Checked against the code in this branch. "Real" means the code exists and has tests. It does not mean it has run in production.

Aurora is the neutral referee across different people's agents. Nothing below claims it is the only one.

| Area | Status | Detail |
|------|--------|--------|
| Teams and PIN accounts | Real | Create a team, add members, scrypt-hashed PINs with lockout, signed sessions. Data is scoped per team. |
| Demo team (Asha, Tom, Rui) | Mocked | Fixed sample data, no PIN, labelled DEMO. |
| Claim overlap check | Real | Pure code in `packages/hardy-core`. Refuses and names the keeper. |
| Area owners (CODEOWNERS) | Mocked in the web app | Fixed areas for the demo team only. Real teams use "earlier claim". The plugin reads real CODEOWNERS files. |
| Credit cap | Real | Checked before a handover and reserved atomically. The tick stops a run at its cap. |
| Handover and tick rules | Real | Time limits, step time-outs, retries, window end. Tested. |
| Approve merges once | Real | Owner only, exact commit, double tap refused. |
| Merge on GitHub | Real if configured | Only when `GITHUB_TOKEN` and `GITHUB_REPO` are set and the branch came from an agent on its own machine. Otherwise the merge is recorded in the ledger only, and the app says so. |
| Hash-chained ledger | Real | Each row hashes the one before. The Ledger page shows Verified or the broken row. Not anchored outside the database. |
| Built-in worker | Mocked | A Gemini-based worker writes sample work, not a full engineering agent. Needs `GEMINI_KEY_*`. |
| Own-machine agent bridge | Real, little field use | An agent polls the API for work and reports back. |
| Agent on a real repository (plugin) | Real in test beds | Isolated per-person agents, checks gate, handback email, merge replay. Not yet run end to end with a real Claude agent. |
| Collision audit | Real | Read-only tool that measures overlap in a team's git history. |
| Credits page | Mocked | The balance (190 of 500) and the invoice are fixed text. |
| Stripe checkout | Not built here | Exists on branch `claude/aurora-stripe` (checkout, portal, status, migration 005). Not merged into this branch. The Buy button is disabled. |
| Stripe webhook | Not built | A stub that returns 501 on that branch. Seats and credits are not updated by payment yet. |
| Auto top-up | Mocked | A toggle with no effect. |
| Pricing | Not decided | Prices on screen are examples. |
| Per-owner GitHub approval ("your own review") | Not built | Spec gap. |
| Risk tiers, generated screens | Not built | Planned for later milestones. |
| Slack, phone, WhatsApp channels | Not built | Email only in the plugin. |
| Tests | Real | `pnpm test` in `web/` covers trust rules, hash chain, accounts and the API. |
