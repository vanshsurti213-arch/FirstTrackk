// Phase 3 check: two runs give two snapshots and no duplicate reels. Hits real Meta + hosted Supabase.
// Uses a throwaway user/workspace and deletes it afterwards. About 5 Meta calls.
import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import { fetchBusinessDiscovery } from '../shared/meta.ts'
import { ingestCreator } from '../shared/ingest.ts'

const { VITE_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: service, META_ACCESS_TOKEN: token } = process.env
if (!url || !service || !token) throw new Error('Need VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, META_ACCESS_TOKEN')
const sb = createClient(url, service, { auth: { persistSession: false } })
const HANDLE = process.argv[2] ?? 'studyingwmanu'

let failures = 0
async function check(name: string, fn: () => Promise<void>) {
  try { await fn(); console.log(`PASS  ${name}`) } catch (e) { failures++; console.error(`FAIL  ${name}\n      ${(e as Error).message}`) }
}
const count = async (table: string, col: string, val: string) => {
  const { count, error } = await sb.from(table).select('*', { count: 'exact', head: true }).eq(col, val)
  if (error) throw error
  return count ?? 0
}

const email = `ingest-${Date.now()}@example.com`
await sb.from('access_requests').upsert({ email, status: 'approved' }, { onConflict: 'email' })
const { data: u, error: ue } = await sb.auth.admin.createUser({ email, password: `Pw-${Date.now()}-x`, email_confirm: true })
if (ue || !u.user) throw ue ?? new Error('no user')
const { data: mem } = await sb.from('team_members').select('workspace_id').eq('user_id', u.user.id).single()
const ws = mem!.workspace_id as string

try {
  const { data: c, error } = await sb.from('creators').insert({ workspace_id: ws, ig_handle: HANDLE.toLowerCase() }).select('id, workspace_id, ig_handle').single()
  if (error) throw error
  const creator = c!

  // A reel that will never appear in Meta's response, to exercise the 2-miss archive rule.
  const recent = new Date(Date.now() - 86_400_000).toISOString()
  const { data: fake } = await sb.from('reels').insert({ workspace_id: ws, creator_id: creator.id, ig_media_id: 'fake_missing_reel', posted_at: recent, latest_views: 777 }).select('id').single()

  const run1 = await fetchBusinessDiscovery(HANDLE, { token })
  assert.ok(run1.ok, run1.ok ? '' : `run 1 failed: ${run1.kind} ${run1.message}`)
  await ingestCreator(sb, creator, run1)
  const reelsAfter1 = await count('reels', 'creator_id', creator.id)

  await check('pagination fetched more than one page of posts', async () => {
    assert.ok(run1.ok && run1.pages >= 2 && run1.reels.length > 50, `pages=${run1.ok ? run1.pages : '?'} posts=${run1.ok ? run1.reels.length : '?'}`)
  })
  await check('after run 1: 1 creator snapshot, every reel has 1 snapshot', async () => {
    assert.equal(await count('creator_snapshots', 'creator_id', creator.id), 1)
    assert.equal(await count('reel_snapshots', 'workspace_id', ws), run1.ok ? run1.reels.length : -1)
  })
  await check('fake missing reel after 1 miss: still active, 1 miss', async () => {
    const { data } = await sb.from('reels').select('status, missed_fetches').eq('id', fake!.id).single()
    assert.deepEqual(data, { status: 'active', missed_fetches: 1 })
  })

  // Tag a reel as a user would, to prove a re-fetch does not wipe tags.
  const { data: anyReel } = await sb.from('reels').select('id').eq('creator_id', creator.id).neq('ig_media_id', 'fake_missing_reel').limit(1).single()
  await sb.from('reels').update({ format: 'reaction', is_trial: true }).eq('id', anyReel!.id)

  const run2 = await fetchBusinessDiscovery(HANDLE, { token })
  assert.ok(run2.ok, run2.ok ? '' : `run 2 failed: ${run2.kind} ${run2.message}`)
  await ingestCreator(sb, creator, run2)

  await check('after run 2: 2 creator snapshots, every reel has 2 snapshots', async () => {
    assert.equal(await count('creator_snapshots', 'creator_id', creator.id), 2)
    const real = run2.ok ? run2.reels.length : -1
    assert.equal(await count('reel_snapshots', 'workspace_id', ws), real * 2)
  })
  await check('no duplicate reels after 2 runs', async () => {
    const { data } = await sb.from('reels').select('ig_media_id').eq('workspace_id', ws)
    const ids = (data ?? []).map((r) => r.ig_media_id)
    assert.equal(new Set(ids).size, ids.length)
    assert.equal(ids.length, reelsAfter1)
  })
  await check('fake missing reel archived after 2 misses, last views kept', async () => {
    const { data } = await sb.from('reels').select('status, missed_fetches, latest_views').eq('id', fake!.id).single()
    assert.deepEqual(data, { status: 'archived_or_removed', missed_fetches: 2, latest_views: 777 })
  })
  await check('user tags survive a re-fetch', async () => {
    const { data } = await sb.from('reels').select('format, is_trial').eq('id', anyReel!.id).single()
    assert.deepEqual(data, { format: 'reaction', is_trial: true })
  })
  await check('a rate-limit failure does NOT mark the creator Unreadable', async () => {
    await ingestCreator(sb, creator, { ok: false, kind: 'rate_limited', message: 'simulated', metaCode: 4, metaSubcode: null, retryAfterSec: 600, usage: { maxPercent: 99, raw: {} } })
    await ingestCreator(sb, creator, { ok: false, kind: 'token_error', message: 'simulated', metaCode: 190, metaSubcode: null, retryAfterSec: null, usage: { maxPercent: null, raw: {} } })
    const { data } = await sb.from('creators').select('account_status, last_fetch_status').eq('id', creator.id).single()
    assert.deepEqual(data, { account_status: 'readable', last_fetch_status: 'token_error' })
  })
  await check('an unreadable account IS marked Unreadable (real Meta call)', async () => {
    const { data: bad } = await sb.from('creators').insert({ workspace_id: ws, ig_handle: 'zz9qx_nonexist_44' }).select('id, workspace_id, ig_handle').single()
    const res = await fetchBusinessDiscovery(bad!.ig_handle, { token })
    await ingestCreator(sb, bad!, res)
    const { data } = await sb.from('creators').select('account_status').eq('id', bad!.id).single()
    assert.equal(data?.account_status, 'unreadable')
  })
  await check('snapshots are append-only (update and delete are rejected)', async () => {
    const { data: s } = await sb.from('reel_snapshots').select('id').eq('workspace_id', ws).limit(1).single()
    const upd = await sb.from('reel_snapshots').update({ view_count: 1 }).eq('id', s!.id)
    assert.ok(upd.error, 'update should fail')
    const del = await sb.from('reel_snapshots').delete().eq('id', s!.id)
    assert.ok(del.error, 'delete should fail')
    const cs = await sb.from('creator_snapshots').delete().eq('creator_id', creator.id)
    assert.ok(cs.error, 'creator snapshot delete should fail')
  })
} finally {
  // Workspace delete cascades to everything, including snapshots (cascade deletes are allowed).
  const del = await sb.from('workspaces').delete().eq('id', ws)
  if (del.error) console.error('cleanup of workspace failed:', del.error.message)
  await sb.auth.admin.deleteUser(u.user.id)
await sb.from("access_requests").delete().eq("email", email)
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll ingest checks passed')
process.exitCode = failures ? 1 : 0
