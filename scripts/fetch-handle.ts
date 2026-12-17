// Phase 2: fetch one handle via Business Discovery and print a table to compare with the Instagram grid.
// Usage: npm run fetch -- <handle>
// Reads META_ACCESS_TOKEN from .env. Prints no secrets.
import { fetchBusinessDiscovery, shouldSlowDown } from '../shared/meta.ts'

const handle = process.argv[2] ?? 'studyingwmanu'
const token = process.env.META_ACCESS_TOKEN
if (!token) throw new Error('META_ACCESS_TOKEN is empty. Put it in .env (never in chat).')

const dash = (v: number | string | null) => (v === null ? '—' : String(v))
const ist = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '—'

const res = await fetchBusinessDiscovery(handle, { token })

if (!res.ok) {
  console.error(`FAILED: ${res.kind}`)
  console.error(`  message: ${res.message}`)
  console.error(`  meta code: ${dash(res.metaCode)}  subcode: ${dash(res.metaSubcode)}`)
  if (res.retryAfterSec) console.error(`  retry after: ${res.retryAfterSec}s`)
  console.error(`  usage: ${dash(res.usage.maxPercent)}%`)
  if (res.kind === 'unreadable') console.error('  This account would be marked Unreadable.')
  else console.error('  NOT marked Unreadable (only code 110-style account errors are).')
  process.exitCode = 2
} else {

console.log(`@${res.profile.username}  followers ${dash(res.profile.followersCount)}  media ${dash(res.profile.mediaCount)}`)
console.log(`fetched ${res.reels.length} posts; usage ${dash(res.usage.maxPercent)}%${shouldSlowDown(res.usage) ? ' (SLOW DOWN)' : ''}`)
console.log(`fields returned with values: ${res.rawFieldsSeen.join(', ')}\n`)
console.table(
  res.reels.map((r) => ({
    posted_IST: ist(r.postedAt),
    type: dash(r.productType ?? r.mediaType),
    views: dash(r.viewCount),
    likes: dash(r.likeCount),
    comments: dash(r.commentsCount),
    id: r.igMediaId,
  })),
)
const expected = ['media_product_type', 'view_count', 'like_count', 'comments_count', 'timestamp', 'permalink']
const missing = expected.filter((f) => !res.rawFieldsSeen.includes(f))
if (missing.length) console.log(`\nNOTE: these fields came back empty on every post: ${missing.join(', ')}`)
}
