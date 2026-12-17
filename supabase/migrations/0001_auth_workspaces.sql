-- Phase 1: profiles, workspaces, team_members, workspace_settings + RLS.
-- Apply by pasting into the Supabase SQL editor (no local Docker).

create extension if not exists pgcrypto;

create type public.member_role as enum ('admin', 'manager', 'viewer', 'brand_viewer');

-- ---------------------------------------------------------------- tables
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  created_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'viewer',
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);
create index team_members_user_idx on public.team_members (user_id);

-- One row per workspace; alerts and Settings both read this (no duplicate config).
create table public.workspace_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  viral_spike_views_per_hour integer not null default 5000 check (viral_spike_views_per_hour > 0),
  refresh_frequency_minutes integer not null default 60 check (refresh_frequency_minutes >= 15),
  notify_email boolean not null default true,
  updated_at timestamptz not null default now()
);

-- --------------------------------------------------------------- helpers
-- security definer so policies on team_members can call them without recursion.
create or replace function public.is_member(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_members
    where workspace_id = ws and user_id = auth.uid()
  );
$$;

create or replace function public.has_role(ws uuid, roles public.member_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_members
    where workspace_id = ws and user_id = auth.uid() and role = any (roles)
  );
$$;

revoke all on function public.is_member(uuid) from public;
revoke all on function public.has_role(uuid, public.member_role[]) from public;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.has_role(uuid, public.member_role[]) to authenticated;

-- ---------------------------------------------------- workspace creation
create or replace function public._create_workspace(uid uuid, ws_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare ws_id uuid;
begin
  insert into public.workspaces (name, created_by) values (ws_name, uid) returning id into ws_id;
  insert into public.team_members (workspace_id, user_id, role) values (ws_id, uid, 'admin');
  insert into public.workspace_settings (workspace_id) values (ws_id);
  return ws_id;
end $$;
revoke all on function public._create_workspace(uuid, text) from public, anon, authenticated;

-- Callable by signed-in users: creates a workspace they administer (workspace switcher "New workspace").
create or replace function public.create_workspace(ws_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  return public._create_workspace(auth.uid(), ws_name);
end $$;
revoke all on function public.create_workspace(text) from public, anon;
grant execute on function public.create_workspace(text) to authenticated;

-- Open signup: every new user gets a profile and their own workspace as Admin.
-- Never trusts user-supplied metadata for the workspace or role.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name');
  perform public._create_workspace(new.id, 'My workspace');
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.team_members enable row level security;
alter table public.workspace_settings enable row level security;

-- profiles: yourself, or people in a workspace you belong to
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1 from public.team_members a
      join public.team_members b on a.workspace_id = b.workspace_id
      where a.user_id = auth.uid() and b.user_id = profiles.id
    )
  );
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- workspaces: members read; admins rename. Creation only through create_workspace().
create policy workspaces_select on public.workspaces for select to authenticated
  using (public.is_member(id));
create policy workspaces_update on public.workspaces for update to authenticated
  using (public.has_role(id, array['admin']::public.member_role[]))
  with check (public.has_role(id, array['admin']::public.member_role[]));
create policy workspaces_delete on public.workspaces for delete to authenticated
  using (public.has_role(id, array['admin']::public.member_role[]));

-- team_members: members see their team; only admins change it
create policy team_select on public.team_members for select to authenticated
  using (public.is_member(workspace_id));
create policy team_insert on public.team_members for insert to authenticated
  with check (public.has_role(workspace_id, array['admin']::public.member_role[]));
create policy team_update on public.team_members for update to authenticated
  using (public.has_role(workspace_id, array['admin']::public.member_role[]))
  with check (public.has_role(workspace_id, array['admin']::public.member_role[]));
create policy team_delete on public.team_members for delete to authenticated
  using (public.has_role(workspace_id, array['admin']::public.member_role[]));

-- workspace_settings: members read; admins write
create policy settings_select on public.workspace_settings for select to authenticated
  using (public.is_member(workspace_id));
create policy settings_update on public.workspace_settings for update to authenticated
  using (public.has_role(workspace_id, array['admin']::public.member_role[]))
  with check (public.has_role(workspace_id, array['admin']::public.member_role[]));

-- Anonymous users get nothing.
revoke all on public.profiles, public.workspaces, public.team_members, public.workspace_settings from anon;
