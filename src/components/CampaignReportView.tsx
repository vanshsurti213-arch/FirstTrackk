import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { LineSeries, ChartBox } from '@/components/charts'
import { ViewBadge } from '@/components/Badges'
import { CampaignStatusPill } from '@/components/CampaignStatusPill'
import { formatIST, num } from '@/lib/format'
import { formatDate } from '@/pages/campaign/dates'
import type { CampaignReport } from '@/hooks/useReport'

/** Read-only campaign report. Used by Brand Viewers and the public share link. It contains no payouts, notes or formats. */
export function CampaignReportView({ report }: { report: CampaignReport }) {
  const { campaign: c, totals: t } = report
  const hasSeries = report.series.some((s) => s.views !== null)
  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold">{c.name}</h1>
          <CampaignStatusPill status={c.status} />
        </div>
        <p className="text-sm text-muted">
          {[c.brand_name, c.brand_instagram ? `@${c.brand_instagram}` : null].filter(Boolean).join(' · ') || 'Campaign report'}
          {' · '}{formatDate(c.start_date)} to {formatDate(c.end_date)}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card className="p-4"><p className="text-xs uppercase tracking-wide text-muted">Total views</p><p className="mt-1 text-2xl font-extrabold tabular-nums">{num(t.views)}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase tracking-wide text-muted">Posts</p><p className="mt-1 text-2xl font-extrabold tabular-nums">{num(t.posts)}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase tracking-wide text-muted">Creators</p><p className="mt-1 text-2xl font-extrabold tabular-nums">{num(t.creators)}</p></Card>
        <Card className="p-4"><p className="text-xs uppercase tracking-wide text-muted">Last updated (IST)</p><p className="mt-1 text-sm font-semibold">{formatIST(t.updated_at)}</p></Card>
      </div>

      {(c.target_views !== null || c.target_posts !== null) && (
        <Card className="space-y-3 p-4">
          {c.target_views !== null && <Progress label="Views vs target" value={t.views} target={c.target_views} />}
          {c.target_posts !== null && <Progress label="Posts vs target" value={t.posts} target={c.target_posts} />}
        </Card>
      )}

      <ChartBox title="Views over time" note="Total views of this campaign's posts at the end of each day, last 30 days. Gaps are days before tracking began."
        empty={hasSeries ? null : 'No view history yet.'}>
        <LineSeries data={report.series} xKey="day" yKey="views" label="Views" />
      </ChartBox>

      <Card className="overflow-x-auto">
        <h3 className="p-4 pb-0 font-bold">Creators</h3>
        {report.creators.length === 0 ? <p className="p-4 text-sm text-muted">No creators with posts in this campaign yet.</p> : (
          <table className="w-full min-w-[480px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted"><tr><th className="p-3">Creator</th><th className="p-3 text-right">Followers</th><th className="p-3 text-right">Posts</th><th className="p-3 text-right">Views</th></tr></thead>
            <tbody>{report.creators.map((x) => (
              <tr key={x.handle} className="border-t border-line/60"><td className="p-3 font-semibold">@{x.handle}</td><td className="p-3 text-right tabular-nums">{num(x.followers)}</td><td className="p-3 text-right tabular-nums">{num(x.posts)}</td><td className="p-3 text-right tabular-nums">{num(x.views)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </Card>

      <Card className="overflow-x-auto">
        <h3 className="p-4 pb-0 font-bold">Posts {report.posts.length >= 300 && <span className="text-xs font-normal text-muted">(top 300 by views)</span>}</h3>
        {report.posts.length === 0 ? <p className="p-4 text-sm text-muted">No posts in this campaign yet.</p> : (
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted"><tr><th className="p-3">Post</th><th className="p-3">Creator</th><th className="p-3">Posted (IST)</th><th className="p-3 text-right">Views</th><th className="p-3 text-right">Likes</th><th className="p-3 text-right">Comments</th></tr></thead>
            <tbody>{report.posts.map((p, i) => (
              <tr key={i} className="border-t border-line/60">
                <td className="max-w-xs truncate p-3">{p.permalink ? <a className="text-brand hover:underline" href={p.permalink} target="_blank" rel="noreferrer noopener">{p.caption || 'Open post'}</a> : p.caption || '—'}{p.removed && <span className="ml-2 text-xs text-muted">(removed, last known views)</span>}</td>
                <td className="p-3">@{p.handle}</td><td className="p-3 whitespace-nowrap">{formatIST(p.posted_at)}</td>
                <td className="p-3 text-right tabular-nums">{num(p.views)} <ViewBadge views={p.views} /></td>
                <td className="p-3 text-right tabular-nums">{num(p.likes)}</td><td className="p-3 text-right tabular-nums">{num(p.comments)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Card>
      <p className="text-xs text-muted">Views can include paid views and combined Instagram and Facebook views for crossposted videos. Reach, saves, shares, watch time and demographics are not available.</p>
    </div>
  )
}
