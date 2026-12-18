import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Download, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { CampaignStatusPill } from '@/components/CampaignStatusPill'
import { RefreshCampaignButton } from '@/components/RefreshButton'
import { useCampaignData } from '@/hooks/useCampaignData'
import { useCreatorStats } from '@/hooks/useMetrics'
import { creatorStatus } from '../../shared/metrics'
import { useCampaignWithRules, useDeleteCampaign } from '@/hooks/useCampaigns'
import { useWorkspace } from '@/hooks/useWorkspace'
import { canWrite } from '@/lib/roles'
import { formatIST, num } from '@/lib/format'
import { downloadText } from '@/lib/download'
import { leaderboard, sumViews, suggestReels } from '../../shared/campaign'
import { toCsv } from '../../shared/csv'
import { formatPaise } from '../../shared/money'
import { formatDate } from './campaign/dates'
import { CampaignCreators } from './campaign/CampaignCreators'
import { CampaignSharing } from './campaign/CampaignSharing'
import { CampaignPayouts } from './campaign/CampaignPayouts'
import { CampaignPosts } from './campaign/CampaignPosts'

const TABS = ['overview', 'creators', 'posts', 'leaderboard', 'payouts', 'sharing'] as const
type Tab = (typeof TABS)[number]
const TAB_LABEL: Record<Tab, string> = { overview: 'Overview', creators: 'Creators', posts: 'Posts', leaderboard: 'Leaderboard', payouts: 'Payouts', sharing: 'Sharing' }

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </Card>
  )
}

type Group = 'active' | 'inactive' | 'unreadable' | 'left'
const GROUP_LABEL: Record<Group, string> = { active: 'Active', inactive: 'Inactive (not posting lately)', unreadable: 'Unreadable (last known views kept)', left: 'Left the campaign' }

/** Views and video counts by creator status. Inactive creators and creators who left still count: their videos stay live and keep earning views. */
function CreatorStatusCard({ campaignCreatorIds, assigned, status }: { campaignCreatorIds: Set<string>; assigned: { creator_id: string; latest_views: number | null }[]; status: Map<string, string> }) {
  const groupOf = (id: string): Group => {
    if (!campaignCreatorIds.has(id)) return 'left'
    const s = status.get(id)
    return s === 'unreadable' ? 'unreadable' : s === 'inactive' ? 'inactive' : 'active'
  }
  const rows = (Object.keys(GROUP_LABEL) as Group[]).map((g) => {
    const posts = assigned.filter((p) => groupOf(p.creator_id) === g)
    const creators = new Set([...[...campaignCreatorIds].filter((id) => groupOf(id) === g), ...posts.map((p) => p.creator_id)])
    return { g, creators: creators.size, videos: posts.length, views: sumViews(posts) }
  }).filter((r) => r.creators > 0)
  if (rows.length === 0) return null
  return (
    <Card className="overflow-x-auto p-4">
      <h3 className="font-bold">Creators by status</h3>
      <p className="text-xs text-muted">Views from every assigned post count, whatever the creator's status. A creator going quiet or leaving does not remove their videos, so their views and video count stay in the campaign totals.</p>
      <table className="mt-2 w-full min-w-[420px] text-sm">
        <thead className="text-left text-xs uppercase text-muted"><tr><th className="py-2 pr-3">Status</th><th className="py-2 pr-3 text-right">Creators</th><th className="py-2 pr-3 text-right">Videos</th><th className="py-2 text-right">Views</th></tr></thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.g} className="border-t border-line/60"><td className="py-2 pr-3 font-semibold">{GROUP_LABEL[e.g]}</td><td className="py-2 pr-3 text-right tabular-nums">{e.creators}</td><td className="py-2 pr-3 text-right tabular-nums">{e.videos}</td><td className="py-2 text-right tabular-nums">{num(e.views)}</td></tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

export default function CampaignDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { current } = useWorkspace()
  const writable = canWrite(current?.role)
  const meta = useCampaignWithRules(id)
  const data = useCampaignData(id)
  const del = useDeleteCampaign()
  const stats = useCreatorStats()
  const [tab, setTab] = useState<Tab>('overview')

  const derived = useMemo(() => {
    if (!data.data || !meta.data) return null
    const { creators, reels, assignments } = data.data
    const assignedIds = new Set(assignments.filter((a) => a.state === 'assigned').map((a) => a.reel_id))
    const assigned = reels.filter((r) => assignedIds.has(r.id))
    const suggestions = suggestReels(reels, {
      creatorIds: new Set(creators.map((c) => c.creator_id)),
      startDate: meta.data.campaign.start_date, endDate: meta.data.campaign.end_date,
      decided: new Set(assignments.map((a) => a.reel_id)),
    })
    return { assigned, suggestions, views: sumViews(assigned) }
  }, [data.data, meta.data])

  if (meta.isLoading || data.isLoading) return <div className="h-40 animate-pulse rounded-2xl bg-line/60" />
  if (meta.error || !meta.data || !data.data || !derived) return <p role="alert" className="text-danger">Could not load this campaign. It may have been deleted, or you may not have access.</p>

  const { campaign: c, rules: r } = meta.data
  const handleOf = new Map([...data.data.reels.map((p) => [p.creator_id, p.creators?.ig_handle ?? '—'] as const), ...data.data.creators.map((x) => [x.creator_id, x.creators?.ig_handle ?? '—'] as const)])

  function exportCsv() {
    const fmt = new Map(data.data!.creators.map((x) => [x.creator_id, x]))
    const rows = [
      ['Campaign', 'Creator', 'Cohort', 'Posted (IST)', 'Format', 'Type', 'Views', 'Likes', 'Comments', 'Status', 'Link'],
      ...derived!.assigned.map((p) => [
        c.name, `@${p.creators?.ig_handle ?? ''}`, fmt.get(p.creator_id)?.cohort ?? '', formatIST(p.posted_at).replace('—', ''),
        p.format === 'reaction' ? 'Reaction' : p.format === 'talking_head' ? 'Talking Head' : '',
        p.is_trial === null ? '' : p.is_trial ? 'Trial (not on grid)' : 'On grid',
        p.latest_views, p.latest_likes, p.latest_comments, p.status === 'active' ? 'Active' : 'Removed', p.permalink ?? '',
      ]),
    ]
    downloadText(`${c.name.replace(/[^\w-]+/g, '_')}_posts.csv`, toCsv(rows))
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/app/campaigns" className="text-sm text-brand hover:underline">← Campaigns</Link>
          <div className="mt-1 flex items-center gap-3"><h1 className="text-2xl font-bold">{c.name}</h1><CampaignStatusPill status={c.status} /></div>
          <p className="text-sm text-muted">{c.brand_name ?? '—'}{c.brand_instagram && ` · @${c.brand_instagram}`} · {formatDate(c.start_date)} to {formatDate(c.end_date)}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportCsv}><Download size={16} /> Export CSV</Button>
          <RefreshCampaignButton campaignId={c.id} />
          {writable && <Button asChild variant="outline"><Link to={`/app/campaigns/${c.id}/edit`}><Pencil size={16} /> Edit</Link></Button>}
          {writable && <Button variant="ghost" onClick={async () => { if (confirm(`Delete "${c.name}"? Creators and posts are kept; only the campaign, its rules and assignments are removed.`)) { await del.mutateAsync(c.id); nav('/app/campaigns') } }}><Trash2 size={16} /></Button>}
        </div>
      </div>

      <div className="sticky top-[57px] z-10 -mx-3 mb-4 flex gap-1 overflow-x-auto border-b border-line bg-cream/95 px-3 backdrop-blur sm:-mx-6 sm:px-6">
        {TABS.filter((t) => t !== 'sharing' || writable).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold ${tab === t ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink'}`}>
            {TAB_LABEL[t]}{t === 'posts' && derived.suggestions.length > 0 && <span className="ml-1.5 rounded-full bg-brand px-1.5 py-0.5 text-[10px] text-white">{derived.suggestions.length}</span>}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Campaign views" value={num(derived.views)} sub="Assigned posts only" />
            <Stat label="Posts" value={num(derived.assigned.length)} sub={`${derived.suggestions.length} suggested`} />
            <Stat label="Creators" value={num(data.data.creators.length)} />
            <Stat label="Pay model" value={r.model === 'per_format' ? 'By format' : r.model === 'fixed' ? 'Fixed' : 'CPM'} />
          </div>
          <CreatorStatusCard campaignCreatorIds={new Set(data.data.creators.map((x) => x.creator_id))} assigned={derived.assigned}
            status={new Map((stats.data ?? []).map((s) => [s.creator_id, creatorStatus({ account_status: s.account_status, trial_pending: false, last_post_at: s.last_post_at })]))} />
          <Card className="grid gap-4 p-4 sm:grid-cols-2">
            <Progress label="Views" value={derived.views} target={c.target_views} />
            <Progress label="Posts" value={derived.assigned.length} target={c.target_posts} />
          </Card>
          <Card className="p-4 text-sm">
            <h3 className="font-bold">Pay rules</h3>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              <li>Reaction: <b>{formatPaise(r.reaction_rate_paise)}</b></li>
              <li>Talking Head: <b>{formatPaise(r.talking_head_rate_paise)}</b></li>
              {r.model === 'fixed' && <li>Fixed per video: <b>{formatPaise(r.fixed_rate_paise)}</b></li>}
              {r.model === 'cpm' && <li>CPM: <b>{formatPaise(r.cpm_paise)}</b> per 1,000 views</li>}
            </ul>
            {r.bonus_tiers.length > 0 && <p className="mt-2 text-muted">Bonus tiers (highest only): {r.bonus_tiers.map((t) => `${num(t.views)} views → ${formatPaise(t.bonus_paise)}`).join(' · ')}</p>}
          </Card>
          <p className="text-xs text-muted">Views can include paid views, and combined Instagram and Facebook views for crossposted videos. Reach, saves, shares, watch time and demographics are not available.</p>
        </div>
      )}

      {tab === 'creators' && <CampaignCreators campaignId={c.id} creators={data.data.creators} reels={data.data.reels} assignments={data.data.assignments} />}
      {tab === 'posts' && <CampaignPosts campaignId={c.id} reels={data.data.reels} assignments={data.data.assignments} suggestions={derived.suggestions} />}

      {tab === 'leaderboard' && (
        <Card className="overflow-x-auto">
          {derived.assigned.length === 0 ? <p className="p-6 text-center text-sm text-muted">The leaderboard fills in once posts are assigned.</p> : (
            <table className="w-full min-w-[480px] text-sm">
              <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <tr><th className="p-3">#</th><th className="p-3">Creator</th><th className="p-3 text-right">Posts</th><th className="p-3 text-right">Views</th><th className="p-3 text-right">Avg views</th></tr>
              </thead>
              <tbody>
                {leaderboard(derived.assigned).map((row, i) => (
                  <tr key={row.creator_id} className="border-b border-line/60 last:border-0">
                    <td className="p-3 text-muted">{i + 1}</td><td className="p-3 font-semibold">@{handleOf.get(row.creator_id) ?? '—'}</td>
                    <td className="p-3 text-right tabular-nums">{row.posts}</td><td className="p-3 text-right tabular-nums">{num(row.views)}</td><td className="p-3 text-right tabular-nums">{num(row.avgViews)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === 'sharing' && <CampaignSharing campaignId={c.id} />}
      {tab === 'payouts' && <CampaignPayouts campaignId={c.id} campaignName={c.name} />}
    </div>
  )
}
