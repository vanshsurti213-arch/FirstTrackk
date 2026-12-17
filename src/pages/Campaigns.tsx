import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { CampaignStatusPill } from '@/components/CampaignStatusPill'
import { useCampaigns } from '@/hooks/useCampaigns'
import { useWorkspace } from '@/hooks/useWorkspace'
import { canWrite } from '@/lib/roles'
import { num } from '@/lib/format'
import { formatDate } from './campaign/dates'

export default function Campaigns() {
  const { current } = useWorkspace()
  const { data, isLoading, error } = useCampaigns()
  const writable = canWrite(current?.role)

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Campaigns</h1>
        {writable && <Button asChild><Link to="/app/campaigns/new"><Plus size={16} /> Create campaign</Link></Button>}
      </div>

      {isLoading && <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-line/60" />)}</div>}
      {error && <p role="alert" className="text-danger">Could not load campaigns: {(error as Error).message}</p>}

      {data && data.length === 0 && (
        <Card className="p-10 text-center">
          <h2 className="text-lg font-bold">No campaigns yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">Create a campaign, add creators, and assign their posts to see views and progress.</p>
          {writable && <Button asChild className="mt-4"><Link to="/app/campaigns/new">Create Campaign</Link></Button>}
        </Card>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        {data?.map(({ campaign: c, stats }) => (
          <Link key={c.id} to={`/app/campaigns/${c.id}`} className="block">
            <Card className="p-4 transition-shadow hover:shadow-lg">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate font-bold">{c.name}</h2>
                  <p className="text-sm text-muted">{c.brand_name ?? '—'} · {formatDate(c.start_date)} to {formatDate(c.end_date)}</p>
                </div>
                <CampaignStatusPill status={c.status} />
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Progress label="Views" value={stats?.views ?? null} target={c.target_views} />
                <Progress label="Posts" value={stats ? stats.posts : null} target={c.target_posts} />
              </div>
              <p className="mt-2 text-xs text-muted">{num(stats?.creators ?? null)} creators</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
