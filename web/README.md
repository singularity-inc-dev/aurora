# Aurora web

React UI (landing page at `/`, the app under `#/cockpit` and the other tabs) plus the API (Vercel functions in `api/`).

```bash
pnpm install
pnpm dev     # UI and API together at http://localhost:5173 (in-memory data unless Supabase vars are set; a random AUTH_SECRET is made for each dev run)
pnpm test    # trust rules, hash chains, accounts, rate limits, billing, UI
pnpm build
```

## Deploy (Vercel)
Root Directory `web`. Set in Project Settings, Environment Variables (never commit them):
`GEMINI_KEY_1` to `GEMINI_KEY_4`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`. `AUTH_SECRET` is required (16+ characters, the only session signing key; without it sign-in is refused and `/api/health` says `authSecret: false`). Accounts: people create a team in the app and sign in with team, name and PIN (no PIN env vars). Optional: `DEFAULT_CAP_CENTS` (credit limit given to each new member, default 1000). Run migrations 001 to 005 in order; 006 (repo links) and 007 (the landing page list) are optional.

## Supabase
Run the files in `supabase/migrations/` in order in the SQL editor. Without `SUPABASE_URL` the API keeps demo data in memory (lost on a cold start). `GET /api/health` shows which one is active, whether `AUTH_SECRET` is set, how many Gemini keys are set and, if storage fails, a short reason code (`unreachable`, `timeout`, `auth_rejected`, `schema_missing`, `bad_request`, `upstream_error`). It never shows a value or an address.

## API
`POST /api/auth/signin` · `POST /api/auth/demo` · `GET /api/team` · `POST /api/team/create` · `POST /api/team/member` · `POST /api/team/repo` · `POST /api/tick` · `GET /api/conflicts` · `POST /api/chat` · `GET|POST /api/handover` · `GET /api/handbacks` · `GET /api/ledger` · `POST /api/approve` · `POST /api/reject` · `GET /api/health` · `/api/agent/next|report|heartbeat|token` · `/api/billing/checkout|portal|status|webhook`

Hardy's rules are pure code in `../packages/hardy-core` (plan check, merge order, tick, ready rule, checks gate, evidence rule, hash chain). `api/_lib/core/` is a generated copy for Vercel (`pnpm sync-core`; a test fails if it is stale). Rules as used by the demo: claims overlap and cap refuse a handover; Approve is the only code that merges, works once, only by the owner, only for the exact commit handed back, and is refused if the branch moved. The ledger (`api/_lib/ledger.ts`) keeps one hash chain per team: each row is hashed with the previous row of the same team.

Approve, Decline, Hand over and Tick need a signed owner session; the token owner must be the task owner. The demo team (Asha, Tom, Rui) needs no PIN and is fixed sample data; real teams always need a PIN. The demo never merges on GitHub, even if `GITHUB_TOKEN` is set. Auth, agent bridge and Hardy chat routes are rate limited per caller address (in memory, per instance).

## Billing (Stripe, TEST mode only)
One function, `api/billing/[action].ts` (actions `checkout`, `portal`, `status`, `webhook`). Do not add another file under `api/`: Vercel Hobby allows 12 functions and this is the 12th.
- Env vars (Vercel): `STRIPE_SECRET_KEY` (must be `sk_test_...`; a live key is refused), `STRIPE_WEBHOOK_SECRET` (`whsec_...`). Optional: `APP_URL` (where Stripe returns people to; otherwise taken from the request).
- Database: run `supabase/migrations/005_stripe_billing.sql` in the Supabase SQL editor (after 003).
- Stripe dashboard (test mode): add a webhook endpoint `https://<your-site>/api/billing/webhook` for `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.deleted`; copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
- Products and prices are created on first use (lookup keys `aurora_credit_pack_500_v1`, `aurora_seat_monthly_v1`). Prices are set in `api/_lib/billing/stripe.ts`.
- Test card: 4242 4242 4242 4242, any future date, any CVC.
