-- Invite-only access: waitlist + owner approval. Platform-level tables (not per workspace) by design.
create table public.access_requests (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and length(email) <= 254),
  full_name text check (length(full_name) <= 120),
  note text check (length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null
);
alter table public.access_requests enable row level security;

create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.platform_admins enable row level security;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;

create policy platform_admins_self on public.platform_admins for select to authenticated using (user_id = auth.uid());
create policy access_requests_admin_select on public.access_requests for select to authenticated using (public.is_platform_admin());

-- Public waitlist join. Always answers the same way, so it cannot be used to probe which emails are approved.
create or replace function public.join_waitlist(p_email text, p_name text default null, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if e !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' or length(e) > 254 then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if (select count(*) from public.access_requests where status = 'pending') >= 2000 then
    raise exception 'The waitlist is full right now. Please try again later.' using errcode = '22023';
  end if;
  insert into public.access_requests (email, full_name, note)
  values (e, nullif(left(trim(coalesce(p_name, '')), 120), ''), nullif(left(trim(coalesce(p_note, '')), 500), ''))
  on conflict (email) do nothing;
end $$;

create or replace function public.decide_access(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  if p_status not in ('pending', 'approved', 'rejected') then raise exception 'Bad status.' using errcode = '22023'; end if;
  update public.access_requests set status = p_status,
    decided_at = case when p_status = 'pending' then null else now() end,
    decided_by = case when p_status = 'pending' then null else auth.uid() end
  where id = p_id;
end $$;

-- The gate: no account can be created (email, Google, invite) unless the email is approved.
create or replace function public.enforce_invite_only()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.access_requests where email = lower(new.email) and status = 'approved') then
    raise exception 'access_not_approved' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger a_enforce_invite_only before insert on auth.users
  for each row execute function public.enforce_invite_only();

revoke all on function public.join_waitlist(text, text, text), public.decide_access(uuid, text), public.is_platform_admin(), public.enforce_invite_only() from public, anon, authenticated;
grant execute on function public.join_waitlist(text, text, text) to anon, authenticated;
grant execute on function public.decide_access(uuid, text), public.is_platform_admin() to authenticated;

-- The existing owner account keeps access and becomes the platform admin.
insert into public.access_requests (email, full_name, status, decided_at)
  select lower(email), 'Owner', 'approved', now() from auth.users on conflict (email) do update set status = 'approved';
insert into public.platform_admins (user_id) select id from auth.users where email = 'firstframecreators@gmail.com' on conflict do nothing;
