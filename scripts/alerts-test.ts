// Phase 8 check: each alert type fires once, never repeats, stays inside its workspace; token expiry stages.
// Hosted Supabase only, no Meta calls. Creates throwaway users and data, deletes them afterwards.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env
if (!url || !anon || !service) throw new Error('Need VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY')
const admin = createClient(url, service, { auth: { persistSession: false } })
const stamp = Date.now()
const password = `Pw-${stamp}-${Math.random().toString(36).slice(2)}`
const users: string[] = []

async function makeUser(tag: string) {
  const email = `alerts-${tag}-${stamp}@example.com`
  await admin.from('access_requests').upsert({ email, status: 'approved' }, { onConflict: 'email' })
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error || !data.user) throw error ?? new Error('createUser failed')
  users.push(data.user.id)
  const client: SupabaseClient = createClient(url!, anon!, { auth: { persistSession: false } })
  const { error: e2 } = await client.auth.signInWithPassword({ email, password })
  if (e2) throw e2
  const { data: m } = await client.from('team_members').select('workspace_id').single()
  return { id: data.user.id, client, ws: m!.workspace_id as string }
}
let failures = 0
async function check(name: string, fn: () => Promise<void>) {
  try { await fn(); console.log(`PASS  ${name}`) } catch (e) { failures++; console.error(`FAIL  ${name}\n      ${(e as Error).message}`) }
}
const ok = <T>(r: { data: T; error: { message: string } | null }) => { assert.ifError(r.error); return r.data as NonNullable<T> }


const STATE = 3 // own meta_rate_state row: the live token row is never touched
const H = 3_600_000
const ago = (h: number) => new Date(Date.now() - h * H).toISOString()
const ahead = (h: number) => new Date(Date.now() + h * H).toISOString()

try {
  const a = await makeUser('a')
  const m = await makeUser('m')
  const v = await makeUser('v')
  const b = await makeUser('b')
  await admin.from('team_members').insert([{ workspace_id: a.ws, user_id: m.id, role: 'manager' }, { workspace_id: a.ws, user_id: v.id, role: 'viewer' }])
  ok(await admin.from('meta_rate_state').upsert({ id: STATE, token_status: 'ok' }))

  const camp = ok(await admin.from('campaigns').insert({ workspace_id: a.ws, name: 'A', status: 'active' }).select('id').single()).id as string
  const mkCreator = async (h: string, extra: object = {}) => {
    const c = ok(await admin.from('creators').insert({ workspace_id: a.ws, ig_handle: `al_${h}`, account_status: 'readable', last_fetched_at: ago(1), ...extra }).select('id').single()).id as string
    return c
  }
  const mkReel = async (cr: string, k: string, postedH: number, views: number | null, inCamp = false) => {
    const id = ok(await admin.from('reels').insert({ workspace_id: a.ws, creator_id: cr, ig_media_id: `al_${k}`, posted_at: ago(postedH), latest_views: views, format: 'reaction', caption: `cap ${k}` }).select('id').single()).id as string
    if (inCamp) ok(await admin.from('campaign_reels').insert({ workspace_id: a.ws, campaign_id: camp, reel_id: id, state: 'assigned' }))
    return id
  }
  const fetchLog = async (cr: string, h: number) => ok(await admin.from('fetch_logs').insert({ workspace_id: a.ws, creator_id: cr, handle: 'x', started_at: ago(h), ok: true, kind: 'ok' }))

  // new post: this creator was fetched an hour ago, and the reel appears now. A creator on its first fetch must not alert.
  const cNew = await mkCreator('new'); await fetchLog(cNew, 1); const rNew = await mkReel(cNew, 'new', 2, 50)
  const cFirst = await mkCreator('first'); await fetchLog(cFirst, 0); await mkReel(cFirst, 'first', 2, 50)
  // viral spike: +19,900 views in the last hour (threshold 5,000)
  const cViral = await mkCreator('viral'); const rViral = await mkReel(cViral, 'viral', 3, 20000)
  ok(await admin.from('reel_snapshots').insert([{ workspace_id: a.ws, reel_id: rViral, fetched_at: ago(1), view_count: 100 }, { workspace_id: a.ws, reel_id: rViral, fetched_at: ago(0), view_count: 20000 }]))
  // warm-up: the first two posts of this creator in the campaign. One passes 1,000, one is under after 48h.
  const cWarm = await mkCreator('warm'); await mkReel(cWarm, 'w_ok', 80, 1000, true); await mkReel(cWarm, 'w_low', 70, 500, true)
  // no post: in an active campaign, last post 5 days ago
  const cIdle = await mkCreator('idle'); await mkReel(cIdle, 'idle', 120, 10)
  ok(await admin.from('campaign_creators').insert({ workspace_id: a.ws, campaign_id: camp, creator_id: cIdle }))
  // unreadable
  const cBad = await mkCreator('bad', { account_status: 'unreadable', unreadable_reason: 'Invalid user id' })

  const gen = async () => Number(ok(await admin.rpc('generate_alerts', { p_ws: a.ws, p_state: STATE })))
  const list = async () => ok(await admin.from('alerts').select('type, severity, title, creator_id, reel_id, dedupe_key').eq('workspace_id', a.ws)) as { type: string; severity: string; title: string; creator_id: string; reel_id: string; dedupe_key: string }[]
  const of = (rows: Awaited<ReturnType<typeof list>>, t: string) => rows.filter((r) => r.type === t)

  await gen()
  const first = await list()

  await check('new post: alerts when a creator already fetched before gets a new reel, not on the first import', async () => {
    assert.deepEqual(of(first, 'new_post').map((r) => r.reel_id), [rNew])
  })
  await check('viral spike: fires at or above the workspace threshold, once per post', async () => {
    const x = of(first, 'viral_spike'); assert.equal(x.length, 1); assert.equal(x[0].reel_id, rViral)
  })
  await check('no warm-up alerts: first posts are tracked like any other post', async () => {
    assert.equal(of(first, 'warmup_crossed').length, 0)
    assert.equal(of(first, 'warmup_low').length, 0)
  })
  await check('no post: a creator in an active campaign silent for the configured days', async () => {
    assert.deepEqual(of(first, 'no_post').map((r) => r.creator_id), [cIdle])
  })
  await check('unreadable account alerts', async () => {
    assert.deepEqual(of(first, 'unreadable').map((r) => r.creator_id), [cBad])
  })
  await check('the same alert is never repeated', async () => {
    assert.equal(await gen(), 0); assert.equal(await gen(), 0)
    assert.equal((await list()).length, first.length)
  })
  await check('the viral threshold is a workspace setting: above the spike nothing fires, at it the post fires', async () => {
    await admin.from('alerts').delete().eq('workspace_id', a.ws).eq('type', 'viral_spike')
    ok(await admin.from('workspace_settings').update({ viral_spike_views_per_hour: 1_000_000 }).eq('workspace_id', a.ws))
    await gen(); assert.equal(of(await list(), 'viral_spike').length, 0)
    ok(await admin.from('workspace_settings').update({ viral_spike_views_per_hour: 19900 }).eq('workspace_id', a.ws)) // exactly the spike
    await gen(); assert.equal(of(await list(), 'viral_spike').length, 1)
    ok(await admin.from('workspace_settings').update({ no_post_days: 10 }).eq('workspace_id', a.ws))
  })

  const setToken = async (patch: object) => ok(await admin.from('meta_rate_state').update({ token_status: 'ok', token_error_at: null, token_expires_at: null, data_access_expires_at: null, token_checked_at: new Date().toISOString(), ...patch }).eq('id', STATE))
  const tokenAlerts = async () => of(await list(), 'token_expiring').map((r) => r.dedupe_key.split(':')[1]).sort()
  await check('token: nothing when expiry is far away or unknown', async () => {
    await setToken({ token_expires_at: ahead(24 * 40) }); await gen(); assert.deepEqual(await tokenAlerts(), [])
    await setToken({ token_expires_at: null }); await gen(); assert.deepEqual(await tokenAlerts(), [])
  })
  await check('token: 14, 7, 3, 1 day and expired stages each alert once as time runs out', async () => {
    await setToken({ token_expires_at: ahead(24 * 12) }); await gen()
    await setToken({ token_expires_at: ahead(24 * 6) }); await gen()
    await setToken({ token_expires_at: ahead(24 * 2) }); await gen()
    await setToken({ token_expires_at: ahead(12) }); await gen()
    await setToken({ token_expires_at: ago(1) }); await gen()
    assert.deepEqual(await tokenAlerts(), ['1', '14', '3', '7', 'expired'])
    const n = (await list()).length; await gen(); assert.equal((await list()).length, n)
  })
  await check('token: data access expiring sooner than the token is what triggers the warning, and 3 days or less is critical', async () => {
    await admin.from('alerts').delete().eq('workspace_id', a.ws).eq('type', 'token_expiring')
    await setToken({ token_expires_at: ahead(24 * 60), data_access_expires_at: ahead(24 * 2) }); await gen()
    const t = of(await list(), 'token_expiring'); assert.equal(t.length, 1)
    assert.equal(t[0].severity, 'critical'); assert.match(t[0].title, /data access/i)
  })
  await check('token error alerts once a day', async () => {
    await setToken({ token_status: 'error', token_error_at: new Date().toISOString() }); await gen(); await gen()
    assert.equal(of(await list(), 'token_error').length, 1)
  })

  await check('another workspace gets none of these (except its own token warnings)', async () => {
    assert.equal((await b.client.from('alerts').select('id').eq('workspace_id', a.ws)).data?.length ?? 0, 0)
    assert.equal(ok(await b.client.from('alerts').select('id').neq('type', 'token_expiring').neq('type', 'token_error')).length, 0)
  })
  await check('viewer can read alerts but not mark them read; manager can', async () => {
    const id = ok(await v.client.from('alerts').select('id').eq('workspace_id', a.ws).eq('type', 'unreadable').single()).id as string
    const vr = await v.client.from('alerts').update({ read_at: new Date().toISOString() }).eq('id', id).select()
    assert.ok(vr.error || (vr.data ?? []).length === 0)
    ok(await m.client.from('alerts').update({ read_at: new Date().toISOString() }).eq('id', id).select().single())
    assert.ok((await m.client.from('alerts').update({ title: 'hacked' }).eq('id', id)).error, 'only read_at is writable')
  })
  await check('browsers cannot create alerts or run the generator; anon sees nothing', async () => {
    assert.ok((await m.client.from('alerts').insert({ workspace_id: a.ws, type: 'new_post', title: 'x', dedupe_key: 'x' })).error)
    assert.ok((await m.client.rpc('generate_alerts', { p_ws: a.ws })).error)
    assert.ok((await createClient(url!, anon!, { auth: { persistSession: false } }).rpc('generate_alerts')).error)
    assert.equal((await createClient(url!, anon!, { auth: { persistSession: false } }).from('alerts').select('id')).data?.length ?? 0, 0)
  })
} finally {
  await admin.from('workspaces').delete().in('created_by', users)
  for (const id of users) await admin.auth.admin.deleteUser(id)
  await admin.from('access_requests').delete().like('email', `%-${stamp}@example.com`) // remove this run's throwaway approvals
  await admin.from('meta_rate_state').delete().eq('id', STATE)
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll alert checks passed')
process.exitCode = failures ? 1 : 0
