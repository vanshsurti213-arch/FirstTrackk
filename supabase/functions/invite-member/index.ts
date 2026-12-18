// Invites someone by email (Supabase's built-in invite email) and adds them to the caller's workspace.
// Deployed with verify_jwt = true; the caller must also be an Admin of the workspace.
import { createClient } from 'npm:@supabase/supabase-js@2'

const ROLES = ['admin', 'manager', 'viewer', 'brand_viewer']
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const authHeader = req.headers.get('Authorization') ?? ''
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } })
  const { data: u } = await asUser.auth.getUser()
  if (!u.user) return json({ error: 'Please log in again.' }, 401)

  let body: { workspace_id?: string; email?: string; role?: string; redirect_to?: string }
  try { body = await req.json() } catch { return json({ error: 'Bad request.' }, 400) }
  const email = (body.email ?? '').trim().toLowerCase()
  const role = body.role ?? ''
  const ws = body.workspace_id ?? ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return json({ error: 'Enter a valid email address.' }, 400)
  if (!ROLES.includes(role)) return json({ error: 'Choose a role.' }, 400)
  if (!/^[0-9a-f-]{36}$/.test(ws)) return json({ error: 'Bad request.' }, 400)

  const { data: isAdmin } = await asUser.rpc('has_role', { ws, roles: ['admin'] })
  if (isAdmin !== true) return json({ error: 'Only Admins can invite people.' }, 403)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  // Invite-only: an Admin inviting someone counts as approval for that email.
  const { error: apErr } = await admin.from('access_requests').upsert({ email, status: 'approved', decided_at: new Date().toISOString() }, { onConflict: 'email' })
  if (apErr) return json({ error: 'Could not approve that email.' }, 500)
  let userId: string | null = null
  let isNew = false
  const invited = await admin.auth.admin.inviteUserByEmail(email, body.redirect_to ? { redirectTo: body.redirect_to } : undefined)
  if (invited.data?.user) {
    userId = invited.data.user.id
    isNew = true
  } else {
    const { data: existing } = await admin.rpc('user_id_by_email', { p_email: email })
    if (typeof existing === 'string') userId = existing
    else return json({ error: 'The invite email could not be sent. Wait a few minutes and try again.' }, 502)
  }

  const { error: insErr } = await admin.from('team_members').insert({ workspace_id: ws, user_id: userId, role })
  if (insErr) {
    if (insErr.code === '23505') return json({ error: 'That person is already in this workspace.' }, 409)
    return json({ error: 'Could not add the person to the workspace.' }, 500)
  }
  // A brand new invitee gets an empty personal workspace from signup. Remove it so they land in the invited one.
  if (isNew) await admin.from('workspaces').delete().eq('created_by', userId).eq('name', 'My workspace').neq('id', ws)

  return json({ ok: true, invited: isNew })
})
