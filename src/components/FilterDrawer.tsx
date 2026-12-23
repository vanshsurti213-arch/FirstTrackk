import { useState } from 'react'
import { Drawer } from './Drawer'
import { Button } from './ui/button'
import { NO_FILTERS, type DashFilters } from '@/hooks/useDashboard'
import { useCampaigns } from '@/hooks/useCampaigns'
import { useCreatorStats } from '@/hooks/useMetrics'
import { cn } from '@/lib/utils'

function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: { value: T; label: string }[]; onChange: (v: T | null) => void }) {
  return (
    <fieldset className="mt-5">
      <legend className="mb-2 text-sm font-bold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(value === o.value ? null : o.value)}
            className={cn('rounded-full border px-3 py-1.5 text-sm', value === o.value ? 'border-brand bg-brand text-white' : 'border-line bg-surface hover:bg-brand-soft')}>
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

/** Campaign, creator, format and trial/grid. Nothing changes until Apply. */
export function FilterDrawer({ open, onClose, value, onApply }: { open: boolean; onClose: () => void; value: DashFilters; onApply: (f: DashFilters) => void }) {
  const campaigns = useCampaigns()
  const creators = useCreatorStats()
  const [draft, setDraft] = useState(value)
  const set = (p: Partial<DashFilters>) => setDraft((d) => ({ ...d, ...p }))
  return (
    <Drawer open={open} onClose={onClose} title="Filter"
      footer={<>
        <Button variant="ghost" onClick={() => { setDraft(NO_FILTERS); onApply(NO_FILTERS); onClose() }}>Clear all</Button>
        <Button onClick={() => { onApply(draft); onClose() }}>Apply</Button>
      </>}>
      <label className="block text-sm font-bold" htmlFor="f-campaign">Campaign</label>
      <select id="f-campaign" className="mt-2 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm" value={draft.campaignId ?? ''} onChange={(e) => set({ campaignId: e.target.value || null })}>
        <option value="">All campaigns</option>
        {(campaigns.data ?? []).map((c) => <option key={c.campaign.id} value={c.campaign.id}>{c.campaign.name}</option>)}
      </select>
      <label className="mt-5 block text-sm font-bold" htmlFor="f-creator">Creator</label>
      <select id="f-creator" className="mt-2 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm" value={draft.creatorId ?? ''} onChange={(e) => set({ creatorId: e.target.value || null })}>
        <option value="">All creators</option>
        {[...(creators.data ?? [])].sort((a, b) => a.ig_handle.localeCompare(b.ig_handle)).map((c) => <option key={c.creator_id} value={c.creator_id}>@{c.ig_handle}</option>)}
      </select>
      <Chips label="Format" value={draft.format} onChange={(format) => set({ format })}
        options={[{ value: 'reaction', label: 'Reaction' }, { value: 'talking_head', label: 'Talking Head' }, { value: 'untagged', label: 'Not tagged' }]} />
      <Chips label="Grid or trial" value={draft.kind} onChange={(kind) => set({ kind })}
        options={[{ value: 'grid', label: 'On grid' }, { value: 'trial', label: 'Trial' }, { value: 'untagged', label: 'Not tagged' }]} />
    </Drawer>
  )
}
