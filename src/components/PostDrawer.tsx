import { ExternalLink } from 'lucide-react'
import { Drawer } from './Drawer'
import { LineSeries } from './charts'
import { ViewBadge } from './Badges'
import { useReelHistory, type ReelMetric } from '@/hooks/useMetrics'
import { formatIST, num, rate, signed } from '@/lib/format'

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-line p-3"><p className="text-xl font-extrabold tabular-nums">{value}</p><p className="text-xs text-muted">{label}</p></div>
}

/** One post: its numbers, and how its views grew between our snapshots. */
export function PostDrawer({ post, onClose }: { post: ReelMetric | null; onClose: () => void }) {
  const history = useReelHistory(post?.id ?? null)
  const pts = (history.data ?? []).filter((h) => h.views !== null)
  const eng = post && post.latest_views ? (((post.latest_likes ?? 0) + (post.latest_comments ?? 0)) / post.latest_views) * 100 : null
  return (
    <Drawer open={Boolean(post)} onClose={onClose} title="Post" wide>
      {post && (
        <div className="space-y-4">
          <div>
            <p className="text-sm text-muted">@{post.ig_handle} · {formatIST(post.posted_at)}</p>
            <p className="mt-1 whitespace-pre-line break-words text-sm">{post.caption || '—'}</p>
            {post.permalink && <a href={post.permalink} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">Open on Instagram <ExternalLink size={14} /></a>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Views" value={num(post.latest_views)} />
            <Stat label="Likes" value={num(post.latest_likes)} />
            <Stat label="Comments" value={num(post.latest_comments)} />
            <Stat label="Engagement" value={eng === null ? '—' : `${rate(Math.round(eng * 100) / 100)}%`} />
            <Stat label="Gained, 24h" value={signed(post.delta_24h)} />
            <Stat label="Views per hour" value={rate(post.views_per_hour)} />
          </div>
          <div className="flex items-center gap-2 text-sm"><ViewBadge views={post.latest_views} />
            <span className="text-muted">{post.format === 'reaction' ? 'Reaction' : post.format === 'talking_head' ? 'Talking Head' : 'Format not tagged'} · {post.is_trial === true ? 'Trial' : post.is_trial === false ? 'On grid' : 'Grid/trial not tagged'}</span></div>
          <div>
            <h3 className="font-bold">Views over time</h3>
            <p className="text-xs text-muted">Each point is one refresh. Instagram gives no history before we started tracking.</p>
            <div className="mt-2 h-48">
              {history.isLoading ? <div className="h-full animate-pulse rounded-xl bg-line/60" />
                : pts.length === 0 ? <p className="flex h-full items-center justify-center text-sm text-muted">No snapshots yet.</p>
                : <LineSeries data={pts} xKey="fetched_at" yKey="views" label="Views" />}
            </div>
          </div>
        </div>
      )}
    </Drawer>
  )
}
