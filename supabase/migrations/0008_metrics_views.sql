-- Phase 6: metric views and functions. All are security invoker, so RLS of the underlying tables applies
-- (staff roles only; brand_viewer gets rows in phase 9).
-- Definitions (spec):
--   views_per_hour = (views in last snapshot - views in the one before) / hours between them
--   delta_24h      = latest views - the snapshot nearest to 24h before the latest snapshot; null if none within +/- 12h
--   delta_7d       = same idea for 7 days, tolerance +/- 24h

create view public.reel_metrics with (security_invoker = true) as
select
  r.id, r.workspace_id, r.creator_id, c.ig_handle, r.ig_media_id, r.caption, r.media_type, r.product_type, r.permalink,
  r.posted_at, r.format, r.is_trial, r.status, r.latest_views, r.latest_likes, r.latest_comments, r.last_seen_at,
  ls.fetched_at as last_snapshot_at,
  case when ls.view_count is not null and prev.view_count is not null and ls.fetched_at > prev.fetched_at
       then (ls.view_count - prev.view_count)::numeric / (extract(epoch from (ls.fetched_at - prev.fetched_at)) / 3600.0)
  end as views_per_hour,
  case when ls.view_count is not null and d24.view_count is not null then ls.view_count - d24.view_count end as delta_24h,
  case when ls.view_count is not null and d7.view_count is not null then ls.view_count - d7.view_count end as delta_7d,
  array(select cr.campaign_id from public.campaign_reels cr where cr.reel_id = r.id and cr.state = 'assigned') as campaign_ids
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

create view public.creator_stats with (security_invoker = true) as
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
  coalesce(bool_or(m.is_trial is true and coalesce(m.latest_views, 0) < 1000 and m.posted_at > now() - interval '7 days'), false) as trial_pending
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
    'trial_pending', (select count(*) from public.reels where workspace_id = p_ws and is_trial is true
       and coalesce(latest_views, 0) < 1000 and posted_at > now() - interval '7 days'),
    'needs_review', (select count(*) from public.reels where workspace_id = p_ws and status = 'active' and (format is null or is_trial is null))
  );
$$;

-- Total tracked views at the end of each IST day (last snapshot of each reel up to that moment).
-- Null where no snapshot existed yet: tracking only starts when a creator is first fetched.
create or replace function public.views_over_time(p_ws uuid, p_from date, p_to date)
returns table(day date, views bigint, reels_counted bigint) language sql stable security invoker set search_path = '' as $$
  select d::date, sum(s.view_count)::bigint, count(s.view_count)::bigint
  from generate_series(p_from, least(p_to, p_from + 365), interval '1 day') d
  cross join public.reels r
  left join lateral (
    select x.view_count from public.reel_snapshots x
    where x.reel_id = r.id and x.fetched_at < (((d::date + 1)::timestamp) at time zone 'Asia/Kolkata')
    order by x.fetched_at desc limit 1
  ) s on true
  where r.workspace_id = p_ws
  group by d order by d;
$$;

create or replace function public.posts_per_day(p_ws uuid, p_from date, p_to date)
returns table(day date, posts bigint) language sql stable security invoker set search_path = '' as $$
  select d::date, count(r.id)::bigint
  from generate_series(p_from, least(p_to, p_from + 365), interval '1 day') d
  left join public.reels r on r.workspace_id = p_ws and (r.posted_at at time zone 'Asia/Kolkata')::date = d::date
  group by d order by d;
$$;

revoke all on public.reel_metrics, public.creator_stats from anon, authenticated;
grant select on public.reel_metrics, public.creator_stats to authenticated;
revoke execute on function public.workspace_overview(uuid), public.views_over_time(uuid, date, date), public.posts_per_day(uuid, date, date) from public, anon;
grant execute on function public.workspace_overview(uuid), public.views_over_time(uuid, date, date), public.posts_per_day(uuid, date, date) to authenticated;

-- Caption rules that SUGGEST a format. The user confirms; nothing is inferred from the Instagram API.
alter table public.workspace_settings
  add column reaction_keywords text[] not null default '{}',
  add column talking_head_keywords text[] not null default '{}';
