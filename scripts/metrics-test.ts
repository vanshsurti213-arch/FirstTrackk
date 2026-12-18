// Phase 6 check: figures shown in the app match the database, computed independently by hand here.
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
  const email = `metrics-${tag}-${stamp}@example.com`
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

const T = Date.now()
const H = 3_600_000
const at = (hoursAgo: number) => new Date(T - hoursAgo * H).toISOString()
const ist = (d: Date | string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(d))
const dayEnd = (day: string) => new Date(`${day}T00:00:00+05:30`).getTime() + 24 * H

interface Snap { h: number; v: number | null } // hours ago, views
const fixtures: Record<string, { creator: string; postedHoursAgo: number; trial: boolean | null; format: 'reaction' | 'talking_head' | null; snaps: Snap[] }> = {
  A: { creator: 'c1', postedHoursAgo: 72, trial: false, format: 'reaction', snaps: [{ h: 49, v: 100 }, { h: 25, v: 200 }, { h: 1, v: 500 }, { h: 0, v: 600 }] },
  B: { creator: 'c1', postedHoursAgo: 0.5, trial: null, format: null, snaps: [{ h: 0, v: 40 }] },
  C: { creator: 'c1', postedHoursAgo: 48, trial: true, format: 'talking_head', snaps: [{ h: 2, v: 975 }, { h: 0, v: 999 }] },
  D: { creator: 'c2', postedHoursAgo: 100, trial: false, format: 'reaction', snaps: [{ h: 3, v: null }, { h: 0, v: null }] },
  E: { creator: 'c2', postedHoursAgo: 400, trial: false, format: 'talking_head', snaps: [{ h: 168, v: 1000 }, { h: 1, v: 4900 }, { h: 0, v: 5000 }] },
}

try {
  const a = await makeUser('a')
  const b = await makeUser('b')
  const v = await makeUser('v')
  await admin.from('team_members').insert({ workspace_id: a.ws, user_id: v.id, role: 'viewer' })

  const cid: Record<string, string> = {}
  for (const h of ['c1', 'c2']) cid[h] = ok(await admin.from('creators').insert({ workspace_id: a.ws, ig_handle: `m_${h}`, account_status: 'readable', followers_count: 100 }).select('id').single()).id as string
  const rid: Record<string, string> = {}
  for (const [k, f] of Object.entries(fixtures)) {
    const latest = [...f.snaps].sort((x, y) => x.h - y.h)[0].v
    rid[k] = ok(await admin.from('reels').insert({
      workspace_id: a.ws, creator_id: cid[f.creator], ig_media_id: `m_${k}`, posted_at: at(f.postedHoursAgo), latest_views: latest,
      format: f.format, is_trial: f.trial, caption: `post ${k}`,
    }).select('id').single()).id as string
    ok(await admin.from('reel_snapshots').insert(f.snaps.map((s) => ({ workspace_id: a.ws, reel_id: rid[k], fetched_at: at(s.h), view_count: s.v }))))
  }
  // c1's three posts are in a campaign: the first two by date (A, C) are its warm-up posts. c2 is in no campaign.
  const camp = ok(await admin.from('campaigns').insert({ workspace_id: a.ws, name: 'M', status: 'active' }).select('id').single()).id as string
  ok(await admin.from('campaign_reels').insert(['A', 'B', 'C'].map((k) => ({ workspace_id: a.ws, campaign_id: camp, reel_id: rid[k], state: 'assigned' }))))
  // another workspace with its own data, to prove nothing leaks
  const cB = ok(await admin.from('creators').insert({ workspace_id: b.ws, ig_handle: 'm_other' }).select('id').single()).id as string
  const rB = ok(await admin.from('reels').insert({ workspace_id: b.ws, creator_id: cB, ig_media_id: 'm_other_1', posted_at: at(1), latest_views: 77777 }).select('id').single()).id as string
  await admin.from('reel_snapshots').insert({ workspace_id: b.ws, reel_id: rB, fetched_at: at(0), view_count: 77777 })

  // ---------------- per-post metrics
  const metrics = Object.fromEntries(ok(await a.client.from('reel_metrics').select('*').eq('workspace_id', a.ws)).map((r) => [r.ig_media_id, r]))
  await check('views/hour = change between the last two snapshots / hours between them (A: 600-500 in 1h = 100)', async () => {
    assert.equal(Number(metrics.m_A.views_per_hour), 100)
    assert.equal(Number(metrics.m_C.views_per_hour), 12) // (999-975)/2h
    assert.equal(Number(metrics.m_E.views_per_hour), 100) // (5000-4900)/1h
  })
  await check('warm-up flag: the first 2 posts of a creator in a campaign (A, C), not the third (B), not posts outside a campaign', async () => {
    assert.equal(metrics.m_A.warmup, true); assert.equal(metrics.m_C.warmup, true)
    assert.equal(metrics.m_B.warmup, false); assert.equal(metrics.m_E.warmup, false)
    assert.equal(Number(metrics.m_A.warmup_threshold), 1000); assert.equal(metrics.m_B.warmup_threshold, null)
  })
  await check('views/hour is null (shown as dash) with one snapshot or unknown views', async () => {
    assert.equal(metrics.m_B.views_per_hour, null)
    assert.equal(metrics.m_D.views_per_hour, null)
  })
  await check('24h delta = latest minus the snapshot nearest 24h before it (A: 600 - 200 = 400)', async () => {
    assert.equal(Number(metrics.m_A.delta_24h), 400)
  })
  await check('24h delta is null when no snapshot is near 24h (B one snapshot, C nearest is 22h away, E has none)', async () => {
    assert.equal(metrics.m_B.delta_24h, null); assert.equal(metrics.m_C.delta_24h, null); assert.equal(metrics.m_E.delta_24h, null)
  })
  await check('7 day delta uses the snapshot nearest 7 days before (E: 5000 - 1000 = 4000), null otherwise', async () => {
    assert.equal(Number(metrics.m_E.delta_7d), 4000)
    assert.equal(metrics.m_A.delta_7d, null)
  })
  await check('missing views stay null, never 0', async () => {
    assert.equal(metrics.m_D.latest_views, null); assert.equal(metrics.m_D.delta_24h, null)
  })

  // ---------------- creator stats
  const stats = Object.fromEntries(ok(await a.client.from('creator_stats').select('*').eq('workspace_id', a.ws)).map((r) => [r.ig_handle, r]))
  await check('creator c1: posts 3, total 1,639 (600+40+999), average 546, best 999, last post = newest', async () => {
    const s = stats.m_c1
    assert.equal(Number(s.posts), 3)
    assert.equal(Number(s.total_views), 600 + 40 + 999)
    assert.equal(Number(s.avg_views), Math.round((600 + 40 + 999) / 3))
    assert.equal(Number(s.best_views), 999)
    assert.equal(new Date(s.last_post_at).getTime(), new Date(at(0.5)).getTime())
    assert.equal(Number(s.views_24h), 400)
    assert.equal(s.trial_pending, true) // C and A are warm-up posts under 1,000 views
  })
  await check('creator c2: unknown views are skipped (total 5,000 from E only), growth 7d 4,000, not trial pending', async () => {
    const s = stats.m_c2
    assert.equal(Number(s.posts), 2); assert.equal(Number(s.total_views), 5000); assert.equal(Number(s.avg_views), 5000)
    assert.equal(Number(s.views_7d), 4000); assert.equal(s.trial_pending, false)
  })
  await check('a creator with no posts shows null totals, not 0', async () => {
    const e = ok(await admin.from('creators').insert({ workspace_id: a.ws, ig_handle: 'm_empty' }).select('id').single())
    const s = ok(await a.client.from('creator_stats').select('posts, total_views, avg_views, best_views, last_post_at').eq('creator_id', e.id).single())
    assert.equal(Number(s.posts), 0); assert.equal(s.total_views, null); assert.equal(s.avg_views, null); assert.equal(s.last_post_at, null)
  })

  // ---------------- dashboard overview
  await check('dashboard totals match a manual sum', async () => {
    const o = ok(await a.client.rpc('workspace_overview', { p_ws: a.ws })) as Record<string, number | null>
    const latest = Object.values(fixtures).map((f) => [...f.snaps].sort((x, y) => x.h - y.h)[0].v)
    assert.equal(Number(o.posts), 5); assert.equal(Number(o.creators), 3)
    assert.equal(Number(o.views), latest.reduce<number>((s, x) => s + (x ?? 0), 0)) // 600+40+999+5000
    assert.equal(Number(o.views_24h), 400); assert.equal(Number(o.views_7d), 4000)
    assert.equal(Number(o.trial_pending), 2) // warm-up posts A (600) and C (999); B is the third post, not warm-up
    assert.equal(Number(o.needs_review), 1) // only B has no format
    const today = ist(new Date())
    const expected = new Set(Object.values(fixtures).filter((f) => ist(at(f.postedHoursAgo)) === today).map((f) => f.creator)).size
    assert.equal(Number(o.active_creators_today), expected)
  })

  // ---------------- charts
  const days = [ist(at(48)), ist(at(24)), ist(new Date())]
  await check('views over time = sum of each reel\'s last snapshot before the end of that IST day', async () => {
    const rows = ok(await a.client.rpc('views_over_time', { p_ws: a.ws, p_from: days[0], p_to: days[2] })) as { day: string; views: number | null }[]
    for (const d of new Set(days)) {
      const end = dayEnd(d)
      let sum: number | null = null
      for (const f of Object.values(fixtures)) {
        const prior = f.snaps.filter((s) => T - s.h * H < end && s.v !== null).sort((x, y) => x.h - y.h)
        const lastBefore = f.snaps.filter((s) => T - s.h * H < end).sort((x, y) => x.h - y.h)[0]
        if (lastBefore && lastBefore.v !== null) sum = (sum ?? 0) + lastBefore.v
        void prior
      }
      const got = rows.find((r) => r.day === d)
      assert.equal(got?.views === null || got?.views === undefined ? null : Number(got.views), sum, `day ${d}`)
    }
  })
  await check('posts per day counts posts by IST date, zero-filled', async () => {
    const rows = ok(await a.client.rpc('posts_per_day', { p_ws: a.ws, p_from: ist(at(24 * 20)), p_to: ist(new Date()) })) as { day: string; posts: number }[]
    const expected = new Map<string, number>()
    for (const f of Object.values(fixtures)) { const d = ist(at(f.postedHoursAgo)); expected.set(d, (expected.get(d) ?? 0) + 1) }
    for (const r of rows) assert.equal(Number(r.posts), expected.get(r.day) ?? 0, `day ${r.day}`)
    assert.ok(rows.length >= 20)
  })

  // ---------------- access
  await check('another workspace sees none of these figures, and gets only its own', async () => {
    const o = ok(await b.client.rpc('workspace_overview', { p_ws: a.ws })) as Record<string, number | null>
    assert.equal(Number(o.posts), 0); assert.equal(o.views, null)
    assert.equal((await b.client.from('reel_metrics').select('id').eq('workspace_id', a.ws)).data?.length ?? 0, 0)
    assert.equal((await b.client.from('creator_stats').select('creator_id').eq('workspace_id', a.ws)).data?.length ?? 0, 0)
    const own = ok(await b.client.rpc('workspace_overview', { p_ws: b.ws })) as Record<string, number | null>
    assert.equal(Number(own.views), 77777)
  })
  await check('viewer can read the figures; brand_viewer sees nothing yet; anon cannot call the functions', async () => {
    assert.equal(Number((ok(await v.client.rpc('workspace_overview', { p_ws: a.ws })) as Record<string, number>).posts), 5)
    await admin.from('team_members').update({ role: 'brand_viewer' }).eq('workspace_id', a.ws).eq('user_id', v.id)
    assert.equal(Number((ok(await v.client.rpc('workspace_overview', { p_ws: a.ws })) as Record<string, number>).posts), 0)
    const anonC = createClient(url!, anon!, { auth: { persistSession: false } })
    assert.ok((await anonC.rpc('workspace_overview', { p_ws: a.ws })).error)
    assert.equal((await anonC.from('reel_metrics').select('id')).data?.length ?? 0, 0)
  })
} finally {
  await admin.from('workspaces').delete().in('created_by', users)
  for (const id of users) await admin.auth.admin.deleteUser(id)
  await admin.from('access_requests').delete().like('email', `%-${stamp}@example.com`) // remove this run's throwaway approvals
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll metrics checks passed')
process.exitCode = failures ? 1 : 0
