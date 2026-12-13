-- Run after 002. Adds the own-machine agent bridge. Safe to re-run.
alter table public.runs        add column if not exists worker   text not null default 'gemini' check (worker in ('gemini','agent'));
alter table public.task_events add column if not exists external boolean not null default false;  -- true = a real git branch reported by an agent
