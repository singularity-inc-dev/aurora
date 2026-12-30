# Real merges: the Aurora GitHub App

Any team can link any GitHub repo (nobody approves it). A **real** merge also needs the team to connect the Aurora GitHub App to that repo, once.
There is no server-wide GitHub token: a token that could write to any repo a team names would let one team merge into another's.

## What you set up (once, as the Aurora owner)

1. **Create the App.** GitHub, Settings, Developer settings, GitHub Apps, New GitHub App.
   - Name: for example `Aurora Hardy`. The URL slug it gets is `GITHUB_APP_SLUG`.
   - Homepage URL: your site.
   - Callback URL: leave empty. "Request user authorization (OAuth) during installation": leave unticked. Aurora does not sign anyone in with GitHub.
   - Expire user authorization tokens: not used.
   - **Setup URL: `https://<your-domain>/`** (the site root, nothing after it). Tick "Redirect on update". GitHub sends people back there with `?installation_id=...&state=...`.
   - Webhook: untick Active (Aurora does not use webhooks from GitHub).
   - Repository permissions: **Contents: Read and write**, **Pull requests: Read and write**, **Metadata: Read-only**, **Checks: Read-only** (so Aurora can refuse a merge when a check on GitHub is red). Nothing else.
   - Where can it be installed: **Any account**.
2. **Make a private key** on the App page ("Generate a private key"). A `.pem` file downloads.
3. **Set three settings in Vercel** (Production and Preview):
   - `GITHUB_APP_ID`: the numeric App ID on the App page.
   - `GITHUB_APP_PRIVATE_KEY`: the whole `.pem` text, from `-----BEGIN` to `-----END ...-----`. Paste it as it is (several lines), or on one line with each line break written as `\n`; both work. It must contain the words `PRIVATE KEY`, or the setting counts as missing.
   - `GITHUB_APP_SLUG`: the slug from step 1.
   Never commit these. Delete the downloaded `.pem` after pasting it.
4. **Run migration `web/supabase/migrations/010_github_installation.sql`** in the Supabase SQL editor (it only adds two columns).
5. Redeploy.

Check it: open `https://<your-domain>/api/health`. `githubApp.configured` must be `true`; if not, `githubApp.missing` lists the setting names that are absent. (Names only, never values.)

Until all three settings exist, the Connect button is hidden and admins see one line: "Real merges are not switched on for this Aurora server yet. Approvals are recorded in the ledger only." Linking a repo still works.

## What a team does

1. Links the repo (any format: `owner/repo`, a github.com URL, `.git`, `git@github.com:...`). Once. It is remembered everywhere.
2. Presses **Connect GitHub for real merges** (Team page, or setup step 2). Aurora sends them to `https://github.com/apps/<GITHUB_APP_SLUG>/installations/new?state=...`; GitHub asks which repo(s) to install the App on, and the team picks that repo.
3. GitHub sends them back to the Setup URL (the site root) with `?installation_id=...&state=...`. Aurora keeps both for that browser tab only, cleans the address bar, and asks the server to finish. The server checks the signed state (10 minutes, single use, made for that team), asks GitHub with the App's own key whether the installation exists and covers the linked repo (`GET /repos/<owner>/<repo>/installation`), and only then stores the installation id.

Only an admin can connect. Linking a different repo drops the stored installation: the new repo has to be connected on its own.

## What Approve does

- Server has no App settings: "Recorded in ledger only, real merges are not switched on for this Aurora server yet." Nothing is sent to GitHub.
- No repo linked / not connected: "Recorded in ledger only, GitHub not linked" / "GitHub not connected". Nothing is sent to GitHub.
- Connected, and the task has a branch on GitHub, in this order:
  1. Mints a short-lived token with the App key, limited to that one repo with only `contents:write` and `pull_requests:write`. Kept in memory for this one merge; never logged or stored.
  2. Reads the repo's default branch and checks the task branch on GitHub still points at the exact commit that was handed back.
  3. Looks for a pull request for that branch. A merged one for that same commit means it is already done; an open one is reused; otherwise one is opened into the default branch.
  4. Squash-merges it with the `sha` of that commit, so GitHub itself refuses if the head moved.
  Branch protection decides. Aurora never bypasses it, never forces, never uses admin override.
- If anything refuses, the task goes back to waiting (nothing is recorded as merged), the ledger gets a "Refused to merge" line, and the owner can fix it and approve again, or decline.

## What each problem looks like

| Situation | What the owner sees | What Aurora does |
| --- | --- | --- |
| App uninstalled from the repo's account | "The Aurora GitHub App is no longer installed on this repo ... connect GitHub again on the Team page." | Marks the team as not connected, ledger line "GitHub disconnected". |
| App suspended | "... is suspended on this account ... Un-suspend it on GitHub, then connect again." | Same. |
| Repo removed from the installation | "... no longer has access to this repo ... connect GitHub again and pick the repo." | Same. |
| Branch protection not satisfied | "GitHub did not allow the merge: <GitHub's own one-line reason>. Aurora does not bypass branch protection." | Nothing merged; connection kept. |
| Merge conflict | "This branch conflicts with <default branch> ... Fix the conflict on the branch, or decline." | Nothing merged; connection kept. |
| Pull request already merged | "Merged (PR #n was already merged on GitHub)." | No second merge; recorded as approved. |
| Branch already inside the default branch | "Everything on this branch is already in <base>. There is nothing to merge." | Nothing merged. |
| Branch deleted or renamed | "The branch is no longer on GitHub." | Nothing merged. |
| Branch moved after handback | "The branch on GitHub no longer points at the commit that was handed back." | Nothing merged. |
| GitHub rate limit | "GitHub is limiting how often Aurora can call it ... Try again in N." | Nothing merged; connection kept. |
| Any other GitHub error | "GitHub refused the <step> (HTTP <status>)." Never GitHub's body. | Nothing merged. |

GitHub's reason line is cut to one plain line of at most 240 characters. Nothing else GitHub returns is shown.

## What was and was not tested

Everything above is tested against a pretend GitHub in `web/tests/github-app.test.ts` and `web/tests/github-edge.test.ts`: the connect link, the signed return, the installation check, the token request, the pull request, the merge, and each row of the table. A real GitHub App has not been exercised yet: create the App, connect a throwaway repo, and approve one task before relying on it.
