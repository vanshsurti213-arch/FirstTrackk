import { useState } from 'react'
import { Card } from '@/components/ui/card'
import { useCampaigns } from '@/hooks/useCampaigns'
import { CampaignPayouts } from './campaign/CampaignPayouts'

export default function Payments() {
  const { data, isLoading } = useCampaigns()
  const [sel, setSel] = useState('')
  const list = data ?? []
  const chosen = list.find((x) => x.campaign.id === (sel || list[0]?.campaign.id))?.campaign
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Payments</h1>
        {list.length > 0 && (
          <select aria-label="Campaign" className="h-9 rounded-lg border border-line bg-surface px-2 text-sm" value={chosen?.id ?? ''} onChange={(e) => setSel(e.target.value)}>
            {list.map(({ campaign: c }) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </div>
      {isLoading && <div className="h-32 animate-pulse rounded-xl bg-line/60" />}
      {!isLoading && list.length === 0 && <Card className="p-10 text-center text-sm text-muted">Create a campaign first. Payout rules belong to a campaign.</Card>}
      {chosen && <CampaignPayouts key={chosen.id} campaignId={chosen.id} campaignName={chosen.name} />}
    </div>
  )
}
