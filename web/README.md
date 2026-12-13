# Aurora web (demo)

React UI plus a small demo API (Vercel functions in `api/`).

```bash
pnpm install
pnpm dev     # UI and API together at http://localhost:5173 (in-memory data unless Supabase vars are set)
pnpm test    # trust rules, hash chain, key rotation
pnpm build
```

## Deploy (Vercel)
Root Directory `web`. Set in Project Settings, Environment Variables (never commit them):
`GEMINI_KEY_1` to `GEMINI_KEY_4`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`. Sign-in: set `OWNER_PIN_ASHA`, `OWNER_PIN_TOM`, `OWNER_PIN_RUI` (or one `DEMO_PIN`) so owners must enter a PIN. With none set the demo is open: anyone can sign in as any owner (`/api/health` shows `auth`). Session tokens are signed with a key derived from `AUTH_SECRET`, or else from `SUPABASE_SERVICE_KEY` / `GEMINI_KEY_1`. Optional: `WORKER_STEP_CENTS` (demo price of one worker step, default 25), `GEMINI_MODEL` (default `gemini-2.5-flash`), `VITE_API_BASE` (default same-site `/api`), `ALLOWED_ORIGIN` (only if the UI is on another origin).

## Supabase
Run `supabase/migrations/001_aurora_demo.sql`, then `002_hardy_core.sql`, in the SQL editor. Without `SUPABASE_URL` the API keeps demo data in memory (lost on a cold start). `GET /api/health` shows which one is active and how many Gemini keys are set, never the values.

## API
`POST /api/session` · `POST /api/tick` · `GET /api/conflicts` · `POST /api/chat` · `GET|POST /api/handover` · `GET /api/handbacks` · `GET /api/ledger` · `POST /api/approve` · `POST /api/reject` · `GET /api/health`

Hardy's rules are pure code in `../packages/hardy-core` (plan check, merge order, tick, ready rule, checks gate, evidence rule, hash chain). `api/_lib/core/` is a generated copy for Vercel (`pnpm sync-core`; a test fails if it is stale). Rules as used by the demo: claims overlap and cap refuse a handover; Approve is the only code that merges, works once, only by the owner, only for the exact commit handed back, and is refused if the branch moved. The ledger (`api/_lib/ledger.ts`) hashes each row with the previous one.

Approve, Decline, Hand over and Tick need a signed owner session; the token owner must be the task owner. In open-demo mode sign-in itself is free, so do not point this at real data. Without Supabase the API keeps state in one server instance's memory, which is unreliable on Vercel across requests: set Supabase for the end-to-end flow.

## Billing (Stripe, TEST mode only)
One function, `api/billing/[action].ts` (actions `checkout`, `portal`, `status`, `webhook`). Do not add another file under `api/`: Vercel Hobby allows 12 functions and this is the 12th.
- Env vars (Vercel): `STRIPE_SECRET_KEY` (must be `sk_test_...`; a live key is refused), `STRIPE_WEBHOOK_SECRET` (`whsec_...`). Optional: `APP_URL` (where Stripe returns people to; otherwise taken from the request).
- Database: run `supabase/migrations/005_stripe_billing.sql` in the Supabase SQL editor (after 003).
- Stripe dashboard (test mode): add a webhook endpoint `https://<your-site>/api/billing/webhook` for `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.deleted`; copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
- Products and prices are created on first use (lookup keys `aurora_credit_pack_500_v1`, `aurora_seat_monthly_v1`). Prices are set in `api/_lib/billing/stripe.ts`.
- Test card: 4242 4242 4242 4242, any future date, any CVC.
