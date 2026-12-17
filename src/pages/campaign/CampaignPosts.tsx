import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Pill } from '@/components/ui/pill'
import { useAssignReels, useExcludeReel, useTagReel, type Assignment, type CampaignReel, type ReelFormat } from '@/hooks/useCampaignData'
import { useWorkspace } from '@/hooks/useWorkspace'
import { canWrite } from '@/lib/roles'
import { formatIST, num } from '@/lib/format'

export function CampaignPosts({ campaignId, reels, assignments, suggestions }: {
  campaignId: string; reels: CampaignReel[]; assignments: Assignment[]; suggestions: CampaignReel[]
}) {
  const { current } = useWorkspace()
  const writable = canWrite(current?.role)
  const assign = useAssignReels(campaignId)
  const exclude = useExcludeReel(campaignId)
  const tag = useTagReel()
  const [onlyReview, setOnlyReview] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const assignedIds = useMemo(() => new Set(assignments.filter((a) => a.state === 'assigned').map((a) => a.reel_id)), [assignments])
  const assigned = reels.filter((r) => assignedIds.has(r.id))
  // Needs review: the user has not yet tagged format and trial/grid.
  const needsReview = (r: CampaignReel) => r.format === null || r.is_trial === null
  const shown = onlyReview ? assigned.filter(needsReview) : assigned
  const run = (p: Promise<unknown>) => { setErr(null); p.catch((e) => setErr((e as Error).message)) }

  const Tags = ({ r }: { r: CampaignReel }) => (
    <div className="flex gap-1">
      <select disabled={!writable} aria-label="Format" className="h-8 rounded-lg border border-line bg-surface px-1 text-xs" value={r.format ?? ''}
        onChange={(e) => run(tag.mutateAsync({ reelId: r.id, patch: { format: (e.target.value || null) as ReelFormat | null } }))}>
        <option value="">Format?</option><option value="reaction">Reaction</option><option value="talking_head">Talking Head</option>
      </select>
      <select disabled={!writable} aria-label="Trial or grid" className="h-8 rounded-lg border border-line bg-surface px-1 text-xs" value={r.is_trial === null ? '' : r.is_trial ? 'trial' : 'grid'}
        onChange={(e) => run(tag.mutateAsync({ reelId: r.id, patch: { is_trial: e.target.value === '' ? null : e.target.value === 'trial' } }))}>
        <option value="">Trial / grid?</option><option value="trial">Trial reel</option><option value="grid">Grid post</option>
      </select>
    </div>
  )

  return (
    <div className="space-y-4">
      {suggestions.length > 0 && (
        <Card className="border-brand/40 bg-brand-soft/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold">{suggestions.length} suggested post{suggestions.length === 1 ? '' : 's'}</h3>
              <p className="text-xs text-muted">By the campaign's creators, posted within the campaign dates (IST). Nothing is counted until you assign it.</p>
            </div>
            {writable && <Button size="sm" disabled={assign.isPending} onClick={() => run(assign.mutateAsync({ reelIds: suggestions.map((s) => s.id), source: 'auto' }))}>Assign all {suggestions.length}</Button>}
          </div>
          <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto text-sm">
            {suggestions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface px-3 py-1.5">
                <span className="min-w-0 truncate"><b>@{s.creators?.ig_handle}</b> · {formatIST(s.posted_at)} · {num(s.latest_views)} views</span>
                {writable && <span className="flex shrink-0 gap-1">
                  <Button size="sm" variant="outline" onClick={() => run(assign.mutateAsync({ reelIds: [s.id], source: 'auto' }))}>Assign</Button>
                  <Button size="sm" variant="ghost" onClick={() => run(exclude.mutateAsync(s.id))}>Dismiss</Button>
                </span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}

      <div className="flex items-center justify-between">
        <h3 className="font-bold">Assigned posts ({assigned.length})</h3>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyReview} onChange={(e) => setOnlyReview(e.target.checked)} />
          Needs review ({assigned.filter(needsReview).length})
        </label>
      </div>
      <Card className="overflow-x-auto">
        {shown.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">{assigned.length === 0 ? 'No posts assigned yet. Add creators, run a fetch, then assign their posts here.' : 'Nothing needs review.'}</p>
        ) : (
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <tr><th className="p-3">Creator</th><th className="p-3">Posted (IST)</th><th className="p-3">Caption</th><th className="p-3 text-right">Views</th><th className="p-3 text-right">Likes</th><th className="p-3 text-right">Comments</th><th className="p-3">Tags</th><th className="p-3" /></tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="border-b border-line/60 last:border-0 align-top">
                  <td className="p-3 font-semibold">@{r.creators?.ig_handle}{r.status === 'archived_or_removed' && <span className="ml-1"><Pill tone="warn">Removed</Pill></span>}</td>
                  <td className="p-3 whitespace-nowrap">{formatIST(r.posted_at)}</td>
                  <td className="max-w-56 truncate p-3 text-muted">{r.permalink ? <a className="text-brand hover:underline" href={r.permalink} target="_blank" rel="noreferrer noopener">{r.caption?.slice(0, 60) || 'Open post'}</a> : r.caption ?? '—'}</td>
                  <td className="p-3 text-right tabular-nums">{num(r.latest_views)}</td>
                  <td className="p-3 text-right tabular-nums">{num(r.latest_likes)}</td>
                  <td className="p-3 text-right tabular-nums">{num(r.latest_comments)}</td>
                  <td className="p-3"><Tags r={r} /></td>
                  <td className="p-3 text-right">{writable && <Button size="sm" variant="ghost" onClick={() => run(exclude.mutateAsync(r.id))}>Remove</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
