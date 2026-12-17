import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Pill } from '@/components/ui/pill'
import { ViewBadge } from '@/components/Badges'
import { LineSeries, ChartBox } from '@/components/charts'
import { useCreatorFollowers, useCreatorNotes, useCreatorStats, useReels } from '@/hooks/useMetrics'
import { useWorkspace } from '@/hooks/useWorkspace'
import { canWrite } from '@/lib/roles'
import { formatIST, istDay, istDaysAgo, num, rate, signed } from '@/lib/format'
import { creatorStatus } from '../../shared/metrics'

function Notes({ id, initial }: { id: string; initial: string | null }) {
  const { current } = useWorkspace()
  const [v, setV] = useState(initial ?? '')
  const save = useCreatorNotes()
  const writable = canWrite(current?.role)
  return (
    <Card className="p-4">
      <h3 className="font-bold">Notes</h3>
      <textarea disabled={!writable} className="mt-2 min-h-24 w-full rounded-xl border border-line bg-surface p-3 text-sm" value={v} onChange={(e) => setV(e.target.value)} placeholder="Anything to remember about this creator" />
      {writable && <Button size="sm" className="mt-2" disabled={save.isPending || v === (initial ?? '')} onClick={() => save.mutate({ id, notes: v })}>{save.isPending ? 'Saving…' : 'Save notes'}</Button>}
      {save.error && <p role="alert" className="mt-2 text-sm text-danger">{(save.error as Error).message}</p>}
    </Card>
  )
}

export default function CreatorProfile() {
  const { id } = useParams()
  const stats = useCreatorStats()
  const followers = useCreatorFollowers(id)
  const reels = useReels({ creatorId: id }, 0, 'posted_at', 50)
  const c = stats.data?.find((x) => x.creator_id === id)

  if (stats.isLoading) return <div className="h-40 animate-pulse rounded-xl bg-line/60" />
  if (!c) return <p>Creator not found. <Link className="text-brand" to="/app/creators">Back to creators</Link></p>
  const st = creatorStatus({ account_status: c.account_status, trial_pending: c.trial_pending, last_post_at: c.last_post_at })

  // Posting calendar: last 30 IST days, one cell per day, filled when the creator posted.
  const posted = new Set((reels.data?.rows ?? []).map((r) => (r.posted_at ? istDay(r.posted_at) : '')))
  const days = Array.from({ length: 30 }, (_, i) => istDaysAgo(29 - i))
  const fl = (followers.data ?? []).filter((f) => f.followers !== null)

  return (
    <div className="space-y-4">
      <Link to="/app/creators" className="text-sm text-brand hover:underline">← Creators</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">@{c.ig_handle}</h1>
        <Pill tone={st === 'unreadable' ? 'danger' : st === 'active' ? 'brand' : 'neutral'}>{st.replace('_', ' ')}</Pill>
      </div>
      {c.account_status === 'unreadable' && <p className="text-sm text-danger">This account cannot be read: {c.unreadable_reason ?? 'unknown reason'}.</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[['Followers', num(c.followers_count)], ['Posts', c.last_fetched_at ? num(c.posts) : '—'], ['Total views', num(c.total_views)], ['Avg views', num(c.avg_views)], ['Last post', formatIST(c.last_post_at)]].map(([k, v]) => (
          <Card key={k} className="p-3"><p className="text-xs uppercase text-muted">{k}</p><p className="font-extrabold tabular-nums">{v}</p></Card>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <ChartBox title="Followers over time" empty={fl.length < 2 ? 'Needs at least two refreshes.' : null}><LineSeries data={fl} xKey="fetched_at" yKey="followers" label="Followers" /></ChartBox>
        <Card className="p-4">
          <h3 className="font-bold">Posting calendar (last 30 days, IST)</h3>
          <div className="mt-3 grid grid-cols-10 gap-1.5">
            {days.map((d) => <div key={d} title={`${d}${posted.has(d) ? ': posted' : ''}`} className={`aspect-square rounded ${posted.has(d) ? 'bg-brand' : 'bg-line/60'}`} />)}
          </div>
          <p className="mt-2 text-xs text-muted">Based on the latest 50 posts.</p>
        </Card>
      </div>
      <Card className="p-4"><h3 className="font-bold">Earnings</h3><p className="text-sm text-muted">Payouts arrive in the next phase. Shown as — until then.</p></Card>
      <Notes key={c.notes ?? ''} id={c.creator_id} initial={c.notes} />
      <Card className="overflow-x-auto">
        <h3 className="p-4 pb-0 font-bold">Reels</h3>
        {reels.data && reels.data.rows.length === 0 ? <p className="p-4 text-sm text-muted">No reels fetched yet.</p> : (
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs uppercase text-muted"><tr><th className="p-3">Post</th><th className="p-3">Posted (IST)</th><th className="p-3 text-right">Views</th><th className="p-3 text-right">Views/hr</th><th className="p-3 text-right">24h</th></tr></thead>
            <tbody>
              {reels.data?.rows.map((r) => (
                <tr key={r.id} className="border-t border-line/60">
                  <td className="max-w-xs truncate p-3">{r.permalink ? <a className="text-brand hover:underline" href={r.permalink} target="_blank" rel="noreferrer">{r.caption?.slice(0, 70) || 'Open'}</a> : r.caption?.slice(0, 70) || '—'}</td>
                  <td className="p-3 whitespace-nowrap">{formatIST(r.posted_at)}</td>
                  <td className="p-3 text-right tabular-nums">{num(r.latest_views)} <ViewBadge views={r.latest_views} /></td>
                  <td className="p-3 text-right tabular-nums">{rate(r.views_per_hour)}</td>
                  <td className="p-3 text-right tabular-nums">{signed(r.delta_24h)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
