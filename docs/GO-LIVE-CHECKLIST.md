# Go-live checklist

Do these on your own Supabase project and Vercel project. Nothing here is done by the code.

## 1. Environment variables (Vercel → Settings → Environment Variables → Production)

| Name | Needed for | Notes |
| --- | --- | --- |
| `SUPABASE_URL` | Storage | Supabase project URL. Without it every API route answers 503 and the app shows "Storage is not connected". |
| `SUPABASE_SERVICE_KEY` | Storage | Service-role key. Server only. |
| `AURORA_DB_URL` + `AURORA_DB_KEY` | Moving to another database | The address and the secret key of the new project. They win over the two above as soon as both are set. Take them away to go back. |
| `AUTH_SECRET` | Sign-in | 16+ random characters. Changing it signs everyone out. |
| `SARVAM_API_KEY` | Hardy's thinking | Optional. When it is set, Sarvam answers first and Gemini is the spare. `SARVAM_MODEL` (default `sarvam-105b`) and `SARVAM_MAX_TOKENS` (default 4096, the limit of the smallest Sarvam plan) are optional. |
| `GEMINI_KEY_1` … `GEMINI_KEY_4` | Hardy's thinking | At least one, unless Sarvam is set. Keep them as the spare. |
| `GEMINI_MODEL` | optional | Default `gemini-3.8-flash`. If it is set to `gemini-2.5-flash` in Vercel, remove it: Google retired that model on 1 December 2026. |
| `CRON_SECRET` | The night watch | 16+ random characters. See `docs/NIGHT-WATCH.md`. Without it, limits, repeats and the "your computer went quiet" mail only work while a screen or an agent is active. |
| `ADMIN_EMAILS` | The admin page | Your own address. Several with a comma between them. The page is at `#admin` and opens only for an address that was checked with an emailed code. |
| `ALERT_EMAIL` | optional | Your own address. You get a mail (at most one in 30 minutes) when the Aurora server itself fails. Needs email to be set up. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Credits | Test-mode keys only for now. |
| `APP_URL` | Links, GitHub return | The public address of the site. |
| `ALLOWED_ORIGIN` | optional | Only if the site is served from a second address. |
| `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY` | Real merges | See `docs/GITHUB-APP.md`. Leave all three unset and approvals are recorded in the ledger only. |
| `RESEND_API_KEY` + `EMAIL_FROM` **or** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` + `EMAIL_FROM` | Email: verification codes, invites, forgotten password, admin changes | Pick one provider. Without it the app still works: no verify banner is shown, role changes and the admin hand-over are off, and an invite gives the admin a link to copy and send by hand. `EMAIL_FROM` must be an address your provider lets you send from. Port 465 uses TLS from the start; other ports (587) upgrade with STARTTLS. |

Paste values only into Vercel. Never into chat, files or commits.

## 2. Database migrations (Supabase → SQL editor), in this order

`001` … `018` from `web/supabase/migrations/`, each once, in number order. 013 is the handover app, 014 adds several projects, the workspace and the live view, 015 the saved chats, 016 the project map, 017 the refund requests, 018 the admin page, see `docs/HANDOVER-APP.md`. Migrations 006, 008, 009, 010, 011 and 012 are the ones most likely missing on an older project. 011 adds email columns to members and the tables `otp_codes`, `invites` and `admin_transfers`. 012 adds one small table, `mail_tests`, that counts the admin's "Send a test email to me" presses (3 an hour). Both only add; nothing is dropped.

### Email with Gmail (SMTP)
1. In your Google account turn on **2-Step Verification** (Security, 2-Step Verification). App passwords do not exist without it.
2. Open Security, **App passwords**, create one named "Aurora". Google shows 16 letters in four groups with spaces. Copy it.
3. In Vercel set: `SMTP_HOST` = `smtp.gmail.com`, `SMTP_PORT` = `465`, `SMTP_USER` = your full Gmail address, `SMTP_PASS` = the app password, `EMAIL_FROM` = the same Gmail address as `SMTP_USER` (Gmail refuses any other sender).
4. Spaces in the app password are removed for you, but only when the host is exactly `smtp.gmail.com`.
5. Redeploy. Sign in as an admin, open the Team page, and look at the **Email** panel: it should say **Working** (it logs in to Gmail without sending anything). Then press **Send a test email to me** and check your inbox and spam.
If the panel says Failing, it gives one of three plain reasons: the login was refused (wrong address or app password), Aurora could not connect (wrong host or port), or the sender was refused (`EMAIL_FROM` is not the Gmail address).

## 3. What `/api/health` must show

Open `https://<your-site>/api/health`.

| Field | Healthy value |
| --- | --- |
| `green` | `true` (HTTP 200) |
| `storage` / `storageOk` | `"supabase"` / `true` |
| `authSecret` | `true` |
| `chain.ok` | `true` |
| `schema.ok` / `schema.missingMigrations` | `true` / `[]` |
| `hardyModel` | The model Hardy asks first, for example `sarvam-105b`. `null` means no key at all |
| `geminiKeys` | 1 or more, or `sarvam` is `true` |
| `githubApp.configured` | `true` for real merges, otherwise `false` and `missing` lists the setting names |
| `email.configured` | `true` once an email provider is set, `provider` says which |

`storage: "missing"` or `storageOk: false` means nothing can be saved. Fix that first.

## 4. Not covered by tests

Real Supabase, real email delivery and real GitHub were not exercised. Try each once on a throwaway team.
