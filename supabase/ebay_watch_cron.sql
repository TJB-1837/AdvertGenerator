-- eBay Watch scheduler: Supabase calls the Vercel job every minute.
-- Run after supabase/ebay_watch.sql. Safe to re-run.
--
-- BEFORE running this file, store the two values once in Supabase Vault
-- (SQL Editor, replace the placeholders; never commit the real secret):
--
--   select vault.create_secret('https://adrafteo.com/api/watch-run', 'watch_run_url');
--   select vault.create_secret('<same value as WATCH_CRON_SECRET on Vercel>', 'watch_cron_secret');
--
-- To change a value later: select vault.update_secret(
--   (select id from vault.secrets where name = 'watch_cron_secret'), '<new value>');
--
-- The job only checks searches whose next_check_at has passed, so running it every
-- minute does not call eBay every minute.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'adrafteo-watch-run') then
    perform cron.unschedule('adrafteo-watch-run');
  end if;
  if exists (select 1 from cron.job where jobname = 'adrafteo-watch-purge') then
    perform cron.unschedule('adrafteo-watch-purge');
  end if;
end;
$$;

select cron.schedule(
  'adrafteo-watch-run',
  '* * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'watch_run_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'watch_cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  $job$
);

-- Every night at 03:17 UTC: forget old hidden listings and old usage counters.
select cron.schedule('adrafteo-watch-purge', '17 3 * * *', $job$ select public.purge_watch_items(60); $job$);

-- Checks:
--   select jobname, schedule, active from cron.job where jobname like 'adrafteo-watch%';
--   select status_code, content, created from net._http_response order by created desc limit 10;
--   select * from cron.job_run_details order by start_time desc limit 10;
