-- Run after 008 (or any time after 007). Guided setup for real teams. Safe to re-run. Adds columns only.
-- projects.onboarding: which optional setup steps the admin skipped, e.g. {"skipped":["repo"]}. The other steps are worked out from real data.
alter table public.projects add column if not exists onboarding jsonb;
-- members.agent_tool: 'hardy' (Hardy's built-in agent) or 'own' (the person's own agent). It sets the default on that person's Handover screen.
alter table public.members add column if not exists agent_tool text;
alter table public.members drop constraint if exists members_agent_tool_check;
alter table public.members add constraint members_agent_tool_check check (agent_tool is null or agent_tool in ('hardy','own'));
-- task_events.done_when: the owner's own words for when the task is finished (the task note's "done when"). Agents receive it with the task.
alter table public.task_events add column if not exists done_when text;
