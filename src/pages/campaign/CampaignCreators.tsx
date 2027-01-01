import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { CreatorCampaignPanel } from './CreatorCampaignPanel'
import { useCreators, useAddCreators } from '@/hooks/useCreators'
import { useAddCampaignCreators, useRemoveCampaignCreator, type Assignment, type CampaignCreatorRow, type CampaignReel } from '@/hooks/useCampaignData'
import { useWorkspace } from '@/hooks/useWorkspace'
import { supabase } from '@/lib/supabase'
import { canWrite } from '@/lib/roles'
import { parseHandles } from '../../../shared/handles'
import { formatPaise } from '../../../shared/money'
import { summarizeByCreator } from '../../../shared/payout'
import { usePayoutData } from '@/hooks/usePayouts'
import { num } from '@/lib/format'
import { GROUP_LABEL, type Group } from '@/lib/creatorGroup'

interface Figures { posts: number; views: number | null; payable: number | null }

function Row({ row, rank, status, writable, figures, onOpen }: { row: CampaignCreatorRow; rank: number | null; status?: string; writable: boolean; figures: Figures; onOpen: () => void }) {
  const del = useRemoveCampaignCreator()
  return (
    <tr className="border-b border-line/60 last:border-0">
      <td className="p-3 text-muted">{rank ?? status ?? ""}</td>
      <td className="p-3 font-semibold"><button type="button" className="text-brand hover:underline" title="Open this creator's dashboard for the campaign" onClick={onOpen}>@{row.creators?.ig_handle ?? '—'}</button></td>
      <td className="p-3 text-right tabular-nums">{num(figures.posts)}</td>
      <td className="p-3 text-right tabular-nums">{num(figures.views)}</td>
      <td className="p-3 text-right tabular-nums">{figures.views !== null && figures.posts > 0 ? num(Math.round(figures.views / figures.posts)) : '—'}</td>
      <td className="p-3 text-right tabular-nums" title="Approved and paid posts only. Approve posts on the Payouts tab.">{figures.payable === null ? '—' : formatPaise(figures.payable)}</td>
      <td className="p-3 text-right">{writable && <Button variant="ghost" size="sm" onClick={() => confirm(`Remove @${row.creators?.ig_handle} from this campaign? Their assigned posts stay assigned.`) && del.mutate(row.id)}>Remove</Button>}</td>
    </tr>
  )
}

export function CampaignCreators({ campaignId, creators, reels, assignments, groups }: { campaignId: string; creators: CampaignCreatorRow[]; reels: CampaignReel[]; assignments: Assignment[]; groups: Map<string, Group> }) {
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
  const payouts = usePayoutData(campaignId)
  const payableBy = new Map(summarizeByCreator(payouts.data?.payouts ?? []).map((t) => [t.creator_id, t.payable_paise]))
  const figures = (id: string): Figures => {
    const mine = reels.filter((r) => r.creator_id === id && assigned.has(r.id))
    const known = mine.filter((r) => r.latest_views !== null)
    return { posts: mine.length, views: known.length ? known.reduce((t, r) => t + (r.latest_views as number), 0) : null, payable: payableBy.has(id) ? (payableBy.get(id) as number) : null }
  }
  // Ranked by views, highest first. Creators with no view data yet go last.
  const byViews = creators.map((c) => ({ c, f: figures(c.creator_id) })).sort((a, b) => (b.f.views ?? -1) - (a.f.views ?? -1))
  const ranked = byViews.filter(({ c }) => (groups.get(c.creator_id) ?? 'active') === 'active')
  const others = byViews.filter(({ c }) => (groups.get(c.creator_id) ?? 'active') !== 'active')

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
        ) : ranked.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">No active creators in this campaign right now.</p>
        ) : (
          <table className="w-full min-w-[560px] text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <tr><th className="p-3">#</th><th className="p-3">Creator</th><th className="p-3 text-right">Posts</th><th className="p-3 text-right">Views</th><th className="p-3 text-right">Avg views</th><th className="p-3 text-right">Payout</th><th className="p-3" /></tr>
            </thead>
            <tbody>{ranked.map(({ c, f }, i) => <Row key={c.id} row={c} rank={i + 1} writable={writable} figures={f} onOpen={() => setOpenId(c.creator_id)} />)}</tbody>
          </table>
        )}
      </Card>

      {others.length > 0 && (
        <div>
          <h3 className="mb-2 font-bold">Not active ({others.length})</h3>
          <p className="mb-2 text-sm text-muted">Not ranked. Their videos are still refreshed daily and still count in the campaign's views, posts and payouts.</p>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <tr><th className="p-3">Status</th><th className="p-3">Creator</th><th className="p-3 text-right">Posts</th><th className="p-3 text-right">Views</th><th className="p-3 text-right">Avg views</th><th className="p-3 text-right">Payout</th><th className="p-3" /></tr>
              </thead>
              <tbody>{others.map(({ c, f }) => <Row key={c.id} row={c} rank={null} status={GROUP_LABEL[groups.get(c.creator_id) ?? 'inactive']} writable={writable} figures={f} onOpen={() => setOpenId(c.creator_id)} />)}</tbody>
            </table>
          </Card>
        </div>
      )}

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
