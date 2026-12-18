import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { CreatorCampaignPanel } from './CreatorCampaignPanel'
import { useCreators, useAddCreators } from '@/hooks/useCreators'
import { useAddCampaignCreators, useRemoveCampaignCreator, useUpdateCampaignCreator, type Assignment, type CampaignCreatorRow, type CampaignReel, type ReelFormat } from '@/hooks/useCampaignData'
import { useWorkspace } from '@/hooks/useWorkspace'
import { supabase } from '@/lib/supabase'
import { canWrite } from '@/lib/roles'
import { parseHandles } from '../../../shared/handles'
import { paiseToInput, parseRupeesToPaise } from '../../../shared/money'

function Row({ row, writable, onOpen }: { row: CampaignCreatorRow; writable: boolean; onOpen: () => void }) {
  const upd = useUpdateCampaignCreator()
  const del = useRemoveCampaignCreator()
  const [cohort, setCohort] = useState(row.cohort ?? '')
  const [rate, setRate] = useState(paiseToInput(row.pay_rate_paise))
  const [err, setErr] = useState<string | null>(null)
  return (
    <tr className="border-b border-line/60 last:border-0">
      <td className="p-3 font-semibold"><button type="button" className="text-brand hover:underline" title="Open this creator's dashboard for the campaign" onClick={onOpen}>@{row.creators?.ig_handle ?? '—'}</button></td>
      <td className="p-3">
        <select disabled={!writable} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm" value={row.format ?? ''}
          onChange={(e) => upd.mutate({ id: row.id, patch: { format: (e.target.value || null) as ReelFormat | null } })}>
          <option value="">Varies per post</option><option value="reaction">Reaction</option><option value="talking_head">Talking Head</option>
        </select>
      </td>
      <td className="p-3"><Input disabled={!writable} className="h-9 w-28" placeholder="Cohort" value={cohort} onChange={(e) => setCohort(e.target.value)}
        onBlur={() => cohort !== (row.cohort ?? '') && upd.mutate({ id: row.id, patch: { cohort: cohort.trim() || null } })} /></td>
      <td className="p-3">
        <Input disabled={!writable} className="h-9 w-28" placeholder="Campaign rule" inputMode="decimal" value={rate} onChange={(e) => { setRate(e.target.value); setErr(null) }}
          onBlur={() => {
            if (rate.trim() === '') return row.pay_rate_paise !== null ? upd.mutate({ id: row.id, patch: { pay_rate_paise: null } }) : undefined
            const p = parseRupeesToPaise(rate)
            if (p === null) return setErr('Enter rupees, like 400')
            if (p !== row.pay_rate_paise) upd.mutate({ id: row.id, patch: { pay_rate_paise: p } })
          }} />
        {err && <span className="block text-xs text-danger">{err}</span>}
      </td>
      <td className="p-3 text-right">{writable && <Button variant="ghost" size="sm" onClick={() => confirm(`Remove @${row.creators?.ig_handle} from this campaign? Their assigned posts stay assigned.`) && del.mutate(row.id)}>Remove</Button>}</td>
    </tr>
  )
}

export function CampaignCreators({ campaignId, creators, reels, assignments }: { campaignId: string; creators: CampaignCreatorRow[]; reels: CampaignReel[]; assignments: Assignment[] }) {
  const { current } = useWorkspace()
  const writable = canWrite(current?.role)
  const all = useCreators()
  const addToCampaign = useAddCampaignCreators(campaignId)
  const addToWorkspace = useAddCreators()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [bulk, setBulk] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const assigned = new Set(assignments.filter((a) => a.state === 'assigned').map((a) => a.reel_id))
  const opened = creators.find((c) => c.creator_id === openId)
  const inCampaign = new Set(creators.map((c) => c.creator_id))
  const available = (all.data ?? []).filter((c) => !inCampaign.has(c.id))
  const parsed = parseHandles(bulk)

  async function addPicked() {
    const r = await addToCampaign.mutateAsync([...picked].map((creator_id) => ({ creator_id })))
    setPicked(new Set()); setMsg(`Added ${r.added} to the campaign.`)
  }

  async function bulkAdd() {
    setMsg(null)
    try {
      await addToWorkspace.mutateAsync(parsed.valid) // new handles join the workspace, existing ones are skipped
      const { data, error } = await supabase.from('creators').select('id').eq('workspace_id', current!.id).in('ig_handle', parsed.valid)
      if (error) throw error
      const r = await addToCampaign.mutateAsync((data ?? []).map((c) => ({ creator_id: c.id as string })))
      setMsg(`Added ${r.added} to the campaign${r.skipped ? `, ${r.skipped} were already in it` : ''}.`)
      setBulk('')
    } catch (e) { setMsg(`Could not add: ${(e as Error).message}`) }
  }

  return (
    <div className="space-y-4">
      {opened && <CreatorCampaignPanel handle={opened.creators?.ig_handle ?? ''} creatorId={opened.creator_id} posts={reels.filter((r) => r.creator_id === opened.creator_id && assigned.has(r.id))} onClose={() => setOpenId(null)} />}
      {creators.length > 0 && <p className="text-sm text-muted">Tap a creator's handle to see their posts and posting calendar for this campaign.</p>}
      <Card className="overflow-x-auto">
        {creators.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">No creators in this campaign yet. Add some below.</p>
        ) : (
          <table className="w-full min-w-[600px] text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <tr><th className="p-3">Creator</th><th className="p-3" title="Only a default. Each post is tagged on the Posts page.">Default format</th><th className="p-3">Cohort</th><th className="p-3">Pay rate (₹)</th><th className="p-3" /></tr>
            </thead>
            <tbody>{creators.map((c) => <Row key={c.id} row={c} writable={writable} onOpen={() => setOpenId(c.creator_id)} />)}</tbody>
          </table>
        )}
      </Card>

      {writable && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="p-4">
            <h3 className="font-bold">Add existing creators</h3>
            {available.length === 0 ? <p className="mt-2 text-sm text-muted">Every creator in this workspace is already in the campaign.</p> : (
              <>
                <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                  {available.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={picked.has(c.id)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(c.id); else n.delete(c.id); return n })} />
                      @{c.ig_handle}
                    </label>
                  ))}
                </div>
                <Button className="mt-3" size="sm" disabled={!picked.size || addToCampaign.isPending} onClick={addPicked}>Add {picked.size || ''} selected</Button>
              </>
            )}
          </Card>
          <Card className="p-4">
            <h3 className="font-bold">Bulk add handles</h3>
            <p className="mt-1 text-xs text-muted">New handles are also added to your workspace's Creators list.</p>
            <textarea className="mt-2 min-h-24 w-full rounded-xl border border-line bg-surface p-3 text-sm focus:border-brand focus:outline-2 focus:outline-brand/30"
              placeholder="One handle per line, or a CSV with a handle column" value={bulk} onChange={(e) => setBulk(e.target.value)} />
            {bulk.trim() && <p className="mt-1 text-sm"><b>{parsed.valid.length}</b> valid{parsed.invalid.length > 0 && <span className="text-danger">, {parsed.invalid.length} invalid</span>}{parsed.duplicates > 0 && `, ${parsed.duplicates} repeated`}</p>}
            <Button className="mt-2" size="sm" disabled={!parsed.valid.length || addToCampaign.isPending || addToWorkspace.isPending} onClick={bulkAdd}>Add to campaign</Button>
          </Card>
        </div>
      )}
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </div>
  )
}
