// Phase 9 check: brand viewers see only assigned campaigns and only the report; share links expire and can be revoked; one Admin always remains.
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
  const email = `brand-${tag}-${stamp}@example.com`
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


const rpc = async (c: SupabaseClient, fn: string, args: Record<string, unknown> = {}) => c.rpc(fn, args)
const anonC = () => createClient(url!, anon!, { auth: { persistSession: false } })

try {
  const a = await makeUser('a')   // admin of workspace A
  const m = await makeUser('m')   // manager in A
  const bv = await makeUser('bv') // brand viewer in A
  const v = await makeUser('v')   // viewer in A
  const o = await makeUser('o')   // admin of another workspace
  await admin.from('team_members').insert([
    { workspace_id: a.ws, user_id: m.id, role: 'manager' }, { workspace_id: a.ws, user_id: bv.id, role: 'brand_viewer' }, { workspace_id: a.ws, user_id: v.id, role: 'viewer' }])

  const camp1 = ok(await admin.from('campaigns').insert({ workspace_id: a.ws, name: 'Brand One', brand_name: 'Acme', status: 'active', target_views: 10000 }).select('id').single()).id as string
  const camp2 = ok(await admin.from('campaigns').insert({ workspace_id: a.ws, name: 'Secret Two', status: 'active' }).select('id').single()).id as string
  const cr = ok(await admin.from('creators').insert({ workspace_id: a.ws, ig_handle: 'br_c1', account_status: 'readable', followers_count: 500, notes: 'INTERNAL-NOTE-XYZ' }).select('id').single()).id as string
  const mk = async (k: string, views: number | null, camp: string | null, state = 'assigned') => {
    const id = ok(await admin.from('reels').insert({ workspace_id: a.ws, creator_id: cr, ig_media_id: `br_${k}`, posted_at: new Date(Date.now() - 86_400_000).toISOString(), latest_views: views, format: 'reaction', caption: `post ${k}` }).select('id').single()).id as string
    if (camp) ok(await admin.from('campaign_reels').insert({ workspace_id: a.ws, campaign_id: camp, reel_id: id, state }))
    return id
  }
  const r1 = await mk('1', 1000, camp1); const r2 = await mk('2', 2500, camp1); await mk('3', 7777, camp1, 'excluded'); await mk('4', 9999, null); await mk('5', 4242, camp2)
  ok(await admin.from('payouts').insert({ workspace_id: a.ws, campaign_id: camp1, reel_id: r1, creator_id: cr, views_frozen: 1000, amount_paise: 123456, status: 'approved' }))
  ok(await admin.from('reel_snapshots').insert([{ workspace_id: a.ws, reel_id: r1, fetched_at: new Date().toISOString(), view_count: 1000 }, { workspace_id: a.ws, reel_id: r2, fetched_at: new Date().toISOString(), view_count: 2500 }]))

  await check('a brand viewer with no assigned campaign sees nothing', async () => {
    assert.deepEqual(ok(await rpc(bv.client, 'brand_campaigns')), [])
    assert.ok((await rpc(bv.client, 'campaign_report', { p_campaign: camp1 })).error)
  })
  await check('only a manager or admin can assign a brand viewer, and only a user who is a brand viewer', async () => {
    assert.ok((await v.client.from('campaign_access').insert({ workspace_id: a.ws, campaign_id: camp1, user_id: bv.id })).error, 'viewer cannot')
    assert.ok((await bv.client.from('campaign_access').insert({ workspace_id: a.ws, campaign_id: camp1, user_id: bv.id })).error, 'brand viewer cannot self-assign')
    assert.ok((await m.client.from('campaign_access').insert({ workspace_id: a.ws, campaign_id: camp1, user_id: v.id })).error, 'a plain viewer cannot be a brand viewer assignment')
    assert.ok((await o.client.from('campaign_access').insert({ workspace_id: a.ws, campaign_id: camp1, user_id: bv.id })).error, 'other workspace cannot')
    ok(await m.client.from('campaign_access').insert({ workspace_id: a.ws, campaign_id: camp1, user_id: bv.id }).select())
  })
  await check('after assignment the brand viewer sees that campaign only', async () => {
    const list = ok(await rpc(bv.client, 'brand_campaigns')) as { id: string; views: number }[]
    assert.deepEqual(list.map((x) => x.id), [camp1]); assert.equal(Number(list[0].views), 3500)
    assert.ok((await rpc(bv.client, 'campaign_report', { p_campaign: camp2 })).error)
  })
  await check('the report matches the database: assigned posts only (3,500 views, 2 posts), excluded and unassigned posts left out', async () => {
    const r = ok(await rpc(bv.client, 'campaign_report', { p_campaign: camp1 })) as { totals: { posts: number; views: number; creators: number }; posts: { views: number }[]; creators: { handle: string; views: number }[]; series: { day: string; views: number | null }[] }
    assert.equal(Number(r.totals.posts), 2); assert.equal(Number(r.totals.views), 3500); assert.equal(Number(r.totals.creators), 1)
    assert.deepEqual(r.posts.map((p) => Number(p.views)), [2500, 1000]); assert.equal(Number(r.creators[0].views), 3500)
    assert.equal(r.series.length, 30); assert.equal(Number(r.series[29].views), 3500); assert.equal(r.series[0].views, null, 'days before tracking are empty, not 0')
  })
  await check('the report holds no money, notes, formats, or other campaigns', async () => {
    const txt = JSON.stringify(ok(await rpc(bv.client, 'campaign_report', { p_campaign: camp1 })))
    for (const bad of ['INTERNAL-NOTE-XYZ', '123456', 'payout', 'reaction', 'format', 'Secret Two', 'post 5', 'post 3', 'post 4', 'notes']) assert.ok(!txt.includes(bad), `leaked: ${bad}`)
  })
  await check('a brand viewer cannot read any base table, the team, or settings (only their own membership row)', async () => {
    for (const t of ['reels', 'creators', 'campaigns', 'campaign_creators', 'campaign_reels', 'payouts', 'alerts', 'share_links', 'workspace_settings', 'reel_metrics', 'creator_stats', 'campaign_stats', 'reel_snapshots', 'creator_snapshots']) {
      const r = await bv.client.from(t).select('*').eq('workspace_id', a.ws).limit(5)
      assert.equal(r.data?.length ?? 0, 0, `${t} visible to brand viewer`)
    }
    const team = ok(await bv.client.from('team_members').select('user_id').eq('workspace_id', a.ws))
    assert.deepEqual(team.map((x) => x.user_id), [bv.id])
    assert.ok((await rpc(bv.client, 'get_payment_details', { p_creator: cr })).error)
    assert.ok((await rpc(bv.client, 'workspace_overview', { p_ws: a.ws })).data === null || Number((ok(await rpc(bv.client, 'workspace_overview', { p_ws: a.ws })) as { posts: number }).posts) === 0)
  })
  await check('staff still see the report; another workspace does not', async () => {
    for (const u of [a, m, v]) assert.equal(Number((ok(await rpc(u.client, 'campaign_report', { p_campaign: camp1 })) as { totals: { posts: number } }).totals.posts), 2)
    assert.ok((await rpc(o.client, 'campaign_report', { p_campaign: camp1 })).error)
  })
  await check('unassigning removes access at once', async () => {
    ok(await m.client.from('campaign_access').delete().eq('campaign_id', camp1).eq('user_id', bv.id))
    assert.ok((await rpc(bv.client, 'campaign_report', { p_campaign: camp1 })).error)
    ok(await m.client.from('campaign_access').insert({ workspace_id: a.ws, campaign_id: camp1, user_id: bv.id }))
  })

  // ---------------- share links
  let token = '', linkId = ''
  await check('a manager creates a link; the token is shown once and only its hash is stored', async () => {
    const r = ok(await rpc(m.client, 'create_share_link', { p_campaign: camp1, p_days: 7, p_label: 'Acme review' })) as { id: string; token: string; expires_at: string }
    token = r.token; linkId = r.id
    assert.ok(token.length >= 40 && /^[A-Za-z0-9_-]+$/.test(token))
    const days = (new Date(r.expires_at).getTime() - Date.now()) / 86_400_000; assert.ok(days > 6.9 && days <= 7.01)
    assert.ok((await m.client.from('share_links').select('token_hash')).error, 'hash column is not readable by browsers')
    const raw = ok(await admin.from('share_links').select('token_hash').eq('id', linkId).single()); assert.notEqual(raw.token_hash, token); assert.ok(!JSON.stringify(raw).includes(token))
  })
  await check('anyone with the link sees the report, without logging in, and views are counted', async () => {
    const r = ok(await rpc(anonC(), 'shared_campaign_report', { p_token: token })) as { totals: { views: number }; link_expires_at: string; campaign: { name: string } }
    assert.equal(Number(r.totals.views), 3500); assert.equal(r.campaign.name, 'Brand One'); assert.ok(r.link_expires_at)
    const txt = JSON.stringify(r); for (const bad of ['INTERNAL-NOTE-XYZ', '123456', 'Secret Two']) assert.ok(!txt.includes(bad))
    const l = ok(await admin.from('share_links').select('view_count, last_viewed_at').eq('id', linkId).single()); assert.equal(l.view_count, 1); assert.ok(l.last_viewed_at)
  })
  await check('a wrong or malformed token gets nothing, and the same answer as a dead one', async () => {
    for (const t of ['x'.repeat(43), 'short', '', token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')]) assert.equal(ok(await rpc(anonC(), 'shared_campaign_report', { p_token: t }).then((r) => ({ data: r.data ?? 'null', error: r.error })) as never), 'null')
  })
  await check('only managers and admins can create, list or revoke links', async () => {
    for (const u of [v, bv, o]) {
      assert.ok((await rpc(u.client, 'create_share_link', { p_campaign: camp1, p_days: 7 })).error)
      assert.ok((await rpc(u.client, 'revoke_share_link', { p_id: linkId })).error)
      assert.equal((await u.client.from('share_links').select('id')).data?.length ?? 0, 0)
    }
    assert.ok((await rpc(anonC(), 'create_share_link', { p_campaign: camp1, p_days: 7 })).error)
    assert.equal(ok(await m.client.from('share_links').select('id').eq('campaign_id', camp1)).length, 1)
  })
  await check('lifetime must be 1 to 90 days', async () => {
    for (const d of [0, 91, -1]) assert.ok((await rpc(m.client, 'create_share_link', { p_campaign: camp1, p_days: d })).error)
  })
  await check('an expired link stops working', async () => {
    const r = ok(await rpc(m.client, 'create_share_link', { p_campaign: camp1, p_days: 1 })) as { id: string; token: string }
    assert.ok(ok(await rpc(anonC(), 'shared_campaign_report', { p_token: r.token })))
    await admin.from('share_links').update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq('id', r.id)
    assert.equal((await rpc(anonC(), 'shared_campaign_report', { p_token: r.token })).data, null)
  })
  await check('revoking a link kills it immediately, and the other link keeps working', async () => {
    const r2 = ok(await rpc(m.client, 'create_share_link', { p_campaign: camp1, p_days: 30 })) as { id: string; token: string }
    ok(await rpc(m.client, 'revoke_share_link', { p_id: linkId }))
    assert.equal((await rpc(anonC(), 'shared_campaign_report', { p_token: token })).data, null)
    assert.ok(ok(await rpc(anonC(), 'shared_campaign_report', { p_token: r2.token })))
  })
  await check('at most 20 active links per campaign', async () => {
    for (let i = 0; i < 25; i++) { const r = await rpc(m.client, 'create_share_link', { p_campaign: camp2, p_days: 1 }); if (r.error) { assert.match(r.error.message, /too many/); return } }
    assert.fail('limit not enforced')
  })
  await check('a link reflects changes live (new views show up) and a deleted campaign kills its links', async () => {
    const r = ok(await rpc(m.client, 'create_share_link', { p_campaign: camp1, p_days: 1 })) as { token: string }
    await admin.from('reels').update({ latest_views: 3000 }).eq('id', r2)
    assert.equal(Number((ok(await rpc(anonC(), 'shared_campaign_report', { p_token: r.token })) as { totals: { views: number } }).totals.views), 4000)
    await admin.from('campaigns').delete().eq('id', camp1)
    assert.equal((await rpc(anonC(), 'shared_campaign_report', { p_token: r.token })).data, null)
  })

  await check('invite function: needs login, Admin only, validates input (no email is sent in these cases)', async () => {
    const call = async (u: { client: SupabaseClient } | null, body: object) => {
      const tok = u ? (await u.client.auth.getSession()).data.session!.access_token : anon!
      const r = await fetch(`${url}/functions/v1/invite-member`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, apikey: anon!, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      return r.status
    }
    assert.equal(await call(null, { workspace_id: a.ws, email: 'x@example.com', role: 'viewer' }), 401)
    assert.equal(await call(m, { workspace_id: a.ws, email: 'x@example.com', role: 'viewer' }), 403, 'manager')
    assert.equal(await call(bv, { workspace_id: a.ws, email: 'x@example.com', role: 'viewer' }), 403, 'brand viewer')
    assert.equal(await call(o, { workspace_id: a.ws, email: 'x@example.com', role: 'viewer' }), 403, 'other workspace admin')
    assert.equal(await call(a, { workspace_id: a.ws, email: 'not-an-email', role: 'viewer' }), 400)
    assert.equal(await call(a, { workspace_id: a.ws, email: 'x@example.com', role: 'owner' }), 400)
  })
  // ---------------- one Admin always remains
  await check('the last Admin cannot be demoted or removed; with a second Admin it can', async () => {
    assert.match((await a.client.from('team_members').update({ role: 'viewer' }).eq('workspace_id', a.ws).eq('user_id', a.id)).error?.message ?? '', /at least one Admin/)
    assert.match((await a.client.from('team_members').delete().eq('workspace_id', a.ws).eq('user_id', a.id)).error?.message ?? '', /at least one Admin/)
    ok(await a.client.from('team_members').update({ role: 'admin' }).eq('workspace_id', a.ws).eq('user_id', m.id).select())
    ok(await a.client.from('team_members').update({ role: 'viewer' }).eq('workspace_id', a.ws).eq('user_id', a.id).select())
  })
  await check('only Admins manage the team; brand viewers and others cannot', async () => {
    assert.equal((await bv.client.from('team_members').update({ role: 'admin' }).eq('workspace_id', a.ws).eq('user_id', bv.id).select()).data?.length ?? 0, 0)
    assert.equal((await o.client.from('team_members').update({ role: 'viewer' }).eq('workspace_id', a.ws).select()).data?.length ?? 0, 0)
  })
  await check('anon cannot call the report functions', async () => {
    assert.ok((await rpc(anonC(), 'campaign_report', { p_campaign: camp2 })).error)
    assert.ok((await rpc(anonC(), 'brand_campaigns')).error)
    assert.ok((await rpc(anonC(), 'user_id_by_email', { p_email: 'a@b.c' })).error)
    assert.ok((await rpc(a.client, 'user_id_by_email', { p_email: 'a@b.c' })).error)
    assert.ok((await rpc(a.client, '_campaign_report', { p_campaign: camp2 })).error)
  })
  await check('creator status: Admins and Managers can set and read it; Viewers and Brand Viewers cannot see or change it', async () => {
    const cid = ok(await admin.from('creators').insert({ workspace_id: a.ws, ig_handle: `stage_${stamp}` }).select('id').single()).id as string
    const set = (c: SupabaseClient) => c.from('creator_stage').upsert({ creator_id: cid, workspace_id: a.ws, stage: 'paused' }, { onConflict: 'creator_id' }).select()
    assert.equal(ok(await set(m.client)).length, 1)
    assert.equal(ok(await m.client.from('creator_stage').select('stage').eq('creator_id', cid)).length, 1)
    for (const who of [a, v, bv, o]) {
      assert.equal((await who.client.from('creator_stage').select('stage').eq('creator_id', cid)).data?.length ?? 0, 0)
      const w = await set(who.client); assert.ok(w.error || (w.data ?? []).length === 0)
    }
    assert.equal(ok(await m.client.from('creator_stage').delete().eq('creator_id', cid).select()).length, 1)
    // a manager can remove a creator that has no payouts; a viewer cannot
    assert.equal((await v.client.from('creators').delete().eq('id', cid).select()).data?.length ?? 0, 0)
    assert.equal(ok(await m.client.from('creators').delete().eq('id', cid).select()).length, 1)
  })
  await check('refresh one campaign: only its creators are queued, with a cooldown; viewers and anon are refused', async () => {
    const inC = ok(await admin.from('creators').insert({ workspace_id: a.ws, ig_handle: `refin_${stamp}`, account_status: 'readable' }).select('id').single()).id as string
    const outC = ok(await admin.from('creators').insert({ workspace_id: a.ws, ig_handle: `refout_${stamp}`, account_status: 'readable' }).select('id').single()).id as string
    const camp = ok(await admin.from('campaigns').insert({ workspace_id: a.ws, name: 'Refresh test', status: 'active' }).select('id').single()).id as string
    ok(await admin.from('campaign_creators').insert({ workspace_id: a.ws, campaign_id: camp, creator_id: inC }).select())
    assert.ok((await rpc(v.client, 'request_refresh_campaign', { p_campaign: camp })).error)
    assert.ok((await rpc(anonC(), 'request_refresh_campaign', { p_campaign: camp })).error)
    const r = await rpc(m.client, 'request_refresh_campaign', { p_campaign: camp })
    assert.ifError(r.error); assert.equal(r.data, 1)
    assert.ok(ok(await admin.from('creators').select('manual_requested_at').eq('id', inC).single()).manual_requested_at)
    assert.equal(ok(await admin.from('creators').select('manual_requested_at').eq('id', outC).single()).manual_requested_at, null)
    assert.match((await rpc(m.client, 'request_refresh_campaign', { p_campaign: camp })).error?.message ?? '', /cooldown/)
  })
} finally {
  await admin.from('workspaces').delete().in('created_by', users)
  for (const id of users) await admin.auth.admin.deleteUser(id)
  await admin.from('access_requests').delete().like('email', `%-${stamp}@example.com`) // remove this run's throwaway approvals
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll brand access checks passed')
process.exitCode = failures ? 1 : 0
