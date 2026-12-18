import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PostingCalendar } from '@/components/PostingCalendar'
import { ViewBadge } from '@/components/Badges'
import { formatIST, istDay, num } from '@/lib/format'
import type { CampaignReel } from '@/hooks/useCampaignData'

/** One creator's dashboard inside a campaign: only the posts assigned to this campaign count. */
export function CreatorCampaignPanel({ handle, creatorId, posts, onClose }: { handle: string; creatorId: string; posts: CampaignReel[]; onClose: () => void }) {
  const sorted = [...posts].sort((a, b) => (b.posted_at ?? '').localeCompare(a.posted_at ?? ''))
  const withViews = sorted.filter((p) => p.latest_views !== null)
  const total = withViews.length ? withViews.reduce((s, p) => s + (p.latest_views ?? 0), 0) : null
  const avg = total !== null ? Math.round(total / withViews.length) : null
  const stats: [string, string][] = [
    ['Posts in campaign', num(posts.length)], ['Total views', num(total)], ['Avg views', num(avg)], ['Last post', formatIST(sorted[0]?.posted_at)],
  ]
  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-lg font-bold">@{handle} in this campaign</h3>
        <Button asChild variant="outline" size="sm"><Link to={`/app/creators/${creatorId}`}>Full profile</Link></Button>
        <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map(([k, v]) => <div key={k} className="rounded-xl border border-line p-3"><p className="text-xs uppercase text-muted">{k}</p><p className="font-extrabold tabular-nums">{v}</p></div>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
        <div><h4 className="mb-2 text-sm font-bold">Posting calendar</h4><PostingCalendar postedDays={posts.map((p) => (p.posted_at ? istDay(p.posted_at) : ''))} /></div>
        <div className="min-w-0 overflow-x-auto">
          <h4 className="mb-2 text-sm font-bold">Posts</h4>
          {sorted.length === 0 ? <p className="text-sm text-muted">No posts assigned to this campaign yet. Assign them on the Posts tab.</p> : (
            <table className="w-full min-w-[420px] text-sm">
              <thead className="text-left text-xs uppercase text-muted"><tr><th className="py-2 pr-3">Posted (IST)</th><th className="py-2 pr-3">Post</th><th className="py-2 text-right">Views</th></tr></thead>
              <tbody>
                {sorted.map((p) => (
                  <tr key={p.id} className="border-t border-line/60">
                    <td className="whitespace-nowrap py-2 pr-3">{formatIST(p.posted_at)}</td>
                    <td className="max-w-[16rem] truncate py-2 pr-3">{p.permalink ? <a className="text-brand hover:underline" href={p.permalink} target="_blank" rel="noreferrer">{p.caption?.slice(0, 60) || 'Open'}</a> : p.caption?.slice(0, 60) || '—'}</td>
                    <td className="py-2 text-right tabular-nums">{num(p.latest_views)} <ViewBadge views={p.latest_views} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Card>
  )
}
