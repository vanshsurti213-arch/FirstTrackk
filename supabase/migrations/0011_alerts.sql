-- Phase 8: alerts and token monitoring.
-- Alerts are created by generate_alerts() (pg_cron every 5 minutes). dedupe_key + a unique index means the same alert is never repeated.

alter table public.meta_rate_state
  add column token_valid boolean,
  add column token_expires_at timestamptz,          -- null with token_checked_at set = does not expire
  add column data_access_expires_at timestamptz,
  add column token_checked_at timestamptz,
  add column token_scopes text[];

alter table public.workspace_settings
  add column no_post_days integer not null default 3 check (no_post_days between 1 and 60);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  type text not null check (type in ('new_post', 'viral_spike', 'warmup_crossed', 'warmup_low', 'no_post', 'unreadable', 'token_expiring', 'token_error')),
  severity text not null default 'info' check (severity in ('info', 'warning', 'critical')),
  creator_id uuid references public.creators (id) on delete cascade,
  reel_id uuid references public.reels (id) on delete cascade,
  title text not null,
  body text,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (workspace_id, dedupe_key)
);
create index alerts_ws_idx on public.alerts (workspace_id, created_at desc);
create index alerts_unread_idx on public.alerts (workspace_id) where read_at is null;

alter table public.alerts enable row level security;
create policy alerts_select on public.alerts for select to authenticated
  using (public.has_role(workspace_id, array['admin','manager','viewer']::public.member_role[]));
create policy alerts_update on public.alerts for update to authenticated
  using (public.has_role(workspace_id, array['admin','manager']::public.member_role[]))
  with check (public.has_role(workspace_id, array['admin','manager']::public.member_role[]));
revoke all on public.alerts from anon, authenticated;
grant select on public.alerts to authenticated;
grant update (read_at) on public.alerts to authenticated;

create or replace function public.generate_alerts(p_ws uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer := 0; k integer; st public.meta_rate_state; days numeric; stage text; eff timestamptz; what text;
begin
  -- 1. New post: a reel first stored after the creator's first successful fetch (so the first import does not flood).
  insert into public.alerts (workspace_id, type, creator_id, reel_id, title, body, dedupe_key)
  select r.workspace_id, 'new_post', r.creator_id, r.id, '@' || c.ig_handle || ' posted a new reel', left(coalesce(r.caption, ''), 120), 'new_post:' || r.id
  from public.reels r join public.creators c on c.id = r.creator_id
  where (p_ws is null or r.workspace_id = p_ws) and r.status = 'active' and r.posted_at > now() - interval '48 hours'
    and exists (select 1 from public.fetch_logs f where f.creator_id = r.creator_id and f.ok and f.started_at < r.created_at - interval '1 minute')
  on conflict (workspace_id, dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- 2. Viral spike: views per hour at or above the workspace threshold. Once per post.
  insert into public.alerts (workspace_id, type, severity, creator_id, reel_id, title, body, dedupe_key)
  select m.workspace_id, 'viral_spike', 'warning', m.creator_id, m.id, '@' || m.ig_handle || ' is spiking',
         round(m.views_per_hour)::text || ' views per hour (threshold ' || s.viral_spike_views_per_hour || '). ' || left(coalesce(m.caption, ''), 80), 'viral:' || m.id
  from public.reel_metrics m join public.workspace_settings s on s.workspace_id = m.workspace_id
  where (p_ws is null or m.workspace_id = p_ws) and m.status = 'active' and m.posted_at > now() - interval '14 days'
    and m.views_per_hour >= s.viral_spike_views_per_hour
  on conflict (workspace_id, dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- 3. Warm-up post reached its view threshold.
  insert into public.alerts (workspace_id, type, creator_id, reel_id, title, body, dedupe_key)
  select w.workspace_id, 'warmup_crossed', w.creator_id, r.id, '@' || c.ig_handle || ' warm-up post passed ' || w.threshold || ' views',
         'Warm-up post ' || w.post_no || ' of 2 is now at ' || r.latest_views || ' views.', 'warmup_ok:' || w.campaign_id || ':' || r.id
  from public.warmup_status w join public.reels r on r.id = w.reel_id join public.creators c on c.id = w.creator_id
  where (p_ws is null or w.workspace_id = p_ws) and r.status = 'active' and r.posted_at > now() - interval '14 days' and r.latest_views >= w.threshold
  on conflict (workspace_id, dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- 4. Warm-up post still under its threshold 48 hours after posting.
  insert into public.alerts (workspace_id, type, severity, creator_id, reel_id, title, body, dedupe_key)
  select w.workspace_id, 'warmup_low', 'warning', w.creator_id, r.id, '@' || c.ig_handle || ' warm-up post is under ' || w.threshold || ' views after 48 hours',
         'Warm-up post ' || w.post_no || ' of 2 has ' || coalesce(r.latest_views::text, 'no') || ' views.', 'warmup_low:' || w.campaign_id || ':' || r.id
  from public.warmup_status w join public.reels r on r.id = w.reel_id join public.creators c on c.id = w.creator_id
  where (p_ws is null or w.workspace_id = p_ws) and r.status = 'active' and r.posted_at < now() - interval '48 hours' and r.posted_at > now() - interval '7 days'
    and coalesce(r.latest_views, 0) < w.threshold
  on conflict (workspace_id, dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- 5. Creator in an active campaign has not posted for N days (N is a workspace setting). A new alert only after they post and stop again.
  insert into public.alerts (workspace_id, type, creator_id, title, body, dedupe_key)
  select c.workspace_id, 'no_post', c.id, '@' || c.ig_handle || ' has not posted in ' || s.no_post_days || ' days',
         case when lp.last_post is null then 'No posts found yet.' else 'Last post: ' || to_char(lp.last_post at time zone 'Asia/Kolkata', 'DD Mon YYYY') || ' (IST).' end,
         'no_post:' || c.id || ':' || coalesce(to_char(lp.last_post at time zone 'Asia/Kolkata', 'YYYY-MM-DD'), 'never')
  from public.creators c
  join public.workspace_settings s on s.workspace_id = c.workspace_id
  left join lateral (select max(r.posted_at) as last_post from public.reels r where r.creator_id = c.id) lp on true
  where (p_ws is null or c.workspace_id = p_ws) and c.account_status = 'readable' and c.last_fetched_at is not null
    and coalesce(lp.last_post, c.created_at) < now() - make_interval(days => s.no_post_days)
    and exists (select 1 from public.campaign_creators cc join public.campaigns ca on ca.id = cc.campaign_id where cc.creator_id = c.id and ca.status = 'active')
  on conflict (workspace_id, dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- 6. Account unreadable (only set by account-level errors, never by rate limits or token errors).
  insert into public.alerts (workspace_id, type, severity, creator_id, title, body, dedupe_key)
  select c.workspace_id, 'unreadable', 'warning', c.id, '@' || c.ig_handle || ' cannot be read',
         coalesce(c.unreadable_reason, 'Instagram did not return this account.') || ' It must be a public Business or Creator account.', 'unreadable:' || c.id
  from public.creators c
  where (p_ws is null or c.workspace_id = p_ws) and c.account_status = 'unreadable'
  on conflict (workspace_id, dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- 7. Token: expiry stages (14, 7, 3, 1 days, expired) for whichever of token expiry or data access expiry is sooner; and token errors.
  select * into st from public.meta_rate_state where id = 1;
  if st.token_checked_at is not null and (st.token_expires_at is not null or st.data_access_expires_at is not null) then
    eff := least(coalesce(st.token_expires_at, 'infinity'::timestamptz), coalesce(st.data_access_expires_at, 'infinity'::timestamptz));
    what := case when st.token_expires_at is not null and st.token_expires_at <= coalesce(st.data_access_expires_at, 'infinity'::timestamptz) then 'The Meta access token' else 'Meta data access' end;
    days := extract(epoch from (eff - now())) / 86400;
    stage := case when days <= 0 then 'expired' when days <= 1 then '1' when days <= 3 then '3' when days <= 7 then '7' when days <= 14 then '14' end;
    if stage is not null then
      insert into public.alerts (workspace_id, type, severity, title, body, dedupe_key)
      select w.id, 'token_expiring', case when stage in ('expired', '1', '3') then 'critical' else 'warning' end,
             case when stage = 'expired' then what || ' has expired' else what || ' expires in ' || greatest(ceil(days), 1)::int || ' day' || case when ceil(days) > 1 then 's' else '' end end,
             'Expiry: ' || to_char(eff at time zone 'Asia/Kolkata', 'DD Mon YYYY') || ' (IST). Make a new long-lived token and update the META_ACCESS_TOKEN secret, or switch to a System User token.',
             'token:' || stage || ':' || extract(epoch from eff)::bigint
      from public.workspaces w where (p_ws is null or w.id = p_ws)
      on conflict (workspace_id, dedupe_key) do nothing;
      get diagnostics k = row_count; n := n + k;
    end if;
  end if;
  if st.token_status = 'error' and st.token_error_at is not null then
    insert into public.alerts (workspace_id, type, severity, title, body, dedupe_key)
    select w.id, 'token_error', 'critical', 'Meta rejected the access token',
           'Refreshes are paused until the token is replaced. Update the META_ACCESS_TOKEN secret.', 'token_error:' || to_char(st.token_error_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD')
    from public.workspaces w where (p_ws is null or w.id = p_ws)
    on conflict (workspace_id, dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end if;
  return n;
end $$;
revoke execute on function public.generate_alerts(uuid) from public, anon, authenticated;
grant execute on function public.generate_alerts(uuid) to service_role;

-- Settings screen: token health next to queue health.
create or replace function public.queue_status(p_ws uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare st public.meta_rate_state; waiting integer;
begin
  if not public.has_role(p_ws, array['admin','manager','viewer']::public.member_role[]) then raise exception 'not allowed'; end if;
  select * into st from public.meta_rate_state where id = 1;
  select count(*) into waiting from public.creators
    where workspace_id = p_ws and account_status <> 'unreadable' and (next_fetch_at is null or next_fetch_at <= now());
  return jsonb_build_object(
    'waiting', waiting,
    'paused_until', case when st.paused_until > now() then st.paused_until else null end,
    'usage_percent', st.usage_percent,
    'calls_last_hour', public.meta_calls_last_hour(),
    'budget_per_hour', st.budget_per_hour,
    'token_status', st.token_status,
    'last_tick_at', st.last_tick_at,
    'token_checked_at', st.token_checked_at,
    'token_valid', st.token_valid,
    'token_expires_at', st.token_expires_at,
    'data_access_expires_at', st.data_access_expires_at);
end $$;
revoke execute on function public.queue_status(uuid) from public, anon;
grant execute on function public.queue_status(uuid) to authenticated;

select cron.schedule('generate-alerts', '*/5 * * * *', $$select public.generate_alerts()$$);
