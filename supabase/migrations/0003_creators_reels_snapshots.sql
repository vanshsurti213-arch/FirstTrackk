-- Phase 3: creators, reels, append-only snapshots, fetch logs.
-- Writes to reels metrics, snapshots and logs happen server-side with the service role (ingest).
-- Browsers (authenticated role) get narrow column grants only.
-- brand_viewer is deliberately excluded from every policy here: phase 9 grants it
-- access to assigned campaigns only.

create type public.reel_format as enum ('reaction', 'talking_head');
create type public.reel_status as enum ('active', 'archived_or_removed');

create table public.creators (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  ig_handle text not null check (ig_handle ~ '^[a-z0-9._]{1,30}$'),
  followers_count bigint,
  media_count bigint,
  account_status text not null default 'pending' check (account_status in ('pending', 'readable', 'unreadable')),
  unreadable_reason text,
  last_fetched_at timestamptz,   -- last successful fetch
  last_attempt_at timestamptz,   -- last attempt of any kind
  last_fetch_status text,        -- ok | rate_limited | token_error | transient | unknown | unreadable
  notes text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, ig_handle)
);
create index creators_ws_idx on public.creators (workspace_id);

create table public.reels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  creator_id uuid not null references public.creators (id) on delete cascade,
  ig_media_id text not null,
  caption text,
  media_type text,
  product_type text,
  permalink text,
  posted_at timestamptz,
  format public.reel_format,        -- tagged by the user; null = untagged
  is_trial boolean,                 -- tagged by the user; null = untagged ("Needs review")
  status public.reel_status not null default 'active',
  missed_fetches integer not null default 0,
  last_seen_at timestamptz,
  latest_views bigint,              -- last known value; kept when a reel vanishes
  latest_likes bigint,
  latest_comments bigint,
  created_at timestamptz not null default now(),
  unique (workspace_id, ig_media_id)
);
create index reels_creator_idx on public.reels (workspace_id, creator_id);
create index reels_posted_idx on public.reels (workspace_id, posted_at desc);

create table public.reel_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  reel_id uuid not null references public.reels (id) on delete cascade,
  fetched_at timestamptz not null default now(),
  view_count bigint,
  like_count bigint,
  comments_count bigint
);
create index reel_snapshots_reel_idx on public.reel_snapshots (reel_id, fetched_at desc);

create table public.creator_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  creator_id uuid not null references public.creators (id) on delete cascade,
  fetched_at timestamptz not null default now(),
  followers_count bigint,
  media_count bigint
);
create index creator_snapshots_idx on public.creator_snapshots (creator_id, fetched_at desc);

create table public.fetch_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  creator_id uuid references public.creators (id) on delete set null,
  handle text not null,
  started_at timestamptz not null default now(),
  ok boolean not null,
  kind text not null,              -- ok | unreadable | rate_limited | token_error | transient | unknown
  meta_code integer,
  meta_subcode integer,
  message text,                    -- already redacted of tokens
  posts_fetched integer,
  pages integer,
  usage_percent numeric
);
create index fetch_logs_ws_idx on public.fetch_logs (workspace_id, started_at desc);

-- ------------------------------------------------- snapshots are append-only
create or replace function public.block_snapshot_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Updates are never allowed. Deletes are allowed only as an FK cascade (nesting depth > 1),
  -- for example when a workspace or creator is removed.
  if tg_op = 'UPDATE' or pg_trigger_depth() = 1 then
    raise exception 'snapshots are append-only (% on %)', tg_op, tg_table_name;
  end if;
  return old;
end $$;

create trigger reel_snapshots_append_only before update or delete on public.reel_snapshots
  for each row execute function public.block_snapshot_mutation();
create trigger creator_snapshots_append_only before update or delete on public.creator_snapshots
  for each row execute function public.block_snapshot_mutation();

-- ------------------------------------------------------------------- RLS
alter table public.creators enable row level security;
alter table public.reels enable row level security;
alter table public.reel_snapshots enable row level security;
alter table public.creator_snapshots enable row level security;
alter table public.fetch_logs enable row level security;

create policy creators_select on public.creators for select to authenticated
  using (public.has_role(workspace_id, array['admin','manager','viewer']::public.member_role[]));
create policy creators_insert on public.creators for insert to authenticated
  with check (public.has_role(workspace_id, array['admin','manager']::public.member_role[]));
create policy creators_update on public.creators for update to authenticated
  using (public.has_role(workspace_id, array['admin','manager']::public.member_role[]))
  with check (public.has_role(workspace_id, array['admin','manager']::public.member_role[]));
create policy creators_delete on public.creators for delete to authenticated
  using (public.has_role(workspace_id, array['admin','manager']::public.member_role[]));

create policy reels_select on public.reels for select to authenticated
  using (public.has_role(workspace_id, array['admin','manager','viewer']::public.member_role[]));
create policy reels_update on public.reels for update to authenticated
  using (public.has_role(workspace_id, array['admin','manager']::public.member_role[]))
  with check (public.has_role(workspace_id, array['admin','manager']::public.member_role[]));

create policy reel_snapshots_select on public.reel_snapshots for select to authenticated
  using (public.has_role(workspace_id, array['admin','manager','viewer']::public.member_role[]));
create policy creator_snapshots_select on public.creator_snapshots for select to authenticated
  using (public.has_role(workspace_id, array['admin','manager','viewer']::public.member_role[]));
create policy fetch_logs_select on public.fetch_logs for select to authenticated
  using (public.has_role(workspace_id, array['admin','manager','viewer']::public.member_role[]));

-- ---------------------------------------------------------- column grants
revoke all on public.creators, public.reels, public.reel_snapshots, public.creator_snapshots, public.fetch_logs
  from anon, authenticated;

grant select on public.creators, public.reels, public.reel_snapshots, public.creator_snapshots, public.fetch_logs
  to authenticated;
-- Browsers may add a handle, edit notes, delete a creator, and tag reels. Nothing else.
grant insert (workspace_id, ig_handle, created_by) on public.creators to authenticated;
grant update (notes) on public.creators to authenticated;
grant delete on public.creators to authenticated;
grant update (format, is_trial) on public.reels to authenticated;
