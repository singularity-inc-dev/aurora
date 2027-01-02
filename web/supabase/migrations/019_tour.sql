-- Run after 018. What each person has already been shown: the welcome tour, the updates, and whether Hardy may suggest a next job.
-- Additive only and safe to re-run.
alter table public.members add column if not exists seen jsonb;   -- {"welcome":"<time>","updates":["<id>"],"suggest":false}
