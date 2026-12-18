// Phase 4 check: campaign totals match a manual sum, plus RLS and integrity for the campaign tables.
// Hosted Supabase only (no Meta calls). Creates throwaway users and workspaces, then deletes them.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import { sumViews } from '../shared/campaign.ts'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: service } = process.env
if (!url || !anon || !service) throw new Error('Need VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY')
const admin = createClient(url, service, { auth: { persistSession: false } })
const stamp = Date.now()
const password = `Pw-${stamp}-${Math.random().toString(36).slice(2)}`
const users: string[] = []

async function makeUser(tag: string) {
  const email = `camp-${tag}-${stamp}@example.com`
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
const stats = async (c: SupabaseClient, id: string) =>
  ok(await c.from('campaign_stats').select('posts, views, creators').eq('campaign_id', id).single())

try {
  const a = await makeUser('a')
  const b = await makeUser('b')
  const v = await makeUser('v') // will be added to A's workspace as viewer
  await admin.from('team_members').insert({ workspace_id: a.ws, user_id: v.id, role: 'viewer' })

  // ---- fixtures (service role plays the ingest job)
  const mkCreator = async (ws: string, handle: string) =>
    ok(await admin.from('creators').insert({ workspace_id: ws, ig_handle: handle }).select('id').single())!.id as string
  const c1 = await mkCreator(a.ws, 'camp_c1')
  const c2 = await mkCreator(a.ws, 'camp_c2')
  const cB = await mkCreator(b.ws, 'camp_cb')

  const mkReel = async (ws: string, creator: string, media: string, views: number | null, extra: Record<string, unknown> = {}) =>
    ok(await admin.from('reels').insert({ workspace_id: ws, creator_id: creator, ig_media_id: media, latest_views: views, posted_at: '2026-12-05T10:00:00Z', ...extra }).select('id').single())!.id as string
  const r1 = await mkReel(a.ws, c1, 'm1', 1000)
  const r2 = await mkReel(a.ws, c1, 'm2', 2500)
  const r3 = await mkReel(a.ws, c1, 'm3', null)                       // views unknown
  const r4 = await mkReel(a.ws, c2, 'm4', 40000)
  const r5 = await mkReel(a.ws, c2, 'm5', 999)                        // not assigned to campaign 1
  const r6 = await mkReel(a.ws, c2, 'm6', 123, { status: 'archived_or_removed', missed_fetches: 2 })
  const rB = await mkReel(b.ws, cB, 'mb', 777)

  // ---- create campaign as the user (RLS path)
  const camp = ok(await a.client.from('campaigns').insert({
    workspace_id: a.ws, name: 'Winter launch', brand_name: 'Acme', brand_instagram: 'acme', status: 'active',
    start_date: '2026-12-01', end_date: '2026-12-31', target_views: 100000, target_posts: 10, created_by: a.id,
  }).select('id').single())!.id as string

  await check('new campaign gets default payout rules (300 / 500 / 300 after 1,000 views, in paise)', async () => {
    const r = ok(await a.client.from('payout_rules').select('*').eq('campaign_id', camp).single())!
    assert.equal(r.model, 'per_format')
    assert.deepEqual([r.reaction_rate_paise, r.talking_head_rate_paise, r.trial_rate_paise, r.trial_threshold_views], [30000, 50000, 30000, 1000])
    assert.deepEqual(r.bonus_tiers, [])
  })

  await check('empty campaign: 0 posts and views null (not 0)', async () => {
    assert.deepEqual(await stats(a.client, camp), { posts: 0, views: null, creators: 0 })
  })

  ok(await a.client.from('campaign_creators').insert([
    { workspace_id: a.ws, campaign_id: camp, creator_id: c1, format: 'reaction', cohort: 'A', pay_rate_paise: 35000 },
    { workspace_id: a.ws, campaign_id: camp, creator_id: c2, format: 'talking_head', cohort: 'B' },
  ]))
  const assigned = [r1, r2, r3, r4, r6]
  ok(await a.client.from('campaign_reels').insert(assigned.map((reel_id) => ({ workspace_id: a.ws, campaign_id: camp, reel_id, source: 'manual' }))))

  await check('TOTALS MATCH A MANUAL SUM: 1,000 + 2,500 + 40,000 + 123 (archived keeps views) = 43,623 over 5 posts', async () => {
    const manual = 1000 + 2500 + 40000 + 123
    const s = await stats(a.client, camp)
    assert.equal(s.views, manual)
    assert.equal(s.posts, 5)
    assert.equal(s.creators, 2)
    // and the same number computed by the UI code path from the raw rows
    const rows = ok(await a.client.from('campaign_reels').select('reels(latest_views)').eq('campaign_id', camp).eq('state', 'assigned')) as unknown as { reels: { latest_views: number | null } }[]
    assert.equal(sumViews(rows.map((x) => x.reels)), manual)
  })
  await check('unassigned reel (999 views) is not counted', async () => {
    assert.notEqual((await stats(a.client, camp)).views, 43623 + 999)
  })
  await check('removing a reel (excluded) lowers the totals; re-adding restores them', async () => {
    ok(await a.client.from('campaign_reels').update({ state: 'excluded' }).eq('campaign_id', camp).eq('reel_id', r4))
    assert.deepEqual(await stats(a.client, camp), { posts: 4, views: 3623, creators: 2 })
    ok(await a.client.from('campaign_reels').update({ state: 'assigned' }).eq('campaign_id', camp).eq('reel_id', r4))
    assert.equal((await stats(a.client, camp)).views, 43623)
  })
  await check('totals follow new snapshots: ingest updates a reel and the total moves by exactly that amount', async () => {
    ok(await admin.from('reels').update({ latest_views: 3000 }).eq('id', r2)) // 2,500 -> 3,000
    assert.equal((await stats(a.client, camp)).views, 43623 + 500)
  })
  await check('a second campaign only counts its own reels', async () => {
    const c2id = ok(await a.client.from('campaigns').insert({ workspace_id: a.ws, name: 'Other', created_by: a.id }).select('id').single())!.id as string
    ok(await a.client.from('campaign_reels').insert({ workspace_id: a.ws, campaign_id: c2id, reel_id: r5 }))
    assert.deepEqual(await stats(a.client, c2id), { posts: 1, views: 999, creators: 0 })
    assert.equal((await stats(a.client, camp)).views, 43623 + 500)
  })

  // ---- integrity
  await check('cannot link a campaign to a reel from another workspace (composite FK)', async () => {
    const x = await a.client.from('campaign_reels').insert({ workspace_id: a.ws, campaign_id: camp, reel_id: rB })
    assert.ok(x.error, 'cross-workspace reel link should fail')
    const y = await a.client.from('campaign_creators').insert({ workspace_id: a.ws, campaign_id: camp, creator_id: cB })
    assert.ok(y.error, 'cross-workspace creator link should fail')
  })
  await check('end date before start date is rejected', async () => {
    const x = await a.client.from('campaigns').insert({ workspace_id: a.ws, name: 'bad', start_date: '2026-12-10', end_date: '2026-12-01' })
    assert.ok(x.error)
  })
  await check('invalid brand handle is rejected by the database', async () => {
    const x = await a.client.from('campaigns').insert({ workspace_id: a.ws, name: 'bad', brand_instagram: 'has space' })
    assert.ok(x.error)
  })
  await check('negative money is rejected by the database', async () => {
    const x = await a.client.from('payout_rules').update({ reaction_rate_paise: -1 }).eq('campaign_id', camp)
    assert.ok(x.error)
  })

  // ---- RLS
  const tables = ['campaigns', 'payout_rules', 'campaign_creators', 'campaign_reels', 'campaign_stats']
  await check('other workspace cannot read any campaign table or the totals view', async () => {
    for (const t of tables) {
      const { data } = await b.client.from(t).select('workspace_id').eq('workspace_id', a.ws)
      assert.equal(data?.length ?? 0, 0, t)
    }
  })
  await check('other workspace cannot write into A\'s campaign', async () => {
    const x = await b.client.from('campaign_reels').insert({ workspace_id: a.ws, campaign_id: camp, reel_id: r5 })
    assert.ok(x.error)
    const y = await b.client.from('campaigns').update({ name: 'hacked' }).eq('id', camp).select()
    assert.equal(y.data?.length ?? 0, 0)
    const z = await b.client.from('campaigns').delete().eq('id', camp).select()
    assert.equal(z.data?.length ?? 0, 0)
  })
  await check('viewer reads campaigns and totals but cannot create, edit or assign', async () => {
    assert.equal((await stats(v.client, camp)).views, 43623 + 500)
    assert.ok((await v.client.from('campaigns').insert({ workspace_id: a.ws, name: 'v' })).error)
    assert.equal((await v.client.from('campaigns').update({ name: 'v' }).eq('id', camp).select()).data?.length ?? 0, 0)
    assert.ok((await v.client.from('campaign_reels').insert({ workspace_id: a.ws, campaign_id: camp, reel_id: r5 })).error)
    assert.equal((await v.client.from('payout_rules').update({ reaction_rate_paise: 1 }).eq('campaign_id', camp).select()).data?.length ?? 0, 0)
  })
  await check('brand_viewer sees no campaign data yet (phase 9 adds assigned-campaign access)', async () => {
    await admin.from('team_members').update({ role: 'brand_viewer' }).eq('workspace_id', a.ws).eq('user_id', v.id)
    for (const t of tables) {
      const { data } = await v.client.from(t).select('workspace_id').eq('workspace_id', a.ws)
      assert.equal(data?.length ?? 0, 0, t)
    }
  })
  await check('anonymous client sees nothing', async () => {
    const anonC = createClient(url!, anon!, { auth: { persistSession: false } })
    for (const t of tables) assert.equal((await anonC.from(t).select('*')).data?.length ?? 0, 0, t)
  })
  await check('deleting a campaign removes its rules and links, but not creators or reels', async () => {
    ok(await a.client.from('campaigns').delete().eq('id', camp))
    assert.equal(ok(await admin.from('payout_rules').select('campaign_id').eq('campaign_id', camp))!.length, 0)
    assert.equal(ok(await admin.from('campaign_reels').select('reel_id').eq('campaign_id', camp))!.length, 0)
    assert.equal(ok(await admin.from('reels').select('id').eq('workspace_id', a.ws))!.length, 6)
  })
} finally {
  await admin.from('workspaces').delete().in('created_by', users)
  for (const id of users) await admin.auth.admin.deleteUser(id)
  await admin.from('access_requests').delete().like('email', `%-${stamp}@example.com`) // remove this run's throwaway approvals
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll campaign checks passed')
process.exitCode = failures ? 1 : 0
