-- Supabase grants EXECUTE to anon/authenticated by default, so "revoke from public" is not enough.
-- Trigger and internal helper functions must not be callable through /rest/v1/rpc.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.is_member(uuid) from anon;
revoke execute on function public.has_role(uuid, public.member_role[]) from anon;
revoke execute on function public.create_workspace(text) from anon;
-- is_member / has_role stay executable by authenticated: RLS policies call them as the signed-in user.
