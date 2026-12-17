-- Phase 5: priority queue state, manual refresh with cooldown, global Meta quota state.
-- The queue is the set of creators whose next_fetch_at is due, ordered by (tier, next_fetch_at).
-- Tier 0 manual refresh, 1 posted in last 48h / trial pending / never fetched, 2 active campaign, 3 the rest.

alter table public.creators
  add column next_fetch_at timestamptz,          -- null = due now (never scheduled)
  add column priority_tier smallint,             -- tier used for the last scheduling decision (display only)
  add column manual_requested_at timestamptz;    -- last manual refresh request (also drives the cooldown)

-- One row for the whole app. Meta's quota belongs to the Meta app, not to a tenant, so this is the only
-- table without a workspace_id. It holds no tenant data and is reachable by the service role only.
create table public.meta_rate_state (
  id integer primary key default 1 check (id = 1),
  paused_until timestamptz,
  consecutive_rate_limits integer not null default 0,
  usage_percent numeric,
  usage_at timestamptz,
  budget_per_hour integer not null default 200 check (budget_per_hour > 0),
  token_status text not null default 'unknown' check (token_status in ('unknown', 'ok', 'error')),
  token_error_at timestamptz,
  last_tick_at timestamptz,
  last_tick_summary jsonb
);
insert into public.meta_rate_state (id) values (1);
alter table public.meta_rate_state enable row level security; -- no policies: service role only
revoke all on public.meta_rate_state from anon, authenticated;

create view public.creator_queue with (security_invoker = true) as
select
  c.id, c.workspace_id, c.ig_handle, c.account_status, c.next_fetch_at, c.last_attempt_at, c.last_fetched_at,
  coalesce(s.refresh_frequency_minutes, 60) as refresh_minutes,
  case
    when c.manual_requested_at is not null and (c.last_attempt_at is null or c.manual_requested_at > c.last_attempt_at) then 0
    when c.last_fetched_at is null and c.account_status = 'pending' then 1
    when exists (select 1 from public.reels r where r.creator_id = c.id and r.status = 'active' and r.posted_at > now() - interval '48 hours') then 1
    when exists (select 1 from public.reels r where r.creator_id = c.id and r.is_trial is true and coalesce(r.latest_views, 0) < 1000 and r.posted_at > now() - interval '7 days') then 1
    when exists (select 1 from public.campaign_creators cc join public.campaigns ca on ca.id = cc.campaign_id where cc.creator_id = c.id and ca.status = 'active') then 2
    else 3
  end::smallint as tier
from public.creators c
left join public.workspace_settings s on s.workspace_id = c.workspace_id;
revoke all on public.creator_queue from anon, authenticated;

-- Calls made to Meta in the last hour (a page is a call; a failed attempt counts as one).
create or replace function public.meta_calls_last_hour()
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(greatest(coalesce(pages, 1), 1)), 0)::bigint
  from public.fetch_logs where started_at > now() - interval '1 hour';
$$;
revoke execute on function public.meta_calls_last_hour() from public, anon, authenticated;

-- Manual refresh goes into the same queue, with a 10 minute cooldown per creator.
create or replace function public.request_refresh(p_creator uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare ws uuid; last_req timestamptz;
begin
  select workspace_id, manual_requested_at into ws, last_req from public.creators where id = p_creator;
  if ws is null or not public.has_role(ws, array['admin','manager']::public.member_role[]) then
    raise exception 'not allowed';
  end if;
  if last_req is not null and last_req > now() - interval '10 minutes' then
    raise exception 'cooldown: try again in % minutes', ceil(extract(epoch from (last_req + interval '10 minutes' - now())) / 60)::int;
  end if;
  update public.creators set manual_requested_at = now(), next_fetch_at = now() where id = p_creator;
  return now();
end $$;
revoke execute on function public.request_refresh(uuid) from public, anon;
grant execute on function public.request_refresh(uuid) to authenticated;

-- Refresh everyone in a workspace (top-bar Refresh). Workspace-wide 10 minute cooldown.
alter table public.workspace_settings add column manual_refresh_at timestamptz;
create or replace function public.request_refresh_workspace(p_ws uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare last_req timestamptz; n integer;
begin
  if not public.has_role(p_ws, array['admin','manager']::public.member_role[]) then raise exception 'not allowed'; end if;
  select manual_refresh_at into last_req from public.workspace_settings where workspace_id = p_ws;
  if last_req is not null and last_req > now() - interval '10 minutes' then
    raise exception 'cooldown: try again in % minutes', ceil(extract(epoch from (last_req + interval '10 minutes' - now())) / 60)::int;
  end if;
  update public.workspace_settings set manual_refresh_at = now() where workspace_id = p_ws;
  update public.creators set manual_requested_at = now(), next_fetch_at = now()
    where workspace_id = p_ws and account_status <> 'unreadable';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.request_refresh_workspace(uuid) from public, anon;
grant execute on function public.request_refresh_workspace(uuid) to authenticated;

-- Read-only queue status for the app (no tenant data from other workspaces).
create or replace function public.queue_status(p_ws uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare st public.meta_rate_state; waiting integer;
begin
  if not public.has_role(p_ws, array['admin','manager','viewer']::public.member_role[]) then raise exception 'not allowed'; end if;
  select * into st from public.meta_rate_state where id = 1;
  select count(*) into waiting from public.creators
    where workspace_id = p_ws and account_status <> 'unreadable' and (next_fetch_at is null or next_fetch_at <= now());
  return jsonb_build_object(
    'waiting', waiting,
    'paused_until', case when st.paused_until > now() then st.paused_until else null end,
    'usage_percent', st.usage_percent,
    'calls_last_hour', public.meta_calls_last_hour(),
    'budget_per_hour', st.budget_per_hour,
    'token_status', st.token_status,
    'last_tick_at', st.last_tick_at);
end $$;
revoke execute on function public.queue_status(uuid) from public, anon;
grant execute on function public.queue_status(uuid) to authenticated;
