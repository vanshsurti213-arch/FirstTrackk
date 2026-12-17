import { Link, useParams } from 'react-router-dom'
import { Card } from '@/components/ui/card'
import { CampaignStatusPill } from '@/components/CampaignStatusPill'
import { CampaignReportView } from '@/components/CampaignReportView'
import { useBrandCampaigns, useCampaignReport } from '@/hooks/useReport'
import { num } from '@/lib/format'
import { formatDate } from './campaign/dates'

export function BrandCampaignList() {
  const { data, isLoading, error } = useBrandCampaigns()
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Your campaigns</h1>
      {isLoading && <div className="h-28 animate-pulse rounded-2xl bg-line/60" />}
      {error && <p role="alert" className="text-danger">Could not load campaigns: {(error as Error).message}</p>}
      {data && data.length === 0 && (
        <Card className="p-10 text-center"><h2 className="text-lg font-bold">No campaigns shared with you yet</h2><p className="mt-1 text-sm text-muted">Ask the agency to give you access to a campaign.</p></Card>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {data?.map((c) => (
          <Link key={c.id} to={`/app/campaigns/${c.id}`}>
            <Card className="p-4 hover:border-brand">
              <div className="flex items-center justify-between gap-2"><h2 className="font-bold">{c.name}</h2><CampaignStatusPill status={c.status} /></div>
              <p className="text-sm text-muted">{c.brand_name ?? ''} {formatDate(c.start_date)} to {formatDate(c.end_date)}</p>
              <p className="mt-2 text-sm"><b className="tabular-nums">{num(c.views)}</b> views · <b className="tabular-nums">{num(c.posts)}</b> posts</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}

export function BrandCampaignReport() {
  const { id } = useParams()
  const { data, isLoading, error } = useCampaignReport(id)
  if (isLoading) return <div className="h-40 animate-pulse rounded-2xl bg-line/60" />
  if (error || !data) return <p role="alert" className="text-danger">You do not have access to this campaign. <Link className="text-brand" to="/app/campaigns">Back to your campaigns</Link></p>
  return <div className="space-y-3"><Link to="/app/campaigns" className="text-sm text-brand hover:underline">← Your campaigns</Link><CampaignReportView report={data} /></div>
}
