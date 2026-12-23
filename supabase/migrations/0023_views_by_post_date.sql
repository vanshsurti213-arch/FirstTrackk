-- Views grouped by the day each post was published (IST). Uses each post's latest known views, so it is exact for any post age.
create or replace function public.views_by_post_date(
  p_ws uuid, p_campaign uuid default null, p_creator uuid default null, p_format text default null, p_kind text default null)
returns table(day date, posts bigint, views bigint, likes bigint, comments bigint) language sql stable security invoker set search_path = '' as $$
  select (r.posted_at at time zone 'Asia/Kolkata')::date, count(*)::bigint, sum(r.latest_views)::bigint, sum(r.latest_likes)::bigint, sum(r.latest_comments)::bigint
  from public.reels r
  where r.workspace_id = p_ws and r.posted_at is not null
    and (p_creator is null or r.creator_id = p_creator)
    and (p_campaign is null or exists (select 1 from public.campaign_reels cr where cr.reel_id = r.id and cr.campaign_id = p_campaign and cr.state = 'assigned'))
    and (p_format is null or (p_format = 'untagged' and r.format is null) or r.format::text = p_format)
    and (p_kind is null or (p_kind = 'untagged' and r.is_trial is null) or (p_kind = 'trial' and r.is_trial is true) or (p_kind = 'grid' and r.is_trial is false))
  group by 1 order by 1;
$$;
revoke execute on function public.views_by_post_date(uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.views_by_post_date(uuid, uuid, uuid, text, text) to authenticated;
