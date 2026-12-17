-- NOT a migration. Run once, after the META_ACCESS_TOKEN Edge Function secret is set and the
-- worker-tick function responds correctly to a manual test. Ticks every 5 minutes.
select cron.schedule(
  'worker-tick',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://hwtcpbpmdtvhakojqmaj.supabase.co/functions/v1/worker-tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'worker_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
-- To stop it:  select cron.unschedule('worker-tick');
