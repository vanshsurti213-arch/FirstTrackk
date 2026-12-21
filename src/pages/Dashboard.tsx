import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { BarSeries, ChartBox, LineSeries } from '@/components/charts'
import { ViewBadge } from '@/components/Badges'
import { useAlerts } from '@/hooks/useAlerts'
import { AlertItem } from '@/pages/Alerts'
import { useCampaigns } from '@/hooks/useCampaigns'
import { useCreatorStats, useOverview, usePostsSeries, useReels, useViewsSeries } from '@/hooks/useMetrics'
import { useDateRange } from '@/hooks/useDateRange'
import { useWorkspace } from '@/hooks/useWorkspace'
import { formatIST, num, signed } from '@/lib/format'

function Kpi({ label, value, sub, to }: { label: string; value: string; sub?: string; to?: string }) {
  const body = (
    <Card className="h-full p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </Card>
  )
  return to ? <Link to={to}>{body}</Link> : body
}

export default function Dashboard() {
  const { current } = useWorkspace()
  const { from, to, days } = useDateRange()
  const overview = useOverview()
  const views = useViewsSeries(from, to)
  const posts = usePostsSeries(from, to)
  const stats = useCreatorStats()
  const campaigns = useCampaigns()
  const alerts = useAlerts(5)
  const latest = useReels({}, 0, 'posted_at', 8)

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

  // Start the views chart on the first day we have numbers: Instagram gives no history, so earlier days can only be blank.
  const firstTracked = (views.data ?? []).findIndex((d) => d.views !== null)
  const viewSeries = firstTracked < 0 ? [] : (views.data ?? []).slice(firstTracked)
  const hasViewData = viewSeries.length > 0
  const top = [...(stats.data ?? [])].filter((s) => s.total_views !== null).sort((a, b) => (b.total_views ?? 0) - (a.total_views ?? 0)).slice(0, 6).map((s) => ({ name: `@${s.ig_handle}`, views: s.total_views }))
  const comparison = (campaigns.data ?? []).filter((c) => c.stats?.views !== null && c.stats?.views !== undefined).map((c) => ({ name: c.campaign.name.slice(0, 18), views: c.stats!.views }))

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Campaigns" value={num(o.campaigns)} to="/app/campaigns" />
        <Kpi label="Creators" value={num(o.creators)} to="/app/creators" />
        <Kpi label="Posts tracked" value={num(o.posts)} to="/app/posts" />
        <Kpi label="Total views" value={num(o.views)} sub="Last known, all tracked posts" />
        <Kpi label="Views gained, 24h" value={signed(o.views_24h)} sub="Needs snapshots about 24h apart" />
        <Kpi label="Active creators today" value={num(o.active_creators_today)} sub="Posted today (IST)" />
        <Kpi label="Posts needing a format" value={num(o.needs_review)} sub="Tag them as Reaction or Talking Head" to={o.needs_review > 0 ? '/app/posts?review=1' : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartBox title="Views over time" note={`Total tracked views at the end of each day, up to the last ${days} days. Starts the day tracking began.`}
          empty={views.isLoading ? 'Loading…' : !hasViewData ? 'No snapshots in this range yet. Data appears after the first fetch.' : null}>
          <LineSeries data={viewSeries} xKey="day" yKey="views" label="Views" />
        </ChartBox>
        <ChartBox title="Posts per day" note="By posting date (IST)" empty={posts.isLoading ? 'Loading…' : (posts.data ?? []).every((d) => d.posts === 0) ? 'No posts in this range.' : null}>
          <BarSeries data={posts.data ?? []} xKey="day" yKey="posts" label="Posts" />
        </ChartBox>
        <ChartBox title="Top creators" note="By total views" empty={top.length === 0 ? 'No view data yet.' : null}>
          <BarSeries data={top} xKey="name" yKey="views" label="Views" horizontal />
        </ChartBox>
        <ChartBox title="Campaign comparison" note="Views from assigned posts" empty={comparison.length === 0 ? 'Create a campaign and assign posts to compare.' : null}>
          <BarSeries data={comparison} xKey="name" yKey="views" label="Views" />
        </ChartBox>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <div className="flex items-center justify-between"><h3 className="font-bold">Latest posts</h3><Link to="/app/posts" className="text-sm text-brand hover:underline">All posts</Link></div>
          <ul className="mt-2 divide-y divide-line/60 text-sm">
            {(latest.data?.rows ?? []).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate"><b>@{r.ig_handle}</b> <span className="text-muted">{formatIST(r.posted_at)} · {r.caption?.slice(0, 50) || '—'}</span></span>
                <span className="flex shrink-0 items-center gap-2 tabular-nums"><ViewBadge views={r.latest_views} />{num(r.latest_views)}</span>
              </li>
            ))}
            {latest.data?.rows.length === 0 && <li className="py-6 text-center text-muted">No posts yet. Run a refresh once creators are added.</li>}
          </ul>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between"><h3 className="font-bold">Alerts</h3><Link to="/app/alerts" className="text-sm text-brand hover:underline">All alerts</Link></div>
          {alerts.data?.length === 0 && <p className="mt-2 text-sm text-muted">No alerts yet. You will see new posts, viral spikes, quiet creators and token warnings here.</p>}
          <ul className="mt-1 divide-y divide-line/60 text-sm">{(alerts.data ?? []).map((a) => <AlertItem key={a.id} a={a} />)}</ul>
        </Card>
      </div>
    </div>
  )
}
