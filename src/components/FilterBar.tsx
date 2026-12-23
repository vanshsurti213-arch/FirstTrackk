import { X } from 'lucide-react'
import { Card } from './ui/card'
import { Segmented } from './Segmented'
import { activeFilterCount, NO_FILTERS, type DashFilters } from '@/hooks/useDashboard'
import { useCampaigns } from '@/hooks/useCampaigns'
import { useCreatorStats } from '@/hooks/useMetrics'

const sel = 'h-10 min-w-0 rounded-xl border border-line bg-surface px-3 text-sm'

/** Centred filter strip on the page. Changes apply straight away. */
export function FilterBar({ value, onChange }: { value: DashFilters; onChange: (f: DashFilters) => void }) {
  const campaigns = useCampaigns()
  const creators = useCreatorStats()
  const set = (p: Partial<DashFilters>) => onChange({ ...value, ...p })
  const n = activeFilterCount(value)
  return (
    <Card className="flex flex-wrap items-center justify-center gap-3 p-3">
      <select aria-label="Campaign" className={sel} value={value.campaignId ?? ''} onChange={(e) => set({ campaignId: e.target.value || null })}>
        <option value="">All campaigns</option>
        {(campaigns.data ?? []).map((c) => <option key={c.campaign.id} value={c.campaign.id}>{c.campaign.name}</option>)}
      </select>
      <select aria-label="Creator" className={sel} value={value.creatorId ?? ''} onChange={(e) => set({ creatorId: e.target.value || null })}>
        <option value="">All creators</option>
        {[...(creators.data ?? [])].sort((a, b) => a.ig_handle.localeCompare(b.ig_handle)).map((c) => <option key={c.creator_id} value={c.creator_id}>@{c.ig_handle}</option>)}
      </select>
      <Segmented<'reaction' | 'talking_head'> label="Format" value={value.format === 'untagged' ? null : value.format} onChange={(format) => set({ format })}
        options={[{ value: 'reaction', label: 'Reaction' }, { value: 'talking_head', label: 'Talking Head' }]} />
      {n > 0 && <button type="button" onClick={() => onChange(NO_FILTERS)} className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline"><X size={14} /> Clear</button>}
    </Card>
  )
}
