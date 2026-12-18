-- Re-check unreadable accounts on demand (they are otherwise retried once a day). A successful fetch marks them readable again.
alter table public.workspace_settings add column if not exists retry_unreadable_at timestamptz;
create or replace function public.retry_unreadable(p_ws uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare last_req timestamptz; n integer;
begin
  if not public.has_role(p_ws, array['admin','manager']::public.member_role[]) then raise exception 'not allowed'; end if;
  select retry_unreadable_at into last_req from public.workspace_settings where workspace_id = p_ws;
  if last_req is not null and last_req > now() - interval '10 minutes' then
    raise exception 'cooldown: try again in % minutes', ceil(extract(epoch from (last_req + interval '10 minutes' - now())) / 60)::int;
  end if;
  update public.workspace_settings set retry_unreadable_at = now() where workspace_id = p_ws;
  update public.creators set manual_requested_at = now(), next_fetch_at = now()
    where workspace_id = p_ws and account_status = 'unreadable';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.retry_unreadable(uuid) from public, anon;
grant execute on function public.retry_unreadable(uuid) to authenticated;
