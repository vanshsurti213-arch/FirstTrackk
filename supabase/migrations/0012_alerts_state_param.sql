-- generate_alerts gets an optional meta_rate_state row id so tests never touch the live token row.
do $$
declare d text;
begin
  select pg_get_functiondef('public.generate_alerts(uuid)'::regprocedure) into d;
  d := replace(d, 'p_ws uuid DEFAULT NULL::uuid', 'p_ws uuid DEFAULT NULL::uuid, p_state integer DEFAULT 1');
  d := replace(d, 'meta_rate_state where id = 1;', 'meta_rate_state where id = p_state;');
  if d not like '%p_state integer%' or d not like '%where id = p_state;%' then raise exception 'replace failed'; end if;
  drop function public.generate_alerts(uuid);
  execute d;
  revoke execute on function public.generate_alerts(uuid, integer) from public, anon, authenticated;
  grant execute on function public.generate_alerts(uuid, integer) to service_role;
end $$;
