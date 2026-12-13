-- Run after 005. A display-only link to the project's GitHub repo. Safe to re-run.
-- Nothing reads this column to merge or push; it is only shown on the Cockpit and the Team page.
alter table public.projects add column if not exists repo_url text;
alter table public.projects drop constraint if exists projects_repo_url_check;
alter table public.projects add constraint projects_repo_url_check
  check (repo_url is null or repo_url ~ '^https://github\.com/[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$');
