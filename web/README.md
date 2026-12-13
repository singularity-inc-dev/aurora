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
`GEMINI_KEY_1` to `GEMINI_KEY_4`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`. Optional: `GEMINI_MODEL` (default `gemini-2.5-flash`), `VITE_API_BASE` (default same-site `/api`), `ALLOWED_ORIGIN` (only if the UI is on another origin).

## Supabase
Run `supabase/migrations/001_aurora_demo.sql` once in the SQL editor. Without `SUPABASE_URL` the API keeps demo data in memory (lost on a cold start). `GET /api/health` shows which one is active and how many Gemini keys are set, never the values.

## API
`POST /api/chat` · `GET|POST /api/handover` · `GET /api/handbacks` · `GET /api/ledger` · `POST /api/approve` · `POST /api/reject` · `GET /api/health`

Trust rules live in `api/_lib/rules.ts`: claims overlap and cap refuse a handover; Approve is the only code that merges, works once, only by the owner, only for the exact commit handed back, and is refused if the branch moved. The ledger (`api/_lib/ledger.ts`) hashes each row with the previous one.

The demo API has no login: anyone with the URL can act as any demo owner. Do not point it at real data.
