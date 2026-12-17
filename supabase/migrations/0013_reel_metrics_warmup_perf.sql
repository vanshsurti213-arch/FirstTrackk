-- reel_metrics: compute the warm-up flag per reel with an index-friendly lookup instead of joining the whole
-- warmup_status window view for every row (that was quadratic). Same definition: a creator's first 2 assigned
-- posts in a campaign, by posted_at (nulls last) then id.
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
  coalesce(wu.warmup, false) as warmup,
  wu.threshold as warmup_threshold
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
) d7 on true
left join lateral (
  select true as warmup, max(coalesce(pr.trial_threshold_views, 1000))::bigint as threshold
  from public.campaign_reels cr
  left join public.payout_rules pr on pr.campaign_id = cr.campaign_id
  where cr.reel_id = r.id and cr.state = 'assigned'
    and (select count(*) from public.campaign_reels cr3 join public.reels r3 on r3.id = cr3.reel_id
         where cr3.campaign_id = cr.campaign_id and cr3.state = 'assigned' and r3.creator_id = r.creator_id
           and (coalesce(r3.posted_at, 'infinity'::timestamptz), r3.id) < (coalesce(r.posted_at, 'infinity'::timestamptz), r.id)) < 2
  having count(*) > 0
) wu on true;
