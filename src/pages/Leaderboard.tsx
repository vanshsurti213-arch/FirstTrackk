import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/card'
import { ViewBadge } from '@/components/Badges'
import { useCreatorStats, useReels } from '@/hooks/useMetrics'
import { num, rate, signed } from '@/lib/format'
import { consistencyPct } from '../../shared/metrics'

const th = 'p-3 text-xs uppercase tracking-wide text-muted'

function Reels({ title, sort }: { title: string; sort: 'latest_views' | 'views_per_hour' | 'latest_likes' | 'latest_comments' }) {
  const { data, isLoading } = useReels({ status: 'active' }, 0, sort, 10)
  return (
    <Card className="p-4">
      <h3 className="mb-2 font-bold">{title}</h3>
      {isLoading && <div className="h-24 animate-pulse rounded-xl bg-line/60" />}
      {data && data.rows.length === 0 && <p className="text-sm text-muted">No posts yet.</p>}
      <ol className="space-y-1.5 text-sm">
        {data?.rows.map((r, i) => (
          <li key={r.id} className="flex items-center gap-2">
            <span className="w-5 text-muted">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate">@{r.ig_handle} <span className="text-muted">{r.caption?.slice(0, 40)}</span></span>
            <b className="tabular-nums">{sort === 'views_per_hour' ? rate(r.views_per_hour) : num(r[sort])}</b>
            {sort === 'latest_views' && <ViewBadge views={r.latest_views} />}
          </li>
        ))}
      </ol>
    </Card>
  )
}

export default function Leaderboard() {
  const { data, isLoading, error } = useCreatorStats()
  const rows = [...(data ?? [])].sort((a, b) => (b.total_views ?? -1) - (a.total_views ?? -1))
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Leaderboard</h1>
      {error && <p role="alert" className="text-danger">Could not load: {(error as Error).message}</p>}
      <Card className="overflow-x-auto">
        <h3 className="p-4 pb-0 font-bold">Creators</h3>
        {isLoading ? <div className="m-4 h-24 animate-pulse rounded-xl bg-line/60" /> : rows.length === 0 ? (
          <p className="p-6 text-sm text-muted">No creators yet. Add some on the Creators page.</p>
        ) : (
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left"><tr><th className={th}>#</th><th className={th}>Creator</th><th className={`${th} text-right`}>Posts</th><th className={`${th} text-right`}>Total views</th><th className={`${th} text-right`}>Avg views</th><th className={`${th} text-right`}>Growth (7d)</th><th className={`${th} text-right`}>Consistency</th></tr></thead>
            <tbody>
              {rows.map((c, i) => {
                const cp = consistencyPct(c.last_fetched_at ? c.active_days_30 : null)
                return (
                  <tr key={c.creator_id} className="border-t border-line/60">
                    <td className="p-3 text-muted">{i + 1}</td>
                    <td className="p-3 font-semibold"><Link className="text-brand hover:underline" to={`/app/creators/${c.creator_id}`}>@{c.ig_handle}</Link></td>
                    <td className="p-3 text-right tabular-nums">{num(c.posts)}</td>
                    <td className="p-3 text-right tabular-nums">{num(c.total_views)} <ViewBadge views={c.best_views} /></td>
                    <td className="p-3 text-right tabular-nums">{num(c.avg_views)}</td>
                    <td className="p-3 text-right tabular-nums">{signed(c.views_7d)}</td>
                    <td className="p-3 text-right tabular-nums" title="Days with a post in the last 30">{cp === null ? '—' : `${cp}%`}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Reels title="Top reels by views" sort="latest_views" />
        <Reels title="Fastest right now (views/hour)" sort="views_per_hour" />
        <Reels title="Most liked" sort="latest_likes" />
        <Reels title="Most commented" sort="latest_comments" />
      </div>
    </div>
  )
}
