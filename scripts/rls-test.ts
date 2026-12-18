// Phase 1 check: two workspaces cannot see each other.
// Runs against the hosted Supabase project. Creates two throwaway users, then deletes them.
// Needs VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY (.env.local) and SUPABASE_SERVICE_ROLE_KEY (.env).
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'

const url = process.env.VITE_SUPABASE_URL
const anon = process.env.VITE_SUPABASE_ANON_KEY
const service = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !anon || !service) {
  console.error('Missing VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY.')
  process.exit(1)
}

const admin = createClient(url, service, { auth: { persistSession: false } })
const stamp = Date.now()
const password = `Pw-${stamp}-${Math.random().toString(36).slice(2)}`
const created: string[] = []

async function makeUser(tag: string) {
  const email = `rls-${tag}-${stamp}@example.com`
  await admin.from('access_requests').upsert({ email, status: 'approved' }, { onConflict: 'email' })
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error || !data.user) throw error ?? new Error('createUser failed')
  created.push(data.user.id)
  const client: SupabaseClient = createClient(url!, anon!, { auth: { persistSession: false } })
  const { error: e2 } = await client.auth.signInWithPassword({ email, password })
  if (e2) throw e2
  return { id: data.user.id, client }
}

let failures = 0
async function check(name: string, fn: () => Promise<void>) {
  try { await fn(); console.log(`PASS  ${name}`) }
  catch (e) { failures++; console.error(`FAIL  ${name}\n      ${(e as Error).message}`) }
}

try {
  const a = await makeUser('a')
  const b = await makeUser('b')

  const wsOf = async (u: typeof a) => {
    const { data, error } = await u.client.from('team_members').select('workspace_id, role')
    if (error) throw error
    return data
  }
  const [aMem, bMem] = [await wsOf(a), await wsOf(b)]
  const wsA = aMem[0]?.workspace_id as string
  const wsB = bMem[0]?.workspace_id as string

  await check('signup created one Admin workspace per user', async () => {
    assert.equal(aMem.length, 1); assert.equal(bMem.length, 1)
    assert.equal(aMem[0].role, 'admin'); assert.notEqual(wsA, wsB)
  })

  await check('A sees only A\'s workspace', async () => {
    const { data } = await a.client.from('workspaces').select('id')
    assert.deepEqual(data?.map((w) => w.id), [wsA])
  })
  await check('A cannot read B\'s workspace by id', async () => {
    const { data } = await a.client.from('workspaces').select('id').eq('id', wsB)
    assert.equal(data?.length, 0)
  })
  await check('A cannot read B\'s team_members or settings', async () => {
    const t = await a.client.from('team_members').select('id').eq('workspace_id', wsB)
    const s = await a.client.from('workspace_settings').select('workspace_id').eq('workspace_id', wsB)
    assert.equal(t.data?.length, 0); assert.equal(s.data?.length, 0)
  })
  await check('A cannot read B\'s profile', async () => {
    const { data } = await a.client.from('profiles').select('id').eq('id', b.id)
    assert.equal(data?.length, 0)
  })
  await check('A cannot rename B\'s workspace', async () => {
    const { data } = await a.client.from('workspaces').update({ name: 'hacked' }).eq('id', wsB).select()
    assert.equal(data?.length ?? 0, 0)
    const { data: row } = await admin.from('workspaces').select('name').eq('id', wsB).single()
    assert.notEqual(row?.name, 'hacked')
  })
  await check('A cannot add self to B\'s workspace', async () => {
    const { error } = await a.client.from('team_members').insert({ workspace_id: wsB, user_id: a.id, role: 'admin' })
    assert.ok(error, 'insert should be rejected')
  })
  await check('A cannot insert a workspace directly', async () => {
    const { error } = await a.client.from('workspaces').insert({ name: 'direct' })
    assert.ok(error, 'direct insert should be rejected')
  })
  await check('A cannot change own role', async () => {
    // admin may update team rows in own workspace; a viewer must not. Make B a viewer in A's workspace via service role.
    await admin.from('team_members').insert({ workspace_id: wsA, user_id: b.id, role: 'viewer' })
    const { data } = await b.client.from('team_members').update({ role: 'admin' }).eq('workspace_id', wsA).eq('user_id', b.id).select()
    assert.equal(data?.length ?? 0, 0, 'viewer must not promote self')
    const { data: s } = await b.client.from('workspace_settings').update({ viral_spike_views_per_hour: 1 }).eq('workspace_id', wsA).select()
    assert.equal(s?.length ?? 0, 0, 'viewer must not edit settings')
  })
  await check('viewer B can read A\'s workspace once added', async () => {
    const { data } = await b.client.from('workspaces').select('id').eq('id', wsA)
    assert.equal(data?.length, 1)
  })
  await check('create_workspace RPC makes caller Admin of a new workspace', async () => {
    const { data: id, error } = await a.client.rpc('create_workspace', { ws_name: 'Second' })
    assert.ifError(error)
    const { data } = await a.client.from('team_members').select('role').eq('workspace_id', id as string)
    assert.equal(data?.[0]?.role, 'admin')
    const { data: bView } = await b.client.from('workspaces').select('id').eq('id', id as string)
    assert.equal(bView?.length, 0)
  })
  // ---- Phase 3 tables: creators, reels, snapshots, logs
  const { data: cA } = await admin.from('creators').insert({ workspace_id: wsA, ig_handle: 'rls_creator_a' }).select('id').single()
  const { data: rA } = await admin.from('reels').insert({ workspace_id: wsA, creator_id: cA!.id, ig_media_id: 'rls_reel_a', latest_views: 5 }).select('id').single()
  await admin.from('reel_snapshots').insert({ workspace_id: wsA, reel_id: rA!.id, view_count: 5 })
  await admin.from('creator_snapshots').insert({ workspace_id: wsA, creator_id: cA!.id, followers_count: 9 })
  await admin.from('fetch_logs').insert({ workspace_id: wsA, creator_id: cA!.id, handle: 'rls_creator_a', ok: true, kind: 'ok' })
  const tables = ['creators', 'reels', 'reel_snapshots', 'creator_snapshots', 'fetch_logs']

  await check('A (admin of A) reads own creators/reels/snapshots/logs', async () => {
    for (const t of tables) {
      const { data, error } = await a.client.from(t).select('id').eq('workspace_id', wsA)
      assert.ifError(error); assert.equal(data?.length, 1, t)
    }
  })
  await check('Workspace B admin cannot read any of A\'s phase 3 tables', async () => {
    const b2 = await makeUser('b2')
    const { data: m } = await b2.client.from('team_members').select('workspace_id').single()
    assert.notEqual(m?.workspace_id, wsA)
    for (const t of tables) {
      const { data } = await b2.client.from(t).select('id').eq('workspace_id', wsA)
      assert.equal(data?.length ?? 0, 0, t)
    }
  })
  await check('viewer can read creators but cannot add one', async () => {
    const r = await b.client.from('creators').select('id').eq('workspace_id', wsA)
    assert.equal(r.data?.length, 1)
    const ins = await b.client.from('creators').insert({ workspace_id: wsA, ig_handle: 'viewer_added' })
    assert.ok(ins.error, 'viewer insert should fail')
  })
  await check('brand_viewer cannot read creators, reels or snapshots (phase 9 adds assigned-campaign access)', async () => {
    await admin.from('team_members').update({ role: 'brand_viewer' }).eq('workspace_id', wsA).eq('user_id', b.id)
    for (const t of tables) {
      const { data } = await b.client.from(t).select('id').eq('workspace_id', wsA)
      assert.equal(data?.length ?? 0, 0, t)
    }
  })
  await check('manager can add a creator and tag a reel, but cannot edit metrics or write snapshots', async () => {
    await admin.from('team_members').update({ role: 'manager' }).eq('workspace_id', wsA).eq('user_id', b.id)
    const ins = await b.client.from('creators').insert({ workspace_id: wsA, ig_handle: 'manager_added', created_by: b.id })
    assert.ifError(ins.error)
    const tag = await b.client.from('reels').update({ format: 'reaction', is_trial: true }).eq('id', rA!.id).select()
    assert.equal(tag.data?.length, 1)
    const views = await b.client.from('reels').update({ latest_views: 999999 }).eq('id', rA!.id)
    assert.ok(views.error, 'metric update should be denied by column grants')
    const fol = await b.client.from('creators').update({ followers_count: 1 }).eq('id', cA!.id)
    assert.ok(fol.error, 'follower update should be denied')
    const snap = await b.client.from('reel_snapshots').insert({ workspace_id: wsA, reel_id: rA!.id, view_count: 1 })
    assert.ok(snap.error, 'client snapshot insert should be denied')
    const log = await b.client.from('fetch_logs').insert({ workspace_id: wsA, handle: 'x', ok: true, kind: 'ok' })
    assert.ok(log.error, 'client log insert should be denied')
  })
  await check('bulk import via upsert ignoreDuplicates skips existing handles (as the app does)', async () => {
    const up = (handles: string[]) => a.client.from('creators')
      .upsert(handles.map((h) => ({ workspace_id: wsA, ig_handle: h, created_by: a.id })), { onConflict: 'workspace_id,ig_handle', ignoreDuplicates: true })
      .select('id')
    const r1 = await up(['imp_x', 'imp_y']); assert.ifError(r1.error); assert.equal(r1.data?.length, 2)
    const r2 = await up(['imp_y', 'imp_z']); assert.ifError(r2.error); assert.equal(r2.data?.length, 1)
    const { count } = await a.client.from('creators').select('*', { count: 'exact', head: true }).eq('ig_handle', 'imp_y')
    assert.equal(count, 1)
  })
  await check('manager cannot add a creator to another workspace', async () => {
    const { data: wsBofB } = await b.client.from('team_members').select('workspace_id').neq('workspace_id', wsA)
    const other = wsBofB?.[0]?.workspace_id as string
    const ins = await a.client.from('creators').insert({ workspace_id: other, ig_handle: 'cross_ws' })
    assert.ok(ins.error, 'cross-workspace insert should fail')
  })

  await check('anonymous client sees nothing', async () => {
    const anonClient = createClient(url!, anon!, { auth: { persistSession: false } })
    const { data } = await anonClient.from('workspaces').select('id')
    assert.equal(data?.length ?? 0, 0)
  })
} finally {
  // Delete workspaces first (cascades members/settings), then the users.
  await admin.from('workspaces').delete().in('created_by', created)
  for (const id of created) await admin.auth.admin.deleteUser(id)
  await admin.from("access_requests").delete().like("email", `%-${stamp}@example.com`)
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll RLS checks passed')
process.exit(failures ? 1 : 0)
