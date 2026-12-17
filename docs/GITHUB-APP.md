# Real merges: the Aurora GitHub App

Any team can link any GitHub repo (nobody approves it). A **real** merge also needs the team to connect the Aurora GitHub App to that repo, once.
There is no server-wide GitHub token: a token that could write to any repo a team names would let one team merge into another's.

## What you set up (once, as the Aurora owner)

1. **Create the App.** GitHub, Settings, Developer settings, GitHub Apps, New GitHub App.
   - Name: for example `Aurora Hardy`. The URL slug it gets is `GITHUB_APP_SLUG`.
   - Homepage URL: your site.
   - **Setup URL: `https://<your-domain>/`** (the site root, nothing after it). Tick "Redirect on update". GitHub sends people back there with `?installation_id=...&state=...`.
   - Webhook: untick Active (Aurora does not use webhooks from GitHub).
   - Repository permissions: **Contents: Read and write**, **Pull requests: Read and write**, **Metadata: Read-only**. Nothing else.
   - Where can it be installed: **Any account**.
2. **Make a private key** on the App page ("Generate a private key"). A `.pem` file downloads.
3. **Set three settings in Vercel** (Production and Preview):
   - `GITHUB_APP_ID`: the numeric App ID on the App page.
   - `GITHUB_APP_PRIVATE_KEY`: the whole `.pem` text. If your host wants one line, replace each line break with `\n`.
   - `GITHUB_APP_SLUG`: the slug from step 1.
   Never commit these. Delete the downloaded `.pem` after pasting it.
4. **Run migration `web/supabase/migrations/010_github_installation.sql`** in the Supabase SQL editor (it only adds two columns).
5. Redeploy.

Until all three settings exist, the Connect button is hidden and the app says "Real merges are not switched on yet. Approvals are recorded in the ledger only." Linking a repo still works.

## What a team does

1. Links the repo (any format: `owner/repo`, a github.com URL, `.git`, `git@github.com:...`). Once. It is remembered everywhere.
2. Presses **Connect GitHub for real merges** (Team page, or setup step 2). GitHub asks which repo(s) to install the App on; the team picks that repo.
3. GitHub sends them back. Aurora checks the signed state (10 minutes, single use), asks GitHub with the App's own key whether the installation exists and covers the linked repo, and only then stores the installation id.

## What Approve does

- No installation: "Recorded in ledger only, GitHub not connected". Nothing is sent to GitHub.
- Installation: Aurora makes a short-lived token with the App key, limited to that one repo with only `contents:write` and `pull_requests:write`, opens (or reuses) the pull request into the repo's default branch and squash-merges it with the exact commit that was handed back. Branch protection decides; Aurora never bypasses it. The token is never logged or stored.
- Linking a different repo drops the stored installation: the new repo has to be connected on its own.
