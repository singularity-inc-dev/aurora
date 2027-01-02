-- The night watch: the database calls Aurora every 5 minutes, so long jobs are looked after while nobody has it open.
-- Run after 018 and only on the live project. Change the address when the site moves. Safe to run again: it makes a new secret each time.
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$
declare t text := encode(extensions.gen_random_bytes(24), 'hex'); old uuid := (select id from vault.secrets where name = 'aurora_watch');
begin
  if old is null then perform vault.create_secret(t, 'aurora_watch', 'Opens /api/tick'); else perform vault.update_secret(old, t); end if;
  insert into public.app_settings (name, value, updated_by) values ('watch', jsonb_build_object('hash', encode(extensions.digest(t, 'sha256'), 'hex')), 'Aurora')
    on conflict (name) do update set value = excluded.value, updated_at = now();
end $$;
select cron.schedule('aurora-watch', '*/5 * * * *', $c$
  select net.http_post(url := 'https://web-ivory-eta-90.vercel.app/api/tick', body := '{}'::jsonb, timeout_milliseconds := 30000,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'aurora_watch')))
$c$);
-- The log of the clock is kept for 7 days.
select cron.schedule('aurora-watch-tidy', '17 3 * * *', $c$ delete from cron.job_run_details where end_time < now() - interval '7 days' $c$);
