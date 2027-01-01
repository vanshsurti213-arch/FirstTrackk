-- Every readable creator is refreshed at least once a day, whatever their manual status (Active, Paused or Dropped)
-- and even when Meta's quota is tight: a creator not fetched for 20 hours is promoted to tier 1.
create or replace view public.creator_queue with (security_invoker = true) as
select
  c.id, c.workspace_id, c.ig_handle, c.account_status, c.next_fetch_at, c.last_attempt_at, c.last_fetched_at,
  coalesce(s.refresh_frequency_minutes, 60) as refresh_minutes,
  case
    when c.manual_requested_at is not null and (c.last_attempt_at is null or c.manual_requested_at > c.last_attempt_at) then 0
    when c.last_fetched_at is null and c.account_status = 'pending' then 1
    when c.account_status = 'readable' and c.last_fetched_at < now() - interval '20 hours' then 1
    when exists (select 1 from public.reels r where r.creator_id = c.id and r.status = 'active' and r.posted_at > now() - interval '48 hours') then 1
    when exists (select 1 from public.campaign_creators cc join public.campaigns ca on ca.id = cc.campaign_id where cc.creator_id = c.id and ca.status = 'active') then 2
    else 3
  end::smallint as tier
from public.creators c
left join public.workspace_settings s on s.workspace_id = c.workspace_id;
