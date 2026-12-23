-- Dashboard filters: the same filter set drives the KPI card and the views chart.
-- p_format: reaction | talking_head | untagged.  p_kind: trial | grid | untagged.  null = no filter.
-- security invoker, so RLS still decides which rows a caller can see.

create or replace function public.dashboard_summary(
  p_ws uuid, p_campaign uuid default null, p_creator uuid default null, p_format text default null, p_kind text default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'videos', count(*),
    'views', sum(m.latest_views),
    'likes', sum(m.latest_likes),
    'comments', sum(m.latest_comments),
    'avg_views', round(avg(m.latest_views)),
    'views_24h', sum(m.delta_24h),
    'engagement', case when coalesce(sum(m.latest_views), 0) > 0
      then round(((coalesce(sum(m.latest_likes), 0) + coalesce(sum(m.latest_comments), 0))::numeric / sum(m.latest_views)) * 100, 2) end,
    'comment_rate', case when coalesce(sum(m.latest_views), 0) > 0
      then round((coalesce(sum(m.latest_comments), 0)::numeric / sum(m.latest_views)) * 100, 2) end
  )
  from public.reel_metrics m
  where m.workspace_id = p_ws
    and (p_campaign is null or p_campaign = any (m.campaign_ids))
    and (p_creator is null or m.creator_id = p_creator)
    and (p_format is null or (p_format = 'untagged' and m.format is null) or m.format::text = p_format)
    and (p_kind is null or (p_kind = 'untagged' and m.is_trial is null) or (p_kind = 'trial' and m.is_trial is true) or (p_kind = 'grid' and m.is_trial is false));
$$;

create or replace function public.views_over_time_filtered(
  p_ws uuid, p_from date, p_to date, p_campaign uuid default null, p_creator uuid default null, p_format text default null, p_kind text default null)
returns table(day date, views bigint, likes bigint, comments bigint) language sql stable security invoker set search_path = '' as $$
  select d::date, sum(s.view_count)::bigint, sum(s.like_count)::bigint, sum(s.comments_count)::bigint
  from generate_series(p_from, least(p_to, p_from + 365), interval '1 day') d
  cross join (
    select r.id from public.reels r
    where r.workspace_id = p_ws
      and (p_creator is null or r.creator_id = p_creator)
      and (p_campaign is null or exists (select 1 from public.campaign_reels cr where cr.reel_id = r.id and cr.campaign_id = p_campaign and cr.state = 'assigned'))
      and (p_format is null or (p_format = 'untagged' and r.format is null) or r.format::text = p_format)
      and (p_kind is null or (p_kind = 'untagged' and r.is_trial is null) or (p_kind = 'trial' and r.is_trial is true) or (p_kind = 'grid' and r.is_trial is false))
  ) r
  left join lateral (
    select x.view_count, x.like_count, x.comments_count from public.reel_snapshots x
    where x.reel_id = r.id and x.fetched_at < (((d::date + 1)::timestamp) at time zone 'Asia/Kolkata')
    order by x.fetched_at desc limit 1
  ) s on true
  group by d order by d;
$$;

revoke execute on function public.dashboard_summary(uuid, uuid, uuid, text, text), public.views_over_time_filtered(uuid, date, date, uuid, uuid, text, text) from public, anon;
grant execute on function public.dashboard_summary(uuid, uuid, uuid, text, text), public.views_over_time_filtered(uuid, date, date, uuid, uuid, text, text) to authenticated;
