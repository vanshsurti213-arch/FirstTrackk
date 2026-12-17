-- Phase 7: payouts (approval freezes views and amount) and encrypted creator payment details.
-- Money is integer paise. brand_viewer has no access until phase 9.

create type public.payout_status as enum ('approved', 'paid');

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  campaign_id uuid not null,
  reel_id uuid not null,
  creator_id uuid not null,
  status public.payout_status not null default 'approved',
  views_frozen bigint not null check (views_frozen >= 0),
  amount_paise bigint not null check (amount_paise >= 0),
  bonus_paise bigint not null default 0 check (bonus_paise >= 0),
  tds_paise bigint not null default 0 check (tds_paise >= 0),     -- entered manually
  invoice_status text not null default 'none' check (invoice_status in ('none', 'requested', 'received')),
  approved_at timestamptz not null default now(),
  approved_by uuid references auth.users (id) on delete set null,
  paid_at timestamptz,
  paid_by uuid references auth.users (id) on delete set null,
  unique (campaign_id, reel_id),
  constraint tds_not_above_total check (tds_paise <= amount_paise + bonus_paise),
  foreign key (campaign_id, workspace_id) references public.campaigns (id, workspace_id) on delete cascade,
  foreign key (reel_id, workspace_id) references public.reels (id, workspace_id) on delete cascade,
  foreign key (creator_id, workspace_id) references public.creators (id, workspace_id) on delete cascade
);
create index payouts_campaign_idx on public.payouts (workspace_id, campaign_id);

-- Insert: the server decides who approved and when, and checks the reel really belongs here and its views are what the user saw.
create or replace function public.payouts_before_insert() returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.reels; th bigint;
begin
  select * into r from public.reels where id = new.reel_id and workspace_id = new.workspace_id;
  if r.id is null or r.creator_id <> new.creator_id then raise exception 'post does not belong to this creator'; end if;
  if not exists (select 1 from public.campaign_reels where campaign_id = new.campaign_id and reel_id = new.reel_id and state = 'assigned') then
    raise exception 'post is not assigned to this campaign';
  end if;
  if r.status = 'archived_or_removed' then raise exception 'post is removed'; end if;
  if r.is_trial is null then raise exception 'post is not tagged yet'; end if;
  if r.latest_views is null or r.latest_views <> new.views_frozen then raise exception 'views changed since you opened this page, refresh and try again'; end if;
  if r.is_trial then
    select trial_threshold_views into th from public.payout_rules where campaign_id = new.campaign_id;
    if new.views_frozen < coalesce(th, 1000) then raise exception 'trial post is under the view threshold'; end if;
  end if;
  new.status := 'approved'; new.approved_at := now(); new.approved_by := auth.uid(); new.paid_at := null; new.paid_by := null;
  return new;
end $$;
revoke execute on function public.payouts_before_insert() from public, anon, authenticated;
create trigger payouts_bi before insert on public.payouts for each row execute function public.payouts_before_insert();

-- Update: views, amount and bonus are frozen. approved -> paid only. Paid rows only allow the invoice status.
create or replace function public.payouts_before_update() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.id, new.workspace_id, new.campaign_id, new.reel_id, new.creator_id, new.views_frozen, new.amount_paise, new.bonus_paise, new.approved_at, new.approved_by)
     is distinct from (old.id, old.workspace_id, old.campaign_id, old.reel_id, old.creator_id, old.views_frozen, old.amount_paise, old.bonus_paise, old.approved_at, old.approved_by) then
    raise exception 'an approved payout is frozen: views and amount cannot change';
  end if;
  if old.status = 'paid' then
    if (new.status, new.tds_paise, new.paid_at, new.paid_by) is distinct from (old.status, old.tds_paise, old.paid_at, old.paid_by) then
      raise exception 'a paid payout cannot be changed';
    end if;
  elsif new.status = 'paid' then
    new.paid_at := now(); new.paid_by := auth.uid();
  else
    new.paid_at := null; new.paid_by := null;
  end if;
  return new;
end $$;
revoke execute on function public.payouts_before_update() from public, anon, authenticated;
create trigger payouts_bu before update on public.payouts for each row execute function public.payouts_before_update();

-- Only an approval can be withdrawn; a paid payout stays on record.
create or replace function public.payouts_before_delete() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'paid' and exists (select 1 from public.campaigns where id = old.campaign_id) then
    raise exception 'a paid payout cannot be removed';
  end if;
  return old;
end $$;
revoke execute on function public.payouts_before_delete() from public, anon, authenticated;
create trigger payouts_bd before delete on public.payouts for each row execute function public.payouts_before_delete();

alter table public.payouts enable row level security;
create policy payouts_select on public.payouts for select to authenticated
  using (public.has_role(workspace_id, array['admin','manager','viewer']::public.member_role[]));
create policy payouts_insert on public.payouts for insert to authenticated
  with check (public.has_role(workspace_id, array['admin','manager']::public.member_role[]));
create policy payouts_update on public.payouts for update to authenticated
  using (public.has_role(workspace_id, array['admin','manager']::public.member_role[]))
  with check (public.has_role(workspace_id, array['admin','manager']::public.member_role[]));
create policy payouts_delete on public.payouts for delete to authenticated
  using (public.has_role(workspace_id, array['admin','manager']::public.member_role[]));
revoke all on public.payouts from anon, authenticated;
grant select, insert, delete on public.payouts to authenticated;
grant update (tds_paise, invoice_status, status) on public.payouts to authenticated;

-- ------------------------------------------------------- Payment details (Admin only, PAN and bank encrypted)
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'payment_details_key', 'Encrypts PAN and bank details')
where not exists (select 1 from vault.secrets where name = 'payment_details_key');

create table public.creator_payment_details (
  creator_id uuid primary key,
  workspace_id uuid not null,
  upi_id text,
  gst text,
  bank_enc bytea,
  pan_enc bytea,
  updated_at timestamptz not null default now(),
  foreign key (creator_id, workspace_id) references public.creators (id, workspace_id) on delete cascade
);
alter table public.creator_payment_details enable row level security;
revoke all on public.creator_payment_details from anon, authenticated;   -- no policies: only the functions below can touch it

create or replace function public.set_payment_details(p_creator uuid, p_upi text, p_gst text, p_bank text, p_pan text)
returns void language plpgsql security definer set search_path = '' as $$
declare ws uuid; k text; upi text := nullif(btrim(p_upi), ''); gst text := nullif(upper(btrim(p_gst)), '');
        bank text := nullif(btrim(p_bank), ''); pan text := nullif(upper(btrim(p_pan)), '');
begin
  select workspace_id into ws from public.creators where id = p_creator;
  if ws is null or not public.has_role(ws, array['admin']::public.member_role[]) then raise exception 'not allowed'; end if;
  if upi is not null and upi !~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9]{2,64}$' then raise exception 'UPI ID looks wrong (example: name@bank)'; end if;
  if gst is not null and gst !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then raise exception 'GST number looks wrong (15 characters)'; end if;
  if pan is not null and pan !~ '^[A-Z]{5}[0-9]{4}[A-Z]$' then raise exception 'PAN looks wrong (example: ABCDE1234F)'; end if;
  if bank is not null and char_length(bank) > 200 then raise exception 'bank details are too long'; end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'payment_details_key';
  insert into public.creator_payment_details (creator_id, workspace_id, upi_id, gst, bank_enc, pan_enc, updated_at)
  values (p_creator, ws, upi, gst,
          case when bank is null then null else extensions.pgp_sym_encrypt(bank, k) end,
          case when pan is null then null else extensions.pgp_sym_encrypt(pan, k) end, now())
  on conflict (creator_id) do update set upi_id = excluded.upi_id, gst = excluded.gst,
    bank_enc = excluded.bank_enc, pan_enc = excluded.pan_enc, updated_at = now();
end $$;
revoke execute on function public.set_payment_details(uuid, text, text, text, text) from public, anon;
grant execute on function public.set_payment_details(uuid, text, text, text, text) to authenticated;

create or replace function public.get_payment_details(p_creator uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ws uuid; k text; d public.creator_payment_details;
begin
  select workspace_id into ws from public.creators where id = p_creator;
  if ws is null or not public.has_role(ws, array['admin']::public.member_role[]) then raise exception 'not allowed'; end if;
  select * into d from public.creator_payment_details where creator_id = p_creator;
  if d.creator_id is null then return jsonb_build_object('upi_id', null, 'gst', null, 'bank', null, 'pan', null); end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'payment_details_key';
  return jsonb_build_object('upi_id', d.upi_id, 'gst', d.gst,
    'bank', case when d.bank_enc is null then null else extensions.pgp_sym_decrypt(d.bank_enc, k) end,
    'pan', case when d.pan_enc is null then null else extensions.pgp_sym_decrypt(d.pan_enc, k) end);
end $$;
revoke execute on function public.get_payment_details(uuid) from public, anon;
grant execute on function public.get_payment_details(uuid) to authenticated;

-- Unencrypted bits for the payout CSV (UPI and GST only, never PAN or bank). Admin only.
create or replace function public.payment_contacts(p_ws uuid)
returns table (creator_id uuid, upi_id text, gst text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_role(p_ws, array['admin']::public.member_role[]) then raise exception 'not allowed'; end if;
  return query select d.creator_id, d.upi_id, d.gst from public.creator_payment_details d where d.workspace_id = p_ws;
end $$;
revoke execute on function public.payment_contacts(uuid) from public, anon;
grant execute on function public.payment_contacts(uuid) to authenticated;
