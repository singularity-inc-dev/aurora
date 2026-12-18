# Go-live checklist

Do these on your own Supabase project and Vercel project. Nothing here is done by the code.

## 1. Environment variables (Vercel → Settings → Environment Variables → Production)

| Name | Needed for | Notes |
| --- | --- | --- |
| `SUPABASE_URL` | Storage | Supabase project URL. Without it every API route answers 503 and the app shows "Storage is not connected". |
| `SUPABASE_SERVICE_KEY` | Storage | Service-role key. Server only. |
| `AUTH_SECRET` | Sign-in | 16+ random characters. Changing it signs everyone out. |
| `GEMINI_KEY_1` … `GEMINI_KEY_4` | Agent work | At least one. |
| `GEMINI_MODEL` | optional | Default `gemini-2.5-flash`. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Credits | Test-mode keys only for now. |
| `APP_URL` | Links, GitHub return | The public address of the site. |
| `ALLOWED_ORIGIN` | optional | Only if the site is served from a second address. |
| `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY` | Real merges | See `docs/GITHUB-APP.md`. Leave all three unset and approvals are recorded in the ledger only. |
| `RESEND_API_KEY` + `EMAIL_FROM` **or** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` + `EMAIL_FROM` | Email: verification codes, invites, forgotten PIN, admin changes | Pick one provider. Without it the app still works, but those features say plainly that email is not set up (an admin can copy an invite link by hand). `EMAIL_FROM` must be an address your provider lets you send from. Port 465 uses TLS from the start; other ports (587) upgrade with STARTTLS. |

Paste values only into Vercel. Never into chat, files or commits.

## 2. Database migrations (Supabase → SQL editor), in this order

`001` … `011` from `web/supabase/migrations/`, each once, in number order. Migrations 006, 008, 009, 010 and 011 are the ones most likely missing on an older project. 011 adds email columns to members and the tables `otp_codes`, `invites` and `admin_transfers`. It only adds; nothing is dropped.

## 3. What `/api/health` must show

Open `https://<your-site>/api/health`.

| Field | Healthy value |
| --- | --- |
| `green` | `true` (HTTP 200) |
| `storage` / `storageOk` | `"supabase"` / `true` |
| `authSecret` | `true` |
| `chain.ok` | `true` |
| `schema.ok` / `schema.missingMigrations` | `true` / `[]` |
| `geminiKeys` | 1 or more |
| `githubApp.configured` | `true` for real merges, otherwise `false` and `missing` lists the setting names |
| `email.configured` | `true` once an email provider is set, `provider` says which |

`storage: "missing"` or `storageOk: false` means nothing can be saved. Fix that first.

## 4. Not covered by tests

Real Supabase, real email delivery and real GitHub were not exercised. Try each once on a throwaway team.
