// Phase 5 check: a simulated 429 pauses the queue and it resumes by itself.
// Hosted Supabase, FAKE Meta (no real Meta calls). Safety:
//  - uses its own rate-state row (id 2), never the live app-wide row (id 1);
//  - runTick is limited to the throwaway workspaces, so no real creator is ever touched;
//  - all users, workspaces and the extra state row are deleted afterwards.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import type { FetchResult } from '../shared/meta.ts'
import { runTick } from '../shared/worker.ts'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env
if (!url || !anon || !service) throw new Error('Need VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY')
const admin = createClient(url, service, { auth: { persistSession: false } })
const stamp = Date.now()
const password = `Pw-${stamp}-${Math.random().toString(36).slice(2)}`
const users: string[] = []
const STATE_ID = 2

async function makeUser(tag: string) {
  const email = `queue-${tag}-${stamp}@example.com`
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

const okResult = (handle: string, pct = 10): FetchResult => ({
  ok: true, profile: { username: handle, followersCount: 10, mediaCount: 1 },
  reels: [{ igMediaId: `${handle}_1`, caption: null, mediaType: 'VIDEO', productType: 'REELS', permalink: null, postedAt: new Date(Date.now() - 30 * 86400000).toISOString(), likeCount: 1, commentsCount: 1, viewCount: 100 }],
  usage: { maxPercent: pct, raw: {} }, rawFieldsSeen: [], pages: 1, complete: true, oldestPostedAt: null, partialError: null,
})
const failResult = (kind: 'rate_limited' | 'token_error' | 'unreadable' | 'transient'): FetchResult => ({
  ok: false, kind, message: `simulated ${kind}`, metaCode: kind === 'rate_limited' ? 4 : kind === 'token_error' ? 190 : kind === 'unreadable' ? 110 : null,
  metaSubcode: null, retryAfterSec: kind === 'rate_limited' ? 600 : null, usage: { maxPercent: kind === 'rate_limited' ? 100 : null, raw: {} },
})

const resetState = async () => ok(await admin.from('meta_rate_state').update({
  paused_until: null, consecutive_rate_limits: 0, usage_percent: null, usage_at: null, budget_per_hour: 200, token_status: 'unknown',
}).eq('id', STATE_ID))
const past = () => new Date(Date.now() - 60_000).toISOString()

try {
  ok(await admin.from('meta_rate_state').upsert({ id: STATE_ID }))
  const a = await makeUser('a')
  const w2 = await makeUser('w2')
  const v = await makeUser('v')
  const other = await makeUser('o')
  await admin.from('team_members').insert({ workspace_id: w2.ws, user_id: v.id, role: 'viewer' })
  const scope = [a.ws, w2.ws]
  const tick = (fetchHandle: (h: string) => Promise<FetchResult>, now: () => Date = () => new Date(), extra: { workspaceIds?: string[] } = {}) =>
    runTick({ sb: admin, fetchHandle, now, stateId: STATE_ID, workspaceIds: extra.workspaceIds ?? scope })

  const mk = async (ws: string, handle: string, extra: Record<string, unknown> = {}) =>
    ok(await admin.from('creators').insert({
      workspace_id: ws, ig_handle: handle, account_status: 'readable',
      last_fetched_at: new Date(Date.now() - 86400000).toISOString(), last_attempt_at: new Date(Date.now() - 86400000).toISOString(),
      next_fetch_at: past(), ...extra,
    }).select('id').single()).id as string

  // ---------------------------------------------------------------- scenario 1: 429 pauses, then resumes
  await resetState()
  await mk(a.ws, 'q_a'); await mk(a.ws, 'q_b'); await mk(a.ws, 'q_c')
  const called: string[] = []
  const fetch1 = async (h: string): Promise<FetchResult> => { called.push(h); return h === 'q_b' ? failResult('rate_limited') : okResult(h) }
  const t0 = new Date()
  const tick1 = await tick(fetch1, () => t0, { workspaceIds: [a.ws] })

  await check('tick 1 fetched q_a, hit a simulated 429 on q_b, and stopped before q_c', async () => {
    assert.deepEqual(called, ['q_a', 'q_b'])
    assert.equal(tick1.outcome, 'ran'); assert.equal(tick1.ok, 1); assert.equal(tick1.failed, 1)
    assert.ok(tick1.stoppedBecause?.startsWith('rate limited'))
  })
  await check('the pause is saved: paused_until in the future, consecutive count 1', async () => {
    const st = ok(await admin.from('meta_rate_state').select('paused_until, consecutive_rate_limits').eq('id', STATE_ID).single())
    assert.ok(new Date(st.paused_until!).getTime() > t0.getTime() + 500_000)
    assert.equal(st.consecutive_rate_limits, 1)
  })
  await check('the 429 did NOT mark q_b Unreadable, and q_b and q_c are still due', async () => {
    const rows = ok(await admin.from('creators').select('ig_handle, account_status, last_fetch_status, next_fetch_at').eq('workspace_id', a.ws))
    const by = Object.fromEntries(rows.map((r) => [r.ig_handle, r]))
    assert.equal(by.q_b.account_status, 'readable'); assert.equal(by.q_b.last_fetch_status, 'rate_limited')
    assert.ok(new Date(by.q_b.next_fetch_at).getTime() <= t0.getTime(), 'q_b still due')
    assert.ok(new Date(by.q_c.next_fetch_at).getTime() <= t0.getTime(), 'q_c still due')
    assert.ok(new Date(by.q_a.next_fetch_at).getTime() > t0.getTime(), 'q_a rescheduled')
  })

  const calledBefore = called.length
  const tick2 = await tick(fetch1, () => new Date(t0.getTime() + 60_000), { workspaceIds: [a.ws] })
  await check('tick 2, one minute later: PAUSED, makes zero Meta calls', async () => {
    assert.equal(tick2.outcome, 'paused'); assert.equal(tick2.mode, 'stop')
    assert.equal(called.length, calledBefore)
  })

  const tick3 = await tick(async (h) => { called.push(h); return okResult(h) }, () => new Date(t0.getTime() + 11 * 60_000), { workspaceIds: [a.ws] })
  await check('tick 3, after the pause: RESUMES and fetches q_b and q_c (not q_a, which is not due yet)', async () => {
    assert.equal(tick3.outcome, 'ran'); assert.equal(tick3.ok, 2)
    assert.deepEqual(called.slice(calledBefore).sort(), ['q_b', 'q_c'])
  })
  await check('after resuming: pause cleared, consecutive count reset, token marked ok', async () => {
    const st = ok(await admin.from('meta_rate_state').select('paused_until, consecutive_rate_limits, token_status').eq('id', STATE_ID).single())
    assert.equal(st.paused_until, null); assert.equal(st.consecutive_rate_limits, 0); assert.equal(st.token_status, 'ok')
  })
  await check('repeated 429s back off longer (after 4 earlier ones the next pause is about 16 minutes), never above 1 hour', async () => {
    await resetState()
    await admin.from('creators').update({ next_fetch_at: past() }).eq('workspace_id', a.ws)
    await admin.from('meta_rate_state').update({ consecutive_rate_limits: 4 }).eq('id', STATE_ID)
    const t = new Date()
    await tick(async () => failResult('rate_limited'), () => t, { workspaceIds: [a.ws] })
    const st = ok(await admin.from('meta_rate_state').select('paused_until, consecutive_rate_limits').eq('id', STATE_ID).single())
    assert.equal(st.consecutive_rate_limits, 5)
    const secs = (new Date(st.paused_until!).getTime() - t.getTime()) / 1000
    assert.ok(secs >= 900 && secs <= 3600, `pause was ${secs}s`) // 60 * 2^4 = 960s
  })

  // ---------------------------------------------------------------- scenario 2: token error
  await check('a token error pauses, flags the token, and never marks anyone Unreadable', async () => {
    await resetState()
    await admin.from('creators').update({ next_fetch_at: past() }).eq('workspace_id', a.ws)
    const r = await tick(async () => failResult('token_error'), () => new Date(), { workspaceIds: [a.ws] })
    assert.ok(r.stoppedBecause?.includes('token'))
    const st = ok(await admin.from('meta_rate_state').select('token_status, paused_until').eq('id', STATE_ID).single())
    assert.equal(st.token_status, 'error'); assert.ok(st.paused_until)
    assert.equal(ok(await admin.from('creators').select('id').eq('workspace_id', a.ws).eq('account_status', 'unreadable')).length, 0)
  })

  // ---------------------------------------------------------------- scenario 3: priority order
  const pT3 = await mk(w2.ws, 'p_t3')
  const pT2 = await mk(w2.ws, 'p_t2')
  const pT1 = await mk(w2.ws, 'p_t1')
  const pMan = await mk(w2.ws, 'p_man')
  const camp = ok(await admin.from('campaigns').insert({ workspace_id: w2.ws, name: 'active', status: 'active' }).select('id').single()).id as string
  await admin.from('campaign_creators').insert({ workspace_id: w2.ws, campaign_id: camp, creator_id: pT2 })
  await admin.from('reels').insert({ workspace_id: w2.ws, creator_id: pT1, ig_media_id: 'recent', posted_at: new Date(Date.now() - 3600_000).toISOString(), latest_views: 5000 })
  await admin.from('creators').update({ manual_requested_at: new Date().toISOString() }).eq('id', pMan)

  await check('priority order: manual first, then posted in last 48h, then active campaign, then inactive', async () => {
    await resetState()
    const order: string[] = []
    await tick(async (h) => { order.push(h); return okResult(h) }, () => new Date(), { workspaceIds: [w2.ws] })
    assert.deepEqual(order, ['p_man', 'p_t1', 'p_t2', 'p_t3'])
  })
  await check('rescheduling follows tiers: tier 1 in about 60 min, active campaign about 180, inactive about 360', async () => {
    const rows = ok(await admin.from('creators').select('ig_handle, next_fetch_at').eq('workspace_id', w2.ws))
    const mins = Object.fromEntries(rows.map((r) => [r.ig_handle, Math.round((new Date(r.next_fetch_at!).getTime() - Date.now()) / 60000)]))
    assert.ok(Math.abs(mins.p_t1 - 60) <= 2, `t1 ${mins.p_t1}`)
    assert.ok(Math.abs(mins.p_t2 - 180) <= 2, `t2 ${mins.p_t2}`)
    assert.ok(Math.abs(mins.p_t3 - 360) <= 2, `t3 ${mins.p_t3}`)
  })
  await check('at 80% Meta usage only tier 0 and 1 run; lower tiers wait', async () => {
    await resetState()
    await admin.from('creators').update({ next_fetch_at: past() }).eq('workspace_id', w2.ws)
    await admin.from('meta_rate_state').update({ usage_percent: 85, usage_at: new Date().toISOString() }).eq('id', STATE_ID)
    const order: string[] = []
    const r = await tick(async (h) => { order.push(h); return okResult(h, 85) }, () => new Date(), { workspaceIds: [w2.ws] })
    assert.deepEqual(order, ['p_t1'])
    assert.ok(r.stoppedBecause?.includes('slowing down'))
  })
  await check('an exhausted hourly budget stops the queue with no calls', async () => {
    await resetState()
    await admin.from('meta_rate_state').update({ budget_per_hour: 1 }).eq('id', STATE_ID)
    let calls = 0
    const r = await tick(async (h) => { calls++; return okResult(h) }, () => new Date(), { workspaceIds: [w2.ws] })
    assert.equal(r.outcome, 'paused'); assert.equal(calls, 0)
  })
  await check('an unreadable result marks Unreadable, with a recheck about 24h out', async () => {
    await resetState()
    // Only p_t3 may be due; the fake fetcher answers 'unreadable' for every handle it is asked about.
    await admin.from('creators').update({ next_fetch_at: new Date(Date.now() + 3600_000).toISOString() }).eq('workspace_id', w2.ws)
    await admin.from('creators').update({ next_fetch_at: past() }).eq('id', pT3)
    await tick(async () => failResult('unreadable'), () => new Date(), { workspaceIds: [w2.ws] })
    const row = ok(await admin.from('creators').select('account_status, next_fetch_at').eq('id', pT3).single())
    assert.equal(row.account_status, 'unreadable')
    assert.ok(Math.abs((new Date(row.next_fetch_at!).getTime() - Date.now()) / 3600000 - 24) < 0.1)
  })

  // ---------------------------------------------------------------- scenario 4: manual refresh + cooldown
  await admin.from('team_members').update({ role: 'admin' }).eq('user_id', w2.id).eq('workspace_id', w2.ws)
  await check('manual refresh puts a creator at the front of the queue; a second request within 10 minutes is refused', async () => {
    const first = await w2.client.rpc('request_refresh', { p_creator: pT1 })
    assert.ifError(first.error)
    assert.equal(ok(await admin.from('creator_queue').select('tier').eq('id', pT1).single()).tier, 0)
    const second = await w2.client.rpc('request_refresh', { p_creator: pT1 })
    assert.ok(second.error?.message.includes('cooldown'), second.error?.message)
  })
  await check('workspace refresh flags every readable creator, then enforces the cooldown', async () => {
    const r1 = await w2.client.rpc('request_refresh_workspace', { p_ws: w2.ws })
    assert.ifError(r1.error); assert.equal(r1.data, 3) // p_t3 is unreadable now
    assert.ok((await w2.client.rpc('request_refresh_workspace', { p_ws: w2.ws })).error?.message.includes('cooldown'))
  })
  await check('viewers and other workspaces cannot request refreshes', async () => {
    assert.ok((await v.client.rpc('request_refresh', { p_creator: pT2 })).error)
    assert.ok((await other.client.rpc('request_refresh', { p_creator: pT2 })).error)
    assert.ok((await other.client.rpc('request_refresh_workspace', { p_ws: w2.ws })).error)
  })
  await check('queue_status works for members, is refused for outsiders; browsers cannot read the app-wide state or call internal helpers', async () => {
    const s = await w2.client.rpc('queue_status', { p_ws: w2.ws })
    assert.ifError(s.error)
    assert.ok(typeof s.data.waiting === 'number' && 'calls_last_hour' in s.data)
    assert.ok((await other.client.rpc('queue_status', { p_ws: w2.ws })).error)
    const direct = await w2.client.from('meta_rate_state').select('*')
    assert.ok(direct.error || (direct.data?.length ?? 0) === 0)
    assert.ok((await w2.client.rpc('meta_calls_last_hour')).error, 'internal helper must not be callable')
    assert.ok((await w2.client.rpc('check_cron_secret', { s: 'x' })).error, 'secret check must not be callable by browsers')
  })
} finally {
  await admin.from('workspaces').delete().in('created_by', users)
  for (const id of users) await admin.auth.admin.deleteUser(id)
  await admin.from('access_requests').delete().like('email', `%-${stamp}@example.com`) // remove this run's throwaway approvals
  await admin.from('meta_rate_state').delete().eq('id', STATE_ID)
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll queue checks passed')
process.exitCode = failures ? 1 : 0
