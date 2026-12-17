// One-off check: can Meta tell us whether a reel is on the profile grid? Tries the documented field
// `is_shared_to_feed` through Business Discovery and prints what came back. The token is never printed.
import { DEFAULT_IG_BUSINESS_ID, GRAPH_VERSION } from '../shared/meta'

const token = process.env.META_ACCESS_TOKEN
const handle = (process.argv[2] ?? '').replace(/^@/, '')
if (!token) throw new Error('META_ACCESS_TOKEN is missing in .env')
if (!handle) throw new Error('Usage: npm run probe:grid -- <handle>')

for (const extra of ['', ',is_shared_to_feed']) {
  const fields = `business_discovery.username(${handle}){username,media_count,media.limit(10){id,media_product_type,timestamp,view_count${extra}}}`
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${DEFAULT_IG_BUSINESS_ID}?fields=${encodeURIComponent(fields)}`, { headers: { Authorization: `Bearer ${token}` } })
  const body = (await res.json()) as { error?: { message?: string; code?: number }; business_discovery?: { media_count?: number; media?: { data?: Record<string, unknown>[] } } }
  const label = extra ? 'with is_shared_to_feed' : 'baseline'
  if (body.error) { console.log(`${label}: Meta error ${body.error.code}: ${String(body.error.message).replaceAll(token, '[token]')}`); continue }
  const media = body.business_discovery?.media?.data ?? []
  console.log(`${label}: ok, ${media.length} posts returned (profile says media_count=${body.business_discovery?.media_count})`)
  if (extra) console.log('  is_shared_to_feed values:', JSON.stringify(media.map((m) => m.is_shared_to_feed ?? null)))
}
