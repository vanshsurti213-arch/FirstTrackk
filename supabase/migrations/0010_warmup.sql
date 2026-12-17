-- Warm-up rule: a creator's FIRST 2 posts in a campaign are the warm-up posts. They must reach the campaign's
-- view threshold (default 1,000) before they can be approved. "Trial" (is_trial) now only means a trial reel that is
-- not on the profile grid; it no longer changes payout rules.

create view public.warmup_status with (security_invoker = true) as
select
  k.campaign_id, k.workspace_id, k.reel_id, k.creator_id, k.post_no,
  coalesce(pr.trial_threshold_views, 1000)::bigint as threshold
from (
  select cr.campaign_id, cr.workspace_id, cr.reel_id, r.creator_id,
         row_number() over (partition by cr.campaign_id, r.creator_id order by r.posted_at asc nulls last, r.id) as post_no
  from public.campaign_reels cr
  join public.reels r on r.id = cr.reel_id
  where cr.state = 'assigned'
) k
left join public.payout_rules pr on pr.campaign_id = k.campaign_id
where k.post_no <= 2;
revoke all on public.warmup_status from anon, authenticated;
grant select on public.warmup_status to authenticated;

-- reel_metrics: append warmup columns (existing columns unchanged).
create or replace view public.reel_metrics with (security_invoker = true) as
select
  r.id, r.workspace_id, r.creator_id, c.ig_handle, r.ig_media_id, r.caption, r.media_type, r.product_type, r.permalink,
  r.posted_at, r.format, r.is_trial, r.status, r.latest_views, r.latest_likes, r.latest_comments, r.last_seen_at,
  ls.fetched_at as last_snapshot_at,
  case when ls.view_count is not null and prev.view_count is not null and ls.fetched_at > prev.fetched_at
       then (ls.view_count - prev.view_count)::numeric / (extract(epoch from (ls.fetched_at - prev.fetched_at)) / 3600.0)
  end as views_per_hour,
  case when ls.view_count is not null and d24.view_count is not null then ls.view_count - d24.view_count end as delta_24h,
  case when ls.view_count is not null and d7.view_count is not null then ls.view_count - d7.view_count end as delta_7d,
  array(select cr.campaign_id from public.campaign_reels cr where cr.reel_id = r.id and cr.state = 'assigned') as campaign_ids,
  exists (select 1 from public.warmup_status w where w.reel_id = r.id) as warmup,
  (select max(w.threshold) from public.warmup_status w where w.reel_id = r.id) as warmup_threshold
from public.reels r
join public.creators c on c.id = r.creator_id
left join lateral (
  select s.fetched_at, s.view_count from public.reel_snapshots s where s.reel_id = r.id order by s.fetched_at desc limit 1
) ls on true
left join lateral (
  select s.fetched_at, s.view_count from public.reel_snapshots s where s.reel_id = r.id and s.fetched_at < ls.fetched_at order by s.fetched_at desc limit 1
) prev on true
left join lateral (
  select s.view_count from public.reel_snapshots s
  where s.reel_id = r.id and s.fetched_at < ls.fetched_at
    and abs(extract(epoch from (s.fetched_at - (ls.fetched_at - interval '24 hours')))) <= 12 * 3600
  order by abs(extract(epoch from (s.fetched_at - (ls.fetched_at - interval '24 hours')))) limit 1
) d24 on true
left join lateral (
  select s.view_count from public.reel_snapshots s
  where s.reel_id = r.id and s.fetched_at < ls.fetched_at
    and abs(extract(epoch from (s.fetched_at - (ls.fetched_at - interval '7 days')))) <= 24 * 3600
  order by abs(extract(epoch from (s.fetched_at - (ls.fetched_at - interval '7 days')))) limit 1
) d7 on true;

-- Creator "Trial Pending": a warm-up post (first 2 in a campaign) is still under its threshold and under 7 days old.
create or replace view public.creator_stats with (security_invoker = true) as
select
  c.id as creator_id, c.workspace_id, c.ig_handle, c.followers_count, c.media_count, c.account_status,
  c.unreadable_reason, c.last_fetched_at, c.last_fetch_status, c.notes,
  count(m.id)::bigint as posts,
  sum(m.latest_views)::bigint as total_views,
  round(avg(m.latest_views))::bigint as avg_views,
  max(m.latest_views)::bigint as best_views,
  max(m.posted_at) as last_post_at,
  sum(m.delta_24h)::bigint as views_24h,
  sum(m.delta_7d)::bigint as views_7d,
  count(distinct (m.posted_at at time zone 'Asia/Kolkata')::date)
    filter (where m.posted_at > now() - interval '30 days')::int as active_days_30,
  coalesce(bool_or(m.warmup and m.status = 'active' and coalesce(m.latest_views, 0) < m.warmup_threshold and m.posted_at > now() - interval '7 days'), false) as trial_pending
from public.creators c
left join public.reel_metrics m on m.creator_id = c.id
group by c.id;

create or replace function public.workspace_overview(p_ws uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'campaigns', (select count(*) from public.campaigns where workspace_id = p_ws),
    'creators', (select count(*) from public.creators where workspace_id = p_ws),
    'posts', (select count(*) from public.reels where workspace_id = p_ws),
    'views', (select sum(latest_views) from public.reels where workspace_id = p_ws),
    'views_24h', (select sum(delta_24h) from public.reel_metrics where workspace_id = p_ws),
    'views_7d', (select sum(delta_7d) from public.reel_metrics where workspace_id = p_ws),
    'active_creators_today', (select count(distinct creator_id) from public.reels
       where workspace_id = p_ws and (posted_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date),
    'trial_pending', (select count(*) from public.reel_metrics where workspace_id = p_ws and warmup and status = 'active'
       and coalesce(latest_views, 0) < warmup_threshold and posted_at > now() - interval '7 days'),
    'needs_review', (select count(*) from public.reels where workspace_id = p_ws and status = 'active' and format is null)
  );
$$;

-- Fetch queue: a creator with a young warm-up post under its threshold is checked more often.
create or replace view public.creator_queue with (security_invoker = true) as
select
  c.id, c.workspace_id, c.ig_handle, c.account_status, c.next_fetch_at, c.last_attempt_at, c.last_fetched_at,
  coalesce(s.refresh_frequency_minutes, 60) as refresh_minutes,
  case
    when c.manual_requested_at is not null and (c.last_attempt_at is null or c.manual_requested_at > c.last_attempt_at) then 0
    when c.last_fetched_at is null and c.account_status = 'pending' then 1
    when exists (select 1 from public.reels r where r.creator_id = c.id and r.status = 'active' and r.posted_at > now() - interval '48 hours') then 1
    when exists (select 1 from public.warmup_status w join public.reels r on r.id = w.reel_id
                 where w.creator_id = c.id and r.status = 'active' and coalesce(r.latest_views, 0) < w.threshold and r.posted_at > now() - interval '7 days') then 1
    when exists (select 1 from public.campaign_creators cc join public.campaigns ca on ca.id = cc.campaign_id where cc.creator_id = c.id and ca.status = 'active') then 2
    else 3
  end::smallint as tier
from public.creators c
left join public.workspace_settings s on s.workspace_id = c.workspace_id;

-- Approval check: no more is_trial rules. Warm-up posts (first 2 per creator per campaign) need the threshold.
create or replace function public.payouts_before_insert() returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.reels; w public.warmup_status;
begin
  select * into r from public.reels where id = new.reel_id and workspace_id = new.workspace_id;
  if r.id is null or r.creator_id <> new.creator_id then raise exception 'post does not belong to this creator'; end if;
  if not exists (select 1 from public.campaign_reels where campaign_id = new.campaign_id and reel_id = new.reel_id and state = 'assigned') then
    raise exception 'post is not assigned to this campaign';
  end if;
  if r.status = 'archived_or_removed' then raise exception 'post is removed'; end if;
  if r.latest_views is null or r.latest_views <> new.views_frozen then raise exception 'views changed since you opened this page, refresh and try again'; end if;
  select * into w from public.warmup_status where campaign_id = new.campaign_id and reel_id = new.reel_id;
  if w.reel_id is not null and new.views_frozen < w.threshold then
    raise exception 'warm-up post is under the view threshold (%)', w.threshold;
  end if;
  new.status := 'approved'; new.approved_at := now(); new.approved_by := auth.uid(); new.paid_at := null; new.paid_by := null;
  return new;
end $$;
