-- Give one pilot team its credits. Not a migration: run it by hand, once per team.
-- 1. Change the email to the team admin's email.  2. Change the number.  3. Press Run. It shows the team and its new balance.
with who as (
  select m.project_id, p.name from public.members m join public.projects p on p.id = m.project_id
  where lower(m.email) = lower('admin@their-company.com') and m.role = 'admin' and not p.solo
), give as (
  insert into public.team_credits (team_id, credits) select project_id, 2000 from who
  on conflict (team_id) do update set credits = excluded.credits, updated_at = now()
  returning team_id, credits
)
select who.name as team, give.credits as credits_now from give join who on who.project_id = give.team_id;
-- No row shown = no team with that admin email yet. They must sign up and create the team first.
