-- Run after 009. Real merges through a GitHub App (one installation per team). Safe to re-run. Adds columns only.
-- projects.github_installation_id: the GitHub App installation that covers the team's linked repo. Set only after the server has
--   asked GitHub (with the App's own key) that this installation exists and covers that repo. Null = Approve is recorded in the ledger only.
-- projects.github_connect_nonce: makes a "Connect GitHub" link single-use. Cleared the moment the link comes back.
alter table public.projects add column if not exists github_installation_id text;
alter table public.projects add column if not exists github_connect_nonce text;
