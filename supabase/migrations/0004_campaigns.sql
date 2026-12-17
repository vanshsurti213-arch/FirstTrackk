-- Phase 4: campaigns, payout rules (1:1), campaign creators, reel assignment, totals view.
-- Money is integer paise. brand_viewer is excluded from every policy here until phase 9.

create type public.campaign_status as enum ('draft', 'active', 'paused', 'ended');
create type public.payout_model as enum ('per_format', 'fixed', 'cpm');

-- Composite keys so link tables cannot point across workspaces.
alter table public.creators add constraint creators_id_ws_key unique (id, workspace_id);
alter table public.reels add constraint reels_id_ws_key unique (id, workspace_id);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  brand_name text,
  brand_instagram text check (brand_instagram is null or brand_instagram ~ '^[a-z0-9._]{1,30}$'),
  status public.campaign_status not null default 'draft',
  start_date date,
  end_date date,
  target_views bigint check (target_views is null or target_views >= 0),
  target_posts integer check (target_posts is null or target_posts >= 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint campaign_dates_ok check (start_date is null or end_date is null or end_date >= start_date),
  unique (id, workspace_id)
);
create index campaigns_ws_idx on public.campaigns (workspace_id, created_at desc);

-- One row per campaign. Defaults per spec: Reaction 300, Talking Head 500, Trial 300 after 1,000 views.
create table public.payout_rules (
  campaign_id uuid primary key,
  workspace_id uuid not null,
  model public.payout_model not null default 'per_format',
  reaction_rate_paise bigint not null default 30000 check (reaction_rate_paise >= 0),
  talking_head_rate_paise bigint not null default 50000 check (talking_head_rate_paise >= 0),
  trial_rate_paise bigint not null default 30000 check (trial_rate_paise >= 0),
  trial_threshold_views bigint not null default 1000 check (trial_threshold_views >= 0),
  fixed_rate_paise bigint check (fixed_rate_paise is null or fixed_rate_paise >= 0),
  cpm_paise bigint check (cpm_paise is null or cpm_paise >= 0),         -- paise per 1,000 views
  bonus_tiers jsonb not null default '[]'::jsonb check (jsonb_typeof(bonus_tiers) = 'array'), -- [{views, bonus_paise}], highest tier only
  updated_at timestamptz not null default now(),
  foreign key (campaign_id, workspace_id) references public.campaigns (id, workspace_id) on delete cascade
);

create or replace function public.create_default_payout_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.payout_rules (campaign_id, workspace_id) values (new.id, new.workspace_id);
  return new;
end $$;
revoke execute on function public.create_default_payout_rules() from public, anon, authenticated;
create trigger campaigns_default_rules after insert on public.campaigns
  for each row execute function public.create_default_payout_rules();

create table public.campaign_creators (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  campaign_id uuid not null,
  creator_id uuid not null,
  format public.reel_format,       -- each campaign_creator has its own format,
  cohort text,                     -- cohort
  pay_rate_paise bigint check (pay_rate_paise is null or pay_rate_paise >= 0), -- and pay rate (null = use campaign rule)
  created_at timestamptz not null default now(),
  unique (campaign_id, creator_id),
  foreign key (campaign_id, workspace_id) references public.campaigns (id, workspace_id) on delete cascade,
  foreign key (creator_id, workspace_id) references public.creators (id, workspace_id) on delete cascade
);
create index campaign_creators_ws_idx on public.campaign_creators (workspace_id, campaign_id);

-- Assignment of reels to campaigns. 'excluded' remembers a removed suggestion so it is not suggested again.
create table public.campaign_reels (
  workspace_id uuid not null,
  campaign_id uuid not null,
  reel_id uuid not null,
  state text not null default 'assigned' check (state in ('assigned', 'excluded')),
  source text not null default 'manual' check (source in ('auto', 'manual')),
  created_at timestamptz not null default now(),
  primary key (campaign_id, reel_id),
  foreign key (campaign_id, workspace_id) references public.campaigns (id, workspace_id) on delete cascade,
  foreign key (reel_id, workspace_id) references public.reels (id, workspace_id) on delete cascade
);
create index campaign_reels_ws_idx on public.campaign_reels (workspace_id, campaign_id, state);

-- Totals. Campaign views are the sum of last-known views of reels ASSIGNED to the campaign only.
-- Archived reels keep their last views and still count. Null views are skipped; all-null gives null.
create view public.campaign_stats with (security_invoker = true) as
select
  c.id as campaign_id,
  c.workspace_id,
  (select count(*) from public.campaign_creators cc where cc.campaign_id = c.id)::bigint as creators,
  count(r.id)::bigint as posts,
  sum(r.latest_views)::bigint as views
from public.campaigns c
left join public.campaign_reels cr on cr.campaign_id = c.id and cr.state = 'assigned'
left join public.reels r on r.id = cr.reel_id
group by c.id, c.workspace_id;

-- ------------------------------------------------------------------- RLS
alter table public.campaigns enable row level security;
alter table public.payout_rules enable row level security;
alter table public.campaign_creators enable row level security;
alter table public.campaign_reels enable row level security;

do $$
declare t text;
begin
  foreach t in array array['campaigns', 'payout_rules', 'campaign_creators', 'campaign_reels'] loop
    execute format($f$create policy %I on public.%I for select to authenticated
      using (public.has_role(workspace_id, array['admin','manager','viewer']::public.member_role[]))$f$, t || '_select', t);
    execute format($f$create policy %I on public.%I for insert to authenticated
      with check (public.has_role(workspace_id, array['admin','manager']::public.member_role[]))$f$, t || '_insert', t);
    execute format($f$create policy %I on public.%I for update to authenticated
      using (public.has_role(workspace_id, array['admin','manager']::public.member_role[]))
      with check (public.has_role(workspace_id, array['admin','manager']::public.member_role[]))$f$, t || '_update', t);
    execute format($f$create policy %I on public.%I for delete to authenticated
      using (public.has_role(workspace_id, array['admin','manager']::public.member_role[]))$f$, t || '_delete', t);
  end loop;
end $$;

revoke all on public.campaigns, public.payout_rules, public.campaign_creators, public.campaign_reels, public.campaign_stats
  from anon, authenticated;
grant select, insert, update, delete on public.campaigns, public.payout_rules, public.campaign_creators, public.campaign_reels to authenticated;
grant select on public.campaign_stats to authenticated;
