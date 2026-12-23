-- The dashboard chart starts on the first day we hold a snapshot for the filtered posts (no fixed window),
-- and "gained" counts only posts that already had a snapshot the day before, so newly tracked posts do not look like growth.
drop function if exists public.views_over_time_filtered(uuid, date, date, uuid, uuid, text, text);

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
  ), first_day as (
    select (min(s.fetched_at) at time zone 'Asia/Kolkata')::date as fday from public.reel_snapshots s join f on f.id = s.reel_id
  )
  select gs::date, sum(s.view_count)::bigint, sum(s.like_count)::bigint, sum(s.comments_count)::bigint,
         sum(s.view_count - p.view_count) filter (where s.view_count is not null and p.view_count is not null)::bigint
  from first_day fd,
       generate_series(greatest(p_from, fd.fday), least(p_to, greatest(p_from, fd.fday) + 730), interval '1 day') gs
  cross join f
  left join lateral (
    select x.view_count, x.like_count, x.comments_count from public.reel_snapshots x
    where x.reel_id = f.id and x.fetched_at < (((gs::date + 1)::timestamp) at time zone 'Asia/Kolkata')
    order by x.fetched_at desc limit 1
  ) s on true
  left join lateral (
    select x.view_count from public.reel_snapshots x
    where x.reel_id = f.id and x.fetched_at < ((gs::date::timestamp) at time zone 'Asia/Kolkata')
    order by x.fetched_at desc limit 1
  ) p on true
  group by gs order by gs;
$$;

revoke execute on function public.views_over_time_filtered(uuid, date, date, uuid, uuid, text, text) from public, anon;
grant execute on function public.views_over_time_filtered(uuid, date, date, uuid, uuid, text, text) to authenticated;
