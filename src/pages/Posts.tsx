import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pill } from '@/components/ui/pill'
import { LineSeries } from '@/components/charts'
import { ViewBadge } from '@/components/Badges'
import { useCampaigns } from '@/hooks/useCampaigns'
import { useCreatorStats, useFormatRules, useReelHistory, useReels, useSaveFormatRules, useTagReels, PAGE_SIZE, type ReelFilters, type ReelMetric } from '@/hooks/useMetrics'
import type { ReelFormat } from '@/hooks/useCampaignData'
import { useWorkspace } from '@/hooks/useWorkspace'
import { canWrite, isAdmin } from '@/lib/roles'
import { formatIST, num, rate, signed } from '@/lib/format'
import { eligibility, parseKeywords, suggestFormat } from '../../shared/metrics'

const ELIG = { needs_review: ['warn', 'Needs review'], warmup_pending: ['warn', 'Warm-up: under threshold'], eligible: ['brand', 'Eligible'], removed: ['neutral', 'Removed'] } as const
const FMT = { reaction: 'Reaction', talking_head: 'Talking Head' } as const
const sel = 'h-9 rounded-lg border border-line bg-surface px-2 text-sm'

function Drawer({ reel, onClose }: { reel: ReelMetric; onClose: () => void }) {
  const h = useReelHistory(reel.id)
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside className="h-full w-full max-w-md overflow-y-auto bg-surface p-5 shadow-card" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div><p className="font-bold">@{reel.ig_handle}</p><p className="text-xs text-muted">Posted {formatIST(reel.posted_at)} IST</p></div>
          <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
        </div>
        <p className="mt-3 whitespace-pre-wrap text-sm">{reel.caption ?? '—'}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-xs text-muted">Views</dt><dd className="font-bold">{num(reel.latest_views)}</dd></div>
          <div><dt className="text-xs text-muted">Views / hour</dt><dd className="font-bold">{rate(reel.views_per_hour)}</dd></div>
          <div><dt className="text-xs text-muted">24h change</dt><dd className="font-bold">{signed(reel.delta_24h)}</dd></div>
          <div><dt className="text-xs text-muted">7d change</dt><dd className="font-bold">{signed(reel.delta_7d)}</dd></div>
        </dl>
        <h3 className="mt-5 text-sm font-bold">View history</h3>
        {h.data && h.data.length > 1
          ? <div className="h-48"><LineSeries data={h.data} xKey="fetched_at" yKey="views" label="Views" /></div>
          : <p className="text-sm text-muted">History appears after the second refresh.</p>}
        {reel.permalink && <a className="mt-4 inline-block text-sm font-semibold text-brand hover:underline" href={reel.permalink} target="_blank" rel="noreferrer">Open on Instagram</a>}
      </aside>
    </div>
  )
}

function KeywordPanel() {
  const rules = useFormatRules()
  const save = useSaveFormatRules()
  const [r, setR] = useState<string | null>(null)
  const [t, setT] = useState<string | null>(null)
  if (!rules.data) return null
  const rv = r ?? rules.data.reaction_keywords.join(', ')
  const tv = t ?? rules.data.talking_head_keywords.join(', ')
  return (
    <Card className="mb-4 p-4">
      <h3 className="font-bold">Caption keywords for format suggestions</h3>
      <p className="text-xs text-muted">Instagram does not tell us the format. If a caption contains one of these (for example #reaction), we suggest it. You still confirm every post.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Reaction<Input value={rv} onChange={(e) => setR(e.target.value)} placeholder="#reaction, reacting to" /></label>
        <label className="text-sm">Talking Head<Input value={tv} onChange={(e) => setT(e.target.value)} placeholder="#talkinghead, #grwm" /></label>
      </div>
      <Button className="mt-3" size="sm" disabled={save.isPending} onClick={() => save.mutate({ reaction_keywords: parseKeywords(rv), talking_head_keywords: parseKeywords(tv) }, { onSuccess: () => { setR(null); setT(null) } })}>
        {save.isPending ? 'Saving…' : 'Save keywords'}
      </Button>
      {save.error && <p role="alert" className="mt-2 text-sm text-danger">{(save.error as Error).message}</p>}
    </Card>
  )
}

export default function Posts() {
  const { current } = useWorkspace()
  const writable = canWrite(current?.role)
  const [sp, setSp] = useSearchParams()
  const [filters, setFilters] = useState<ReelFilters>(() => (sp.get('review') ? { format: 'untagged' } : {}))
  const [page, setPage] = useState(0)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<ReelMetric | null>(null)
  const [showKw, setShowKw] = useState(false)
  const campaigns = useCampaigns()
  const creators = useCreatorStats()
  const reels = useReels(filters, page)
  const rules = useFormatRules()
  const tag = useTagReels()
  const rows = useMemo<ReelMetric[]>(() => reels.data?.rows ?? [], [reels.data])
  const total = reels.data?.total ?? 0
  const kw = useMemo(() => ({ reaction: rules.data?.reaction_keywords ?? [], talking_head: rules.data?.talking_head_keywords ?? [] }), [rules.data])
  const suggestions = useMemo(() => rows.map((r) => ({ r, s: r.format ? null : suggestFormat(r.caption, kw) })).filter((x) => x.s), [rows, kw])
  const set = (p: Partial<ReelFilters>) => { setFilters((f) => ({ ...f, ...p })); setPage(0); setPicked(new Set()); if (sp.get('review')) setSp({}) }
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const ids = [...picked]
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Posts</h1>
        {isAdmin(current?.role) && <Button variant="outline" size="sm" onClick={() => setShowKw(!showKw)}>Format keywords</Button>}
      </div>
      {showKw && <KeywordPanel />}

      <div className="sticky top-[57px] z-10 -mx-4 mb-3 flex flex-wrap gap-2 bg-cream/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
        <select aria-label="Campaign" className={sel} value={filters.campaignId ?? ''} onChange={(e) => set({ campaignId: e.target.value || undefined })}>
          <option value="">All campaigns</option>{campaigns.data?.map(({ campaign: c }) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select aria-label="Creator" className={sel} value={filters.creatorId ?? ''} onChange={(e) => set({ creatorId: e.target.value || undefined })}>
          <option value="">All creators</option>{creators.data?.map((c) => <option key={c.creator_id} value={c.creator_id}>@{c.ig_handle}</option>)}
        </select>
        <input aria-label="From date" type="date" className={sel} value={filters.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
        <input aria-label="To date" type="date" className={sel} value={filters.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />
        <select aria-label="Format" className={sel} value={filters.format ?? 'any'} onChange={(e) => set({ format: e.target.value as ReelFilters['format'] })}>
          <option value="any">Any format</option><option value="reaction">Reaction</option><option value="talking_head">Talking Head</option><option value="untagged">Format not set</option>
        </select>
        <select aria-label="On grid or trial" className={sel} value={filters.kind ?? 'any'} onChange={(e) => set({ kind: e.target.value as ReelFilters['kind'] })}>
          <option value="any">Grid and Trial</option><option value="grid">On grid</option><option value="trial">Trial (not on grid)</option><option value="untagged">Not set</option>
        </select>
        <select aria-label="Status" className={sel} value={filters.status ?? 'any'} onChange={(e) => set({ status: e.target.value as ReelFilters['status'] })}>
          <option value="any">Any status</option><option value="active">Active</option><option value="removed">Removed</option>
        </select>
        <Input aria-label="Minimum views" type="number" min={0} className="h-9 w-32" placeholder="Min views" value={filters.minViews ?? ''} onChange={(e) => set({ minViews: e.target.value ? Number(e.target.value) : undefined })} />
      </div>

      {writable && (picked.size > 0 || suggestions.length > 0) && (
        <Card className="mb-3 flex flex-wrap items-center gap-2 p-3 text-sm">
          {picked.size > 0 && (
            <>
              <b>{picked.size} selected</b>
              <Button size="sm" variant="outline" disabled={tag.isPending} onClick={() => tag.mutate({ ids, patch: { format: 'reaction' } })}>Reaction</Button>
              <Button size="sm" variant="outline" disabled={tag.isPending} onClick={() => tag.mutate({ ids, patch: { format: 'talking_head' } })}>Talking Head</Button>
              <Button size="sm" variant="outline" disabled={tag.isPending} onClick={() => tag.mutate({ ids, patch: { is_trial: true } })}>Trial (not on grid)</Button>
              <Button size="sm" variant="outline" disabled={tag.isPending} onClick={() => tag.mutate({ ids, patch: { is_trial: false } })}>On grid</Button>
              <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>Clear</Button>
            </>
          )}
          {suggestions.length > 0 && (
            <Button size="sm" className="ml-auto" disabled={tag.isPending} onClick={async () => {
              for (const f of ['reaction', 'talking_head'] as ReelFormat[]) {
                const g = suggestions.filter((x) => x.s === f).map((x) => x.r.id)
                if (g.length) await tag.mutateAsync({ ids: g, patch: { format: f } })
              }
            }}>Apply {suggestions.length} suggestion{suggestions.length > 1 ? 's' : ''} on this page</Button>
          )}
          {tag.error && <span role="alert" className="text-danger">{(tag.error as Error).message}</span>}
        </Card>
      )}

      {reels.isLoading && <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-line/60" />)}</div>}
      {reels.error && <p role="alert" className="text-danger">Could not load posts: {(reels.error as Error).message}</p>}
      {reels.data && total === 0 && (
        <Card className="p-10 text-center">
          <h2 className="text-lg font-bold">No posts match</h2>
          <p className="mt-1 text-sm text-muted">Change the filters, or add creators and refresh to pull their reels.</p>
        </Card>
      )}

      {rows.length > 0 && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                {writable && <th className="p-3"><input aria-label="Select all on page" type="checkbox" checked={picked.size === rows.length} onChange={(e) => setPicked(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>}
                <th className="p-3">Post</th><th className="p-3">Creator</th><th className="p-3">Posted (IST)</th>
                <th className="p-3 text-right">Views</th><th className="p-3 text-right">Likes</th><th className="p-3 text-right">Comments</th>
                <th className="p-3 text-right">Views/hr</th><th className="p-3 text-right">24h</th><th className="p-3">Format</th><th className="p-3">Grid / Trial</th>
                <th className="p-3">Eligibility</th><th className="p-3">Payout</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const sg = r.format ? null : suggestFormat(r.caption, kw)
                const [tone, label] = ELIG[eligibility(r)]
                return (
                  <tr key={r.id} className="border-b border-line/60 last:border-0 hover:bg-brand-soft/40">
                    {writable && <td className="p-3"><input aria-label="Select post" type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} /></td>}
                    <td className="max-w-xs p-3"><button className="line-clamp-2 text-left font-medium text-brand hover:underline" onClick={() => setOpen(r)}>{r.caption?.slice(0, 90) || 'Open post'}</button></td>
                    <td className="p-3">@{r.ig_handle}</td>
                    <td className="p-3 whitespace-nowrap">{formatIST(r.posted_at)}</td>
                    <td className="p-3 text-right tabular-nums">{num(r.latest_views)} <ViewBadge views={r.latest_views} /></td>
                    <td className="p-3 text-right tabular-nums">{num(r.latest_likes)}</td>
                    <td className="p-3 text-right tabular-nums">{num(r.latest_comments)}</td>
                    <td className="p-3 text-right tabular-nums">{rate(r.views_per_hour)}</td>
                    <td className="p-3 text-right tabular-nums">{signed(r.delta_24h)}</td>
                    <td className="p-3">
                      {writable ? (
                        <div className="flex items-center gap-1">
                          <select aria-label="Format" className={sel} value={r.format ?? ''} onChange={(e) => tag.mutate({ ids: [r.id], patch: { format: (e.target.value || null) as ReelFormat | null } })}>
                            <option value="">Not set</option><option value="reaction">Reaction</option><option value="talking_head">Talking Head</option>
                          </select>
                          {sg && <button className="text-xs font-semibold text-brand hover:underline" title="Suggested from the caption" onClick={() => tag.mutate({ ids: [r.id], patch: { format: sg } })}>Suggest: {FMT[sg]}</button>}
                        </div>
                      ) : (r.format ? FMT[r.format] : '—')}
                    </td>
                    <td className="p-3">
                      {writable ? (
                        <select aria-label="On grid or trial" className={sel} value={r.is_trial === null ? '' : r.is_trial ? 'trial' : 'grid'}
                          onChange={(e) => tag.mutate({ ids: [r.id], patch: { is_trial: e.target.value === '' ? null : e.target.value === 'trial' } })}>
                          <option value="">Not set</option><option value="grid">On grid</option><option value="trial">Trial (not on grid)</option>
                        </select>
                      ) : (r.is_trial === null ? '—' : r.is_trial ? 'Trial (not on grid)' : 'On grid')}
                    </td>
                    <td className="p-3"><Pill tone={tone}>{label}</Pill></td>
                    <td className="p-3 text-muted" title="Payouts arrive in the next phase">—</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      )}

      {total > PAGE_SIZE && (
        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-muted">{page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} of {num(total)}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page === 0} onClick={() => { setPage(page - 1); setPicked(new Set()) }}>Previous</Button>
            <span className="self-center">Page {page + 1} of {pages}</span>
            <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => { setPage(page + 1); setPicked(new Set()) }}>Next</Button>
          </div>
        </div>
      )}
      {open && <Drawer reel={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
