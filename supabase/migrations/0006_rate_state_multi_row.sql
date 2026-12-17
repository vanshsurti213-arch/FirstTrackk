-- Allow extra rows (id > 1) so tests can use an isolated state row and never touch the live app-wide row (id = 1).
alter table public.meta_rate_state drop constraint meta_rate_state_id_check;
alter table public.meta_rate_state add constraint meta_rate_state_id_check check (id >= 1);
