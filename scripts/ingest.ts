// Fetches and stores snapshots for creators. Server-side only (service role + Meta token from .env).
// Usage: npm run ingest                 (all creators, never-fetched first, skips Unreadable)
//        npm run ingest -- handle1 ...  (only these handles)
// Phase 5 replaces this manual runner with the priority queue and cron.
import { createClient } from '@supabase/supabase-js'
import { fetchBusinessDiscovery, shouldSlowDown } from '../shared/meta.ts'
import { ingestCreator } from '../shared/ingest.ts'

const { VITE_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: service, META_ACCESS_TOKEN: token } = process.env
if (!url || !service || !token) throw new Error('Need VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and META_ACCESS_TOKEN in .env / .env.local')

const sb = createClient(url, service, { auth: { persistSession: false } })
const only = process.argv.slice(2).map((h) => h.replace(/^@/, '').toLowerCase())

let q = sb.from('creators').select('id, workspace_id, ig_handle, account_status').order('last_attempt_at', { ascending: true, nullsFirst: true })
if (only.length) q = q.in('ig_handle', only)
else q = q.neq('account_status', 'unreadable')
const { data: creators, error } = await q
if (error) throw new Error(error.message)
if (!creators?.length) { console.log('No creators to fetch. Add some in the app first.'); }

const dash = (v: number | null) => (v === null ? '—' : String(v))
for (const c of creators ?? []) {
  const res = await fetchBusinessDiscovery(c.ig_handle, { token })
  await ingestCreator(sb, c, res)
  if (res.ok) {
    console.log(`ok       @${c.ig_handle}: ${res.reels.length} posts, ${res.pages} page(s), ${res.complete ? 'complete' : 'partial'}, usage ${dash(res.usage.maxPercent)}%${res.partialError ? ` (later page: ${res.partialError.kind})` : ''}`)
    if (shouldSlowDown(res.usage)) { console.log('Usage is at 80% or more. Stopping this run.'); break }
  } else {
    console.log(`${res.kind.padEnd(8)} @${c.ig_handle}: ${res.message}`)
    if (res.kind === 'rate_limited' || res.kind === 'token_error') { console.log('Stopping: fix the token or wait for the limit to reset.'); break }
  }
}
