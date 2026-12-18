-- Manual creator status (Active / Paused / Dropped) that only Admins and Managers can see or change.
-- Kept in its own table so Viewers and Brand Viewers cannot read it at all.
create table public.creator_stage (
  creator_id uuid primary key,
  workspace_id uuid not null,
  stage text not null check (stage in ('active', 'paused', 'dropped')),
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  foreign key (creator_id, workspace_id) references public.creators (id, workspace_id) on delete cascade
);
alter table public.creator_stage enable row level security;
create policy creator_stage_all on public.creator_stage for all to authenticated
  using (public.has_role(workspace_id, array['admin','manager']::public.member_role[]))
  with check (public.has_role(workspace_id, array['admin','manager']::public.member_role[]));
revoke all on public.creator_stage from anon, authenticated;
grant select, insert, update, delete on public.creator_stage to authenticated;

-- Removing a creator by hand is refused while they have payouts (approved or paid), which would otherwise be deleted with them.
-- Cascades from deleting a whole workspace or user are not affected (trigger depth > 1).
create or replace function public.creators_block_delete_with_payouts()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 then return old; end if;
  if exists (select 1 from public.payouts where creator_id = old.id) then
    raise exception 'This creator has approved or paid payouts and cannot be removed. Withdraw the approvals first, or keep the creator.' using errcode = 'P0001';
  end if;
  return old;
end $$;
revoke all on function public.creators_block_delete_with_payouts() from public, anon, authenticated;
create trigger creators_block_delete before delete on public.creators
  for each row execute function public.creators_block_delete_with_payouts();
