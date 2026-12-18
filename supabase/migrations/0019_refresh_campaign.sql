alter table public.campaigns add column if not exists manual_refresh_at timestamptz;

-- Refresh only the creators in one campaign (10 minute cooldown per campaign). Same queue as every other refresh.
create or replace function public.request_refresh_campaign(p_campaign uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare ws uuid; last_req timestamptz; n integer;
begin
  select workspace_id, manual_refresh_at into ws, last_req from public.campaigns where id = p_campaign;
  if ws is null or not public.has_role(ws, array['admin','manager']::public.member_role[]) then raise exception 'not allowed'; end if;
  if last_req is not null and last_req > now() - interval '10 minutes' then
    raise exception 'cooldown: try again in % minutes', ceil(extract(epoch from (last_req + interval '10 minutes' - now())) / 60)::int;
  end if;
  update public.campaigns set manual_refresh_at = now() where id = p_campaign;
  update public.creators set manual_requested_at = now(), next_fetch_at = now()
    where workspace_id = ws and account_status <> 'unreadable'
      and id in (select creator_id from public.campaign_creators where campaign_id = p_campaign);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.request_refresh_campaign(uuid) from public, anon;
grant execute on function public.request_refresh_campaign(uuid) to authenticated;
