import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { AreaSeries, BarSeries, ChartBox } from '@/components/charts'
import { ViewBadge } from '@/components/Badges'
import { PostDrawer } from '@/components/PostDrawer'
import { Segmented } from '@/components/Segmented'
import { activeFilterCount, NO_FILTERS, useDashSeries, useDashSummary, useViewsByPostDate, type DashFilters } from '@/hooks/useDashboard'
import { useCreatorStats, useOverview, usePostsSeries, useReels, type ReelMetric } from '@/hooks/useMetrics'
import { useDateRange } from '@/hooks/useDateRange'
import { FilterBar } from '@/components/FilterBar'
import { useWorkspace } from '@/hooks/useWorkspace'
import { formatIST, istDay, num, rate, shortDay, signed } from '@/lib/format'

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div title={hint}>
      <p className="text-2xl font-extrabold tabular-nums">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  )
}

const th = 'p-3 text-xs uppercase tracking-wide text-muted'

function SortTh({ k, sort, onSort, children, right }: { k: Sort; sort: Sort; onSort: (k: Sort) => void; children: string; right?: boolean }) {
  return (
    <th className={`${th} ${right ? 'text-right' : ''}`}>
      <button type="button" onClick={() => onSort(k)} className={`inline-flex items-center gap-1 uppercase ${sort === k ? 'text-ink' : ''}`}>
        {children} {sort === k ? <ArrowDown size={12} /> : <ArrowUp size={12} className="opacity-30" />}
      </button>
    </th>
  )
}

type Sort = 'posted_at' | 'latest_views' | 'latest_likes' | 'latest_comments'

function ago(iso: string | null): string {
  if (!iso) return 'not yet'
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} d ago`
}

export default function Dashboard() {
  const { current } = useWorkspace()
  const { from, to } = useDateRange()
  const [filters, setFilters] = useState<DashFilters>(NO_FILTERS)
  const [mode, setMode] = useState<'posted' | 'spikes' | 'daily' | 'total'>('posted')
  const [sort, setSort] = useState<Sort>('latest_views')
  const [open, setOpen] = useState<ReelMetric | null>(null)
  const overview = useOverview()
  const summary = useDashSummary(filters)
  const series = useDashSeries(filters)
  const byPost = useViewsByPostDate(filters)
  const posts = usePostsSeries(from, to)
  const stats = useCreatorStats()
  const topPosts = useReels({ campaignId: filters.campaignId ?? undefined, creatorId: filters.creatorId ?? undefined, format: filters.format ?? 'any', status: 'active' }, 0, sort, 10)

  if (overview.isLoading) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-line/60" />)}</div>
  if (overview.error || !overview.data) return <p role="alert" className="text-danger">Could not load the dashboard.</p>
  const o = overview.data

  if (o.creators === 0) {
    return (
      <Card className="p-10 text-center">
        <h1 className="text-xl font-bold">Welcome to {current?.name}</h1>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">Add the creators you work with to start tracking their posts, views and payouts.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Button asChild><Link to="/app/creators">Add Creator</Link></Button>
          <Button asChild variant="outline"><Link to="/app/campaigns/new">Create Campaign</Link></Button>
        </div>
      </Card>
    )
  }

  const sm = summary.data
  const all = series.data ?? []
  // Daily gain needs a day before it to compare with, so the first tracked day is the baseline and Daily starts the day after.
  // Running total of the current views of every post published up to each day, from the first post to today.
  const postedChart = (() => {
    const rows = (byPost.data ?? []).filter((d) => d.views !== null)
    if (rows.length === 0) return []
    const byDay = new Map(rows.map((r) => [r.day, r.views as number]))
    const out: { day: string; views: number; perDay: number }[] = []
    let run = 0
    for (let t = Date.parse(`${rows[0].day}T00:00:00Z`); t <= Date.parse(`${istDay()}T00:00:00Z`); t += 86_400_000) {
      const day = new Date(t).toISOString().slice(0, 10)
      const v = byDay.get(day) ?? 0
      run += v
      out.push({ day, views: run, perDay: v })
    }
    return out
  })()
  const chart = mode === 'posted' || mode === 'spikes' ? postedChart : all.filter((d) => (mode === 'daily' ? d.daily : d.total) !== null)
  const active = mode === 'posted' || mode === 'spikes' ? byPost : series
  const baseline = all.length > 0 ? all[0].day : null
  const hasChart = chart.length > 0
  const updated = (stats.data ?? []).map((c) => c.last_fetched_at).filter(Boolean).sort().pop() ?? null
  const top = [...(stats.data ?? [])].filter((s) => s.total_views !== null).sort((a, b) => (b.total_views ?? 0) - (a.total_views ?? 0)).slice(0, 6).map((s) => ({ name: `@${s.ig_handle}`, views: s.total_views }))
  const nFilters = activeFilterCount(filters)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <div className="flex items-center gap-2">
          <span className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-muted" title="When the newest creator data arrived">Updated {ago(updated)}</span>
        </div>
      </div>
      <FilterBar value={filters} onChange={setFilters} />
      <PostDrawer post={open} onClose={() => setOpen(null)} />

      <Card className="p-5">
        {summary.isLoading || !sm ? <div className="h-28 animate-pulse rounded-xl bg-line/60" /> : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
            <Kpi label="Videos" value={num(sm.videos)} />
            <Kpi label="Views" value={num(sm.views)} hint="Last known views, summed" />
            <Kpi label="Likes" value={num(sm.likes)} />
            <Kpi label="Comments" value={num(sm.comments)} />
            <Kpi label="Engagement" value={sm.engagement === null ? '—' : `${rate(sm.engagement)}%`} hint="(Likes + comments) / views" />
            <Kpi label="Comment rate" value={sm.comment_rate === null ? '—' : `${rate(sm.comment_rate)}%`} hint="Comments / views" />
            <Kpi label="Avg. views" value={num(sm.avg_views)} />
            <Kpi label="Views gained, 24h" value={signed(sm.views_24h)} hint="Needs snapshots about 24h apart" />
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-3 text-xs text-muted">
          <span>{num(o.campaigns)} campaigns · {num(o.creators)} creators</span>
          <span>{num(o.active_creators_today)} posted today (IST)</span>
          {o.needs_review > 0 && <Link className="text-brand hover:underline" to="/app/posts?review=1">{num(o.needs_review)} posts need a format</Link>}
        </div>
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold">Daily Views Aggregate</h3>
            <p className="text-xs text-muted">{mode === 'posted' || mode === 'spikes'
              ? mode === 'spikes' ? `Current views of the posts published on each day, from the first post (${chart.length > 0 ? shortDay(chart[0].day) : '—'}). A tall spike is a day whose posts did well.${nFilters > 0 ? ' Filtered.' : ''}`
          : `Running total of the current views of every post published up to each day, from the first post (${chart.length > 0 ? shortDay(chart[0].day) : '—'}).${nFilters > 0 ? ' Filtered.' : ''}`
              : mode === 'daily'
                ? `Views gained per day since tracking began${baseline ? ` (${shortDay(baseline)} has no daily figure: nothing earlier to compare)` : ''}. Days without data are not shown.`
                : 'Total tracked views at the end of each day, since tracking began.'}</p>
          </div>
          <Segmented<'posted' | 'spikes' | 'daily' | 'total'> label="Chart mode" value={mode} onChange={(v) => setMode(v ?? 'posted')} options={[{ value: 'spikes', label: 'Spikes', title: 'Views of the posts published on each day. Big days stand out as spikes.' }, { value: 'posted', label: 'Growth', title: 'Running total of views of all posts published so far, from the first post' }, { value: 'daily', label: 'Daily gain', title: 'Views gained per day, from when tracking began' }, { value: 'total', label: 'Total' }]} />
        </div>
        <div className="mt-3 h-64">
          {active.error ? <p role="alert" className="flex h-full items-center justify-center px-6 text-center text-sm text-danger">Could not load the chart: {(active.error as Error).message}</p>
            : active.isLoading ? <div className="h-full animate-pulse rounded-xl bg-line/60" />
            : !hasChart ? <p className="flex h-full items-center justify-center px-6 text-center text-sm text-muted">{all.length > 0 && mode === 'daily' ? 'Daily gains need two days of snapshots. Check back tomorrow, or switch to Total.' : 'No snapshots for this filter yet. Data appears after the first fetch.'}</p>
            : <AreaSeries data={chart} xKey="day" yKey={mode === 'posted' ? 'views' : mode === 'spikes' ? 'perDay' : mode} label={mode === 'daily' ? 'Gained' : 'Views'} />}
        </div>
      </Card>

      <Card className="overflow-x-auto">
        <div className="flex items-center justify-between p-4 pb-0"><h3 className="font-bold">Top posts</h3><Link to="/app/posts" className="text-sm text-brand hover:underline">All posts</Link></div>
        {topPosts.isLoading ? <div className="m-4 h-24 animate-pulse rounded-xl bg-line/60" /> : (topPosts.data?.rows.length ?? 0) === 0 ? (
          <p className="p-6 text-sm text-muted">No posts match.</p>
        ) : (
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left"><tr><th className={th}>Post</th><SortTh sort={sort} onSort={setSort} k="posted_at">Posted</SortTh><SortTh sort={sort} onSort={setSort} k="latest_views" right>Views</SortTh><SortTh sort={sort} onSort={setSort} k="latest_likes" right>Likes</SortTh><SortTh sort={sort} onSort={setSort} k="latest_comments" right>Comments</SortTh></tr></thead>
            <tbody>
              {topPosts.data!.rows.map((r) => (
                <tr key={r.id} className="cursor-pointer border-t border-line/60 hover:bg-brand-soft/50" onClick={() => setOpen(r)}>
                  <td className="max-w-[320px] p-3"><button type="button" className="block max-w-full truncate text-left" onClick={() => setOpen(r)}><b>@{r.ig_handle}</b> <span className="text-muted">{r.caption?.slice(0, 60) || '—'}</span></button></td>
                  <td className="whitespace-nowrap p-3 text-muted">{formatIST(r.posted_at)}</td>
                  <td className="p-3 text-right tabular-nums"><span className="mr-2"><ViewBadge views={r.latest_views} /></span>{num(r.latest_views)}</td>
                  <td className="p-3 text-right tabular-nums">{num(r.latest_likes)}</td>
                  <td className="p-3 text-right tabular-nums">{num(r.latest_comments)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartBox title="Posts per day" note="By posting date (IST)" empty={posts.isLoading ? 'Loading…' : (posts.data ?? []).every((d) => d.posts === 0) ? 'No posts in this range.' : null}>
          <BarSeries data={posts.data ?? []} xKey="day" yKey="posts" label="Posts" />
        </ChartBox>
        <ChartBox title="Top creators" note="By total views" empty={top.length === 0 ? 'No view data yet.' : null}>
          <BarSeries data={top} xKey="name" yKey="views" label="Views" horizontal />
        </ChartBox>
      </div>
    </div>
  )
}
