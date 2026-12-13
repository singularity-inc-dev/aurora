# Demo script (3 minutes)

One line per step. Bold is what to click. Times are a pacing guide.

Before you film: the app is deployed with Supabase set, and `DEFAULT_CAP_CENTS` is left at its default (1000 = $10.00 per member). Do the dry run once; a real team is fresh each time, so pick a new team name.

| # | Time | Step | What to click or type |
|---|------|------|-----------------------|
| 1 | 0:00 | Create a team | On the first screen, in **Create a team**: type a team name, your name, a PIN of 6+ characters. **Create team**. You are the admin. |
| 2 | 0:20 | Add two members | Tab **Team**. Name `Tom`, PIN, Role. **Add person**. Repeat with `Rui`. |
| 3 | 0:40 | Hand over a task | Tab **Handover**. Under the task list, type title `Invoice export`, files `src/invoices`, estimate `300`. **Add task**. Tick it. **Hand over**. |
| 4 | 1:05 | Overlap refused, keeper named | Sign out. Sign in as Tom. **Handover**. Add task `Invoice totals`, files `src/invoices/totals.ts`, estimate `200`. Tick it. **Hand over**. Hardy refuses and the red box names the keeper ("claimed it first"). |
| 5 | 1:35 | Over-cap spend stopped | Still as Tom. Set **Credit cap** above your limit (for example `99999`), or add a task estimated at `5000`. **Hand over**. Refused: "over your owner limit". |
| 6 | 2:00 | Approve merges once | Sign in as the first member. Tab **Cockpit**, the "Needs you" list. **Approve** on the Ready task. Tap again: "Already decided". |
| 7 | 2:20 | Ledger chain Verified | Tab **Ledger**. Point at **Chain: Verified**. Click the **Blocked** filter to show the two refusals. |
| 8 | 2:40 | Buy 500 credits | Tab **Credits**. **Buy 500 credits**. On Stripe's page use test card `4242 4242 4242 4242`, any future date, any CVC. Back in Aurora, the Ledger has a billing row, and the webhook row is in `stripe_events`. |

## Read before filming

- **Step 8 does not work on this branch.** The **Buy 500 credits** button is disabled ("Stripe not connected yet"). Checkout code is on the separate branch `claude/aurora-stripe`; its webhook handler is a stub that returns 501 ("comes in the next commit"). Do not film step 8 until the webhook is built and merged. Until then, say it is next.
- **Step 6 needs a Ready task.** A task becomes Ready after a tick. Press **Tick** on the Cockpit, or wait. With the Gemini keys unset the worker cannot produce work.
- **Step 4 needs the first task still open.** Do not Approve before step 4.
- **Step 4's keeper line:** in a real team there are no CODEOWNERS areas, so the keeper is the earlier claim. Areas exist only in the demo team.
- The demo team (Asha, Tom, Rui) is fixed sample data and needs no PIN. Use it only if you skip steps 1 and 2.
- These steps are written from the code. I did not run them against the deployed app.
