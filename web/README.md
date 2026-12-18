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
`GEMINI_KEY_1` to `GEMINI_KEY_4`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`. `AUTH_SECRET` is required (16+ characters, the only session signing key; without it sign-in is refused and `/api/health` says `authSecret: false`). Accounts: the creator signs up with email and PIN and confirms the email with a code; others join only through an emailed invite link; sign-in is team, name and PIN. Email needs `RESEND_API_KEY` + `EMAIL_FROM`, or `SMTP_HOST/PORT/USER/PASS` + `EMAIL_FROM`. Optional: `DEFAULT_CAP_CENTS` (default 1000). Run migrations 001 to 011 in order (see `../docs/GO-LIVE-CHECKLIST.md`); 007 (the landing page list) is optional.

## Supabase
Run the files in `supabase/migrations/` in order in the SQL editor. Without `SUPABASE_URL` a production deploy answers 503 `storage_unavailable`; only local dev and tests use memory. `GET /api/health` shows which one is active, whether `AUTH_SECRET` is set, how many Gemini keys are set and, if storage fails, a short reason code (`unreachable`, `timeout`, `auth_rejected`, `schema_missing`, `bad_request`, `upstream_error`). It never shows a value or an address.

## API
`POST /api/auth/signin` · `GET /api/team` · `POST /api/team/create` · `POST /api/team/<action>` for `pin-forgot`, `pin-reset`, `join`, `email-send`, `email-verify`, `invite-create`, `invite-revoke`, `member-remove`, `role-*`, `transfer-*`, `github-connect` and `github-return` · `GET /api/team/join-info`, `me`, `invites`, `transfer` · `POST /api/team/repo` · `GET|POST /api/team/onboarding` · `POST /api/tick` · `GET /api/conflicts` · `POST /api/chat` · `GET|POST /api/handover` · `GET /api/handbacks` · `GET /api/ledger` · `POST /api/approve` · `POST /api/reject` · `GET /api/health` · `/api/agent/next|report|heartbeat|token` · `/api/billing/checkout|portal|status|webhook`

Hardy's rules are pure code in `../packages/hardy-core` (plan check, merge order, tick, ready rule, checks gate, evidence rule, hash chain). `api/_lib/core/` is a generated copy for Vercel (`pnpm sync-core`; a test fails if it is stale). Rules: claims overlap and cap refuse a handover; Approve is the only code that merges, works once, only by the owner, only for the exact commit handed back, and is refused if the branch moved. The ledger (`api/_lib/ledger.ts`) keeps one hash chain per team: each row is hashed with the previous row of the same team.

Approve, Decline, Hand over and Tick need a signed owner session; the token owner must be the task owner. Roles are read from the database on every request, so removing a person or changing a role takes effect at once. Approve merges on GitHub only for a team whose linked repo is the one the server is set up for; otherwise it is recorded in the ledger only and says so. Auth, agent bridge and Hardy chat routes are rate limited per caller address (in memory, per instance).

## Billing (Stripe, TEST mode only)
One function, `api/billing/[action].ts` (actions `checkout`, `portal`, `status`, `webhook`). Do not add another file under `api/`: Vercel Hobby allows 12 functions and this is the 12th.
- Env vars (Vercel): `STRIPE_SECRET_KEY` (must be `sk_test_...`; a live key is refused), `STRIPE_WEBHOOK_SECRET` (`whsec_...`). Optional: `APP_URL` (where Stripe returns people to; otherwise taken from the request).
- Database: run `supabase/migrations/005_stripe_billing.sql` in the Supabase SQL editor (after 003).
- Stripe dashboard (test mode): add a webhook endpoint `https://<your-site>/api/billing/webhook` for `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.deleted`; copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
- Products and prices are created on first use (lookup keys `aurora_credit_pack_500_v1`, `aurora_seat_monthly_v1`). Prices are set in `api/_lib/billing/stripe.ts`.
- Test card: 4242 4242 4242 4242, any future date, any CVC.
