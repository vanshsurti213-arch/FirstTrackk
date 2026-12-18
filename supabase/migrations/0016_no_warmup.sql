-- Warm-up posts are no longer tracked: a creator's first posts are treated like any other post.
-- warmup_status keeps its columns (reel_metrics, creator_stats, alerts and the payout trigger all read it) but has no rows,
-- so nothing is flagged, no alert is raised and approval is never blocked by a view threshold.
create or replace view public.warmup_status with (security_invoker = true) as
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
where false;
