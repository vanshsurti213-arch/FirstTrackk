create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Shared secret between pg_cron and the worker-tick Edge Function. It is generated inside the database,
-- stored in Vault, and never leaves it except as an HTTP header from the cron job to the function.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'worker_cron_secret', 'Auth for the worker-tick Edge Function')
where not exists (select 1 from vault.secrets where name = 'worker_cron_secret');

create or replace function public.check_cron_secret(s text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'worker_cron_secret' and decrypted_secret = s and s <> '');
$$;
revoke all on function public.check_cron_secret(text) from public, anon, authenticated;
grant execute on function public.check_cron_secret(text) to service_role;
