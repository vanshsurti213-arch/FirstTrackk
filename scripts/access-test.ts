// Invite-only check: nobody can create an account unless approved; the waitlist is public but harmless; only the platform admin decides.
// Hosted Supabase only. Creates throwaway users, deletes them afterwards.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env
if (!url || !anon || !service) throw new Error('Need VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY')
const admin = createClient(url, service, { auth: { persistSession: false } })
const stamp = Date.now()
const password = `Pw-${stamp}-${Math.random().toString(36).slice(2)}`
const users: string[] = []
const emails: string[] = []
const anonC = () => createClient(url!, anon!, { auth: { persistSession: false } })

let failures = 0
async function check(name: string, fn: () => Promise<void>) {
  try { await fn(); console.log(`PASS  ${name}`) } catch (e) { failures++; console.error(`FAIL  ${name}\n      ${(e as Error).message}`) }
}

async function login(email: string): Promise<SupabaseClient> {
  const c = anonC()
  const { error } = await c.auth.signInWithPassword({ email, password })
  if (error) throw error
  return c
}

try {
  const unapproved = `access-no-${stamp}@example.com`
  const waiter = `access-wait-${stamp}@example.com`
  const owner = `access-owner-${stamp}@example.com`
  const normal = `access-normal-${stamp}@example.com`
  emails.push(unapproved, waiter, owner, normal)

  await check('an unapproved email cannot create an account (admin API and public sign-up)', async () => {
    const r = await admin.auth.admin.createUser({ email: unapproved, password, email_confirm: true })
    assert.ok(r.error, 'admin createUser should be blocked')
    const s = await anonC().auth.signUp({ email: unapproved, password })
    assert.ok(s.error, 'public signUp should be blocked')
    const { data } = await admin.from('profiles').select('id').eq('email', unapproved)
    assert.equal(data?.length ?? 0, 0)
  })

  await check('anyone can join the waitlist; it creates a pending request only', async () => {
    const { error } = await anonC().rpc('join_waitlist', { p_email: waiter.toUpperCase(), p_name: 'Wait Er', p_note: 'hello' })
    assert.ifError(error)
    const { data } = await admin.from('access_requests').select('status, email').eq('email', waiter).single()
    assert.equal(data?.status, 'pending')
    assert.ok((await anonC().rpc('join_waitlist', { p_email: 'not-an-email' })).error)
    // joining again never changes an existing decision
    await admin.from('access_requests').update({ status: 'rejected' }).eq('email', waiter)
    assert.ifError((await anonC().rpc('join_waitlist', { p_email: waiter })).error)
    assert.equal((await admin.from('access_requests').select('status').eq('email', waiter).single()).data?.status, 'rejected')
    await admin.from('access_requests').update({ status: 'pending' }).eq('email', waiter)
  })

  await check('anon cannot read the waitlist or decide', async () => {
    const r = await anonC().from('access_requests').select('email')
    assert.ok(r.error || (r.data?.length ?? 0) === 0)
    assert.ok((await anonC().rpc('decide_access', { p_id: '00000000-0000-0000-0000-000000000000', p_status: 'approved' })).error)
  })

  // an approved platform admin and an ordinary approved user
  await admin.from('access_requests').upsert([{ email: owner, status: 'approved' }, { email: normal, status: 'approved' }], { onConflict: 'email' })
  const o = await admin.auth.admin.createUser({ email: owner, password, email_confirm: true })
  const n = await admin.auth.admin.createUser({ email: normal, password, email_confirm: true })
  assert.ifError(o.error); assert.ifError(n.error)
  users.push(o.data.user!.id, n.data.user!.id)
  await admin.from('platform_admins').insert({ user_id: o.data.user!.id })
  const oc = await login(owner)
  const nc = await login(normal)

  await check('an ordinary user cannot see the waitlist or approve anyone', async () => {
    const r = await nc.from('access_requests').select('email')
    assert.equal(r.data?.length ?? 0, 0)
    const id = (await admin.from('access_requests').select('id').eq('email', waiter).single()).data!.id
    assert.ok((await nc.rpc('decide_access', { p_id: id, p_status: 'approved' })).error)
    assert.equal((await admin.from('access_requests').select('status').eq('id', id).single()).data?.status, 'pending')
  })

  await check('the platform admin sees requests and approves; then that email can sign up', async () => {
    const list = await oc.from('access_requests').select('email, status').eq('email', waiter)
    assert.equal(list.data?.length, 1)
    const id = (await admin.from('access_requests').select('id').eq('email', waiter).single()).data!.id
    assert.ifError((await oc.rpc('decide_access', { p_id: id, p_status: 'approved' })).error)
    const made = await admin.auth.admin.createUser({ email: waiter, password, email_confirm: true })
    assert.ifError(made.error)
    users.push(made.data.user!.id)
    // revoking stops new sign-ups only
    assert.ifError((await oc.rpc('decide_access', { p_id: id, p_status: 'rejected' })).error)
  })

  await check('the platform admin flag cannot be self-granted', async () => {
    const r = await nc.from('platform_admins').insert({ user_id: n.data.user!.id })
    assert.ok(r.error)
    assert.equal((await nc.from('platform_admins').select('user_id')).data?.length ?? 0, 0)
  })
} finally {
  await admin.from('workspaces').delete().in('created_by', users)
  for (const id of users) await admin.auth.admin.deleteUser(id)
  await admin.from('access_requests').delete().in('email', emails)
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll invite-only checks passed')
process.exitCode = failures ? 1 : 0
