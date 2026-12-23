-- Same result as 0021, much cheaper: one pass over the snapshots instead of two lookups per post per day.
create or replace function public.views_over_time_filtered(
  p_ws uuid, p_from date, p_to date, p_campaign uuid default null, p_creator uuid default null, p_format text default null, p_kind text default null)
returns table(day date, views bigint, likes bigint, comments bigint, gained bigint) language sql stable security invoker set search_path = '' as $$
  with f as (
    select r.id from public.reels r
    where r.workspace_id = p_ws
      and (p_creator is null or r.creator_id = p_creator)
      and (p_campaign is null or exists (select 1 from public.campaign_reels cr where cr.reel_id = r.id and cr.campaign_id = p_campaign and cr.state = 'assigned'))
      and (p_format is null or (p_format = 'untagged' and r.format is null) or r.format::text = p_format)
      and (p_kind is null or (p_kind = 'untagged' and r.is_trial is null) or (p_kind = 'trial' and r.is_trial is true) or (p_kind = 'grid' and r.is_trial is false))
  ), snaps as (
    select s.reel_id, (s.fetched_at at time zone 'Asia/Kolkata')::date as d, s.view_count, s.like_count, s.comments_count,
           row_number() over (partition by s.reel_id, (s.fetched_at at time zone 'Asia/Kolkata')::date order by s.fetched_at desc) as rn
    from public.reel_snapshots s join f on f.id = s.reel_id
    where s.fetched_at < (((p_to + 1)::timestamp) at time zone 'Asia/Kolkata')
  ), last_day as (select * from snaps where rn = 1),
  bounds as (select greatest(p_from, min(d)) as d0 from last_day),
  days as (select gs::date as d from bounds, generate_series(bounds.d0, least(p_to, bounds.d0 + 730), interval '1 day') gs where bounds.d0 is not null),
  grid as (
    select f.id as reel_id, days.d, l.view_count, l.like_count, l.comments_count,
           count(l.view_count) over (partition by f.id order by days.d) as grp
    from f cross join days
    left join last_day l on l.reel_id = f.id and l.d = days.d
  ), filled as (
    select reel_id, d,
           first_value(view_count) over (partition by reel_id, grp order by d) as v,
           first_value(like_count) over (partition by reel_id, grp order by d) as l,
           first_value(comments_count) over (partition by reel_id, grp order by d) as c
    from grid
  ), stepped as (
    select d, v, l, c, lag(v) over (partition by reel_id order by d) as pv from filled
  )
  select d, sum(v)::bigint, sum(l)::bigint, sum(c)::bigint,
         sum(v - pv) filter (where v is not null and pv is not null)::bigint
  from stepped group by d order by d;
$$;
