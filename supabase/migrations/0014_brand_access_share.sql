-- Phase 9: Brand Viewer access to assigned campaigns, and expiring, revocable share links.
-- Brand viewers and share-link visitors never read base tables. They only get the campaign report below,
-- which has no payouts, payment details, notes, formats or other campaigns.

-- ---------------------------------------------------------------- tighten what a brand viewer can see of the workspace
drop policy team_select on public.team_members;
create policy team_select on public.team_members for select to authenticated
  using (public.has_role(workspace_id, array['admin','manager','viewer']::public.member_role[]) or user_id = auth.uid());
drop policy settings_select on public.workspace_settings;
create policy settings_select on public.workspace_settings for select to authenticated
  using (public.has_role(workspace_id, array['admin','manager','viewer']::public.member_role[]));

-- A workspace must always keep one Admin.
create or replace function public.keep_one_admin() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin')
     and exists (select 1 from public.workspaces w where w.id = old.workspace_id)   -- not while the workspace itself is being deleted
     and not exists (select 1 from public.team_members t where t.workspace_id = old.workspace_id and t.role = 'admin' and t.id <> old.id) then
    raise exception 'a workspace needs at least one Admin';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke execute on function public.keep_one_admin() from public, anon, authenticated;
create trigger team_keep_one_admin before update of role or delete on public.team_members
  for each row execute function public.keep_one_admin();

-- ---------------------------------------------------------------- brand viewer to campaign assignment
create table public.campaign_access (
  workspace_id uuid not null,
  campaign_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (campaign_id, user_id),
  foreign key (campaign_id, workspace_id) references public.campaigns (id, workspace_id) on delete cascade
);
create index campaign_access_user_idx on public.campaign_access (user_id);
alter table public.campaign_access enable row level security;
create policy campaign_access_select on public.campaign_access for select to authenticated
  using (public.has_role(workspace_id, array['admin','manager','viewer']::public.member_role[]) or user_id = auth.uid());
create policy campaign_access_insert on public.campaign_access for insert to authenticated
  with check (public.has_role(workspace_id, array['admin','manager']::public.member_role[])
    and exists (select 1 from public.team_members t where t.workspace_id = campaign_access.workspace_id and t.user_id = campaign_access.user_id and t.role = 'brand_viewer'));
create policy campaign_access_delete on public.campaign_access for delete to authenticated
  using (public.has_role(workspace_id, array['admin','manager']::public.member_role[]));
revoke all on public.campaign_access from anon, authenticated;
grant select, insert, delete on public.campaign_access to authenticated;

-- ---------------------------------------------------------------- share links (only a hash of the token is stored)
create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  campaign_id uuid not null,
  token_hash text not null unique,
  label text check (label is null or char_length(label) <= 80),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  last_viewed_at timestamptz,
  view_count integer not null default 0,
  foreign key (campaign_id, workspace_id) references public.campaigns (id, workspace_id) on delete cascade
);
create index share_links_campaign_idx on public.share_links (campaign_id, created_at desc);
alter table public.share_links enable row level security;
create policy share_links_select on public.share_links for select to authenticated
  using (public.has_role(workspace_id, array['admin','manager']::public.member_role[]));
revoke all on public.share_links from anon, authenticated;
grant select (id, workspace_id, campaign_id, label, expires_at, revoked_at, created_by, created_at, last_viewed_at, view_count) on public.share_links to authenticated;

create or replace function public.create_share_link(p_campaign uuid, p_days integer, p_label text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ws uuid; tok text; row public.share_links;
begin
  select workspace_id into ws from public.campaigns where id = p_campaign;
  if ws is null or not public.has_role(ws, array['admin','manager']::public.member_role[]) then raise exception 'not allowed'; end if;
  if p_days is null or p_days < 1 or p_days > 90 then raise exception 'a link can last 1 to 90 days'; end if;
  if (select count(*) from public.share_links where campaign_id = p_campaign and revoked_at is null and expires_at > now()) >= 20 then
    raise exception 'too many active links for this campaign: revoke some first';
  end if;
  tok := translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_');
  insert into public.share_links (workspace_id, campaign_id, token_hash, label, expires_at, created_by)
  values (ws, p_campaign, encode(extensions.digest(tok, 'sha256'), 'hex'), nullif(btrim(p_label), ''), now() + make_interval(days => p_days), auth.uid())
  returning * into row;
  return jsonb_build_object('id', row.id, 'token', tok, 'expires_at', row.expires_at);   -- the only time the token is visible
end $$;
revoke execute on function public.create_share_link(uuid, integer, text) from public, anon;
grant execute on function public.create_share_link(uuid, integer, text) to authenticated;

create or replace function public.revoke_share_link(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare ws uuid;
begin
  select workspace_id into ws from public.share_links where id = p_id;
  if ws is null or not public.has_role(ws, array['admin','manager']::public.member_role[]) then raise exception 'not allowed'; end if;
  update public.share_links set revoked_at = coalesce(revoked_at, now()) where id = p_id;
end $$;
revoke execute on function public.revoke_share_link(uuid) from public, anon;
grant execute on function public.revoke_share_link(uuid) to authenticated;

-- ---------------------------------------------------------------- the report (internal builder, no direct grants)
create or replace function public._campaign_report(p_campaign uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c public.campaigns; res jsonb;
begin
  select * into c from public.campaigns where id = p_campaign;
  if c.id is null then return null; end if;
  select jsonb_build_object(
    'campaign', jsonb_build_object('id', c.id, 'name', c.name, 'brand_name', c.brand_name, 'brand_instagram', c.brand_instagram, 'status', c.status,
      'start_date', c.start_date, 'end_date', c.end_date, 'target_views', c.target_views, 'target_posts', c.target_posts),
    'totals', (select jsonb_build_object('posts', count(r.id), 'views', sum(r.latest_views), 'creators', count(distinct r.creator_id), 'updated_at', max(r.last_seen_at))
               from public.campaign_reels cr join public.reels r on r.id = cr.reel_id where cr.campaign_id = c.id and cr.state = 'assigned'),
    'creators', coalesce((select jsonb_agg(x order by (x ->> 'views')::bigint desc nulls last) from (
        select jsonb_build_object('handle', cu.ig_handle, 'followers', cu.followers_count, 'posts', count(r.id), 'views', sum(r.latest_views)) as x
        from public.campaign_reels cr join public.reels r on r.id = cr.reel_id join public.creators cu on cu.id = r.creator_id
        where cr.campaign_id = c.id and cr.state = 'assigned' group by cu.id) t), '[]'::jsonb),
    'posts', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('handle', cu.ig_handle, 'caption', left(r.caption, 140), 'permalink', r.permalink, 'posted_at', r.posted_at,
                 'views', r.latest_views, 'likes', r.latest_likes, 'comments', r.latest_comments, 'removed', r.status = 'archived_or_removed') as x
        from public.campaign_reels cr join public.reels r on r.id = cr.reel_id join public.creators cu on cu.id = r.creator_id
        where cr.campaign_id = c.id and cr.state = 'assigned' order by r.latest_views desc nulls last, r.posted_at desc limit 300) t), '[]'::jsonb),
    'series', coalesce((select jsonb_agg(jsonb_build_object('day', d::date, 'views', v.views) order by d) from generate_series((now() at time zone 'Asia/Kolkata')::date - 29, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d
        left join lateral (
          select sum(s.view_count)::bigint as views
          from public.campaign_reels cr join public.reels r on r.id = cr.reel_id
          join lateral (select x.view_count from public.reel_snapshots x where x.reel_id = r.id and x.fetched_at < (((d::date + 1)::timestamp) at time zone 'Asia/Kolkata') order by x.fetched_at desc limit 1) s on true
          where cr.campaign_id = c.id and cr.state = 'assigned') v on true), '[]'::jsonb)
  ) into res;
  return res;
end $$;
revoke execute on function public._campaign_report(uuid) from public, anon, authenticated;

create or replace function public.campaign_report(p_campaign uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ws uuid;
begin
  select workspace_id into ws from public.campaigns where id = p_campaign;
  if ws is null then raise exception 'not allowed'; end if;
  if not (public.has_role(ws, array['admin','manager','viewer']::public.member_role[])
    or exists (select 1 from public.campaign_access a join public.team_members t on t.workspace_id = a.workspace_id and t.user_id = a.user_id and t.role = 'brand_viewer'
               where a.campaign_id = p_campaign and a.user_id = auth.uid())) then
    raise exception 'not allowed';
  end if;
  return public._campaign_report(p_campaign);
end $$;
revoke execute on function public.campaign_report(uuid) from public, anon;
grant execute on function public.campaign_report(uuid) to authenticated;

create or replace function public.brand_campaigns() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'brand_name', c.brand_name, 'status', c.status, 'start_date', c.start_date, 'end_date', c.end_date,
      'target_views', c.target_views, 'posts', s.posts, 'views', s.views) order by c.created_at desc), '[]'::jsonb)
  from public.campaign_access a
  join public.team_members t on t.workspace_id = a.workspace_id and t.user_id = a.user_id and t.role = 'brand_viewer'
  join public.campaigns c on c.id = a.campaign_id
  left join public.campaign_stats s on s.campaign_id = c.id
  where a.user_id = auth.uid();
$$;
revoke execute on function public.brand_campaigns() from public, anon;
grant execute on function public.brand_campaigns() to authenticated;

-- Public: anyone holding a live link. The same answer for unknown, revoked and expired tokens.
create or replace function public.shared_campaign_report(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.share_links;
begin
  if p_token is null or char_length(p_token) not between 20 and 100 then return null; end if;
  select * into l from public.share_links
    where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and revoked_at is null and expires_at > now();
  if l.id is null then return null; end if;
  update public.share_links set last_viewed_at = now(), view_count = view_count + 1 where id = l.id;
  return public._campaign_report(l.campaign_id) || jsonb_build_object('link_expires_at', l.expires_at);
end $$;
revoke execute on function public.shared_campaign_report(text) from public;
grant execute on function public.shared_campaign_report(text) to anon, authenticated;

-- Used by the invite Edge Function (service role only).
create or replace function public.user_id_by_email(p_email text) returns uuid language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(p_email) limit 1;
$$;
revoke execute on function public.user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.user_id_by_email(text) to service_role;
