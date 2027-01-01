import { useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, Trash2, Upload, UserPlus } from 'lucide-react'
import { parseHandles, type ParsedHandles } from '../../shared/handles'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pill } from '@/components/ui/pill'
import { useAddCreators, useCreatorStages, useDeleteCreator, useSetCreatorStage, type CreatorStage } from '@/hooks/useCreators'
import { useCreatorStats, type CreatorStat } from '@/hooks/useMetrics'
import { creatorStatus } from '../../shared/metrics'
import { ViewBadge } from '@/components/Badges'
import { useWorkspace } from '@/hooks/useWorkspace'
import { friendlyQueueError, useRetryUnreadable, useQueueStatus, useRefreshCreator } from '@/hooks/useQueue'
import { canWrite } from '@/lib/roles'
import { formatIST, num } from '@/lib/format'

function StatusPill({ c }: { c: CreatorStat }) {
  const st = creatorStatus({ account_status: c.account_status, trial_pending: c.trial_pending, last_post_at: c.last_post_at })
  const map = {
    unreadable: ['danger', 'Unreadable'], pending: ['warn', 'Pending first fetch'], trial_pending: ['warn', 'Trial Pending'],
    active: ['brand', 'Active'], inactive: ['neutral', 'Inactive'],
  } as const
  const [tone, label] = map[st]
  return <Pill tone={tone}>{label}</Pill>
}

type Group = 'active' | 'inactive' | 'paused' | 'dropped' | 'unreadable' | 'pending'
type View = Group | 'all'
const GROUP_LABEL: Record<Group, string> = { active: 'Active', inactive: 'Inactive', paused: 'Paused', dropped: 'Dropped', unreadable: 'Unreadable', pending: 'Pending' }

/** The one status a creator is shown under: the manual status if an Admin or Manager set one, otherwise the automatic one. */
function groupOf(c: CreatorStat, stage: CreatorStage | undefined): Group {
  if (stage) return stage
  if (c.account_status === 'unreadable') return 'unreadable'
  if (c.account_status === 'pending') return 'pending'
  return creatorStatus({ account_status: c.account_status, trial_pending: c.trial_pending, last_post_at: c.last_post_at }) === 'inactive' ? 'inactive' : 'active'
}

const STAGE_LABEL: Record<CreatorStage, string> = { active: 'Active', paused: 'Paused', dropped: 'Dropped' }

/** Admin and Manager only: set a manual status, or remove the creator. */
function ManageCell({ c, stage, onError }: { c: CreatorStat; stage: CreatorStage | undefined; onError: (m: string | null) => void }) {
  const set = useSetCreatorStage()
  const del = useDeleteCreator()
  return (
    <span className="inline-flex items-center gap-1">
      <select aria-label={`Set status for @${c.ig_handle}`} className="h-8 rounded-lg border border-line bg-surface px-1 text-xs" value={stage ?? 'auto'} disabled={set.isPending}
        onChange={(e) => { onError(null); set.mutate({ creatorId: c.creator_id, stage: e.target.value as CreatorStage | 'auto' }, { onError: (err) => onError((err as Error).message) }) }}>
        <option value="auto">Auto</option>
        {(Object.keys(STAGE_LABEL) as CreatorStage[]).map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
      </select>
      <Button variant="ghost" size="sm" aria-label={`Remove @${c.ig_handle}`} disabled={del.isPending} title="Remove this creator"
        onClick={() => {
          if (!confirm(`Remove @${c.ig_handle}? Their posts and view history are deleted, so those posts also drop out of campaign totals. To keep their videos counting in a campaign, keep the creator and set the status to Paused or Dropped instead. This cannot be undone.`)) return
          onError(null); del.mutate(c.creator_id, { onError: (err) => onError((err as Error).message) })
        }}><Trash2 size={14} /></Button>
    </span>
  )
}

function AddPanel({ mode, onClose }: { mode: 'add' | 'import'; onClose: () => void }) {
  const add = useAddCreators()
  const [text, setText] = useState('')
  const parsed: ParsedHandles = parseHandles(text)
  const [result, setResult] = useState<string | null>(null)

  async function submit() {
    setResult(null)
    try {
      const r = await add.mutateAsync(parsed.valid)
      setResult(`Added ${r.added}${r.skipped ? `, skipped ${r.skipped} already in this workspace` : ''}.`)
      setText('')
    } catch (e) {
      setResult(`Could not add: ${(e as Error).message}`)
    }
  }

  return (
    <Card className="mb-4 p-4">
      <div className="flex items-start justify-between gap-4">
        <h2 className="font-bold">{mode === 'add' ? 'Add a creator' : 'Import handles'}</h2>
        <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
      </div>
      <p className="mt-1 text-sm text-muted">
        Only public Creator or Business Instagram accounts can be tracked without the creator's login.
        New creators show "Pending first fetch" until the first data pull.
      </p>
      {mode === 'add' ? (
        <Input className="mt-3 max-w-sm" placeholder="@handle or instagram.com/handle" value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && parsed.valid.length && submit()} />
      ) : (
        <div className="mt-3 space-y-2">
          <textarea className="min-h-32 w-full rounded-xl border border-line bg-surface p-3 text-sm focus:border-brand focus:outline-2 focus:outline-brand/30"
            placeholder={'One handle per line, or paste a CSV with a "handle" column'} value={text} onChange={(e) => setText(e.target.value)} />
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-brand">
            <Upload size={16} /> Upload CSV
            <input type="file" accept=".csv,.txt,text/csv,text/plain" className="hidden"
              onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); e.target.value = '' }} />
          </label>
        </div>
      )}
      {text.trim() && (
        <p className="mt-2 text-sm">
          <b>{parsed.valid.length}</b> valid
          {parsed.duplicates > 0 && <>, {parsed.duplicates} repeated in your list</>}
          {parsed.invalid.length > 0 && <span className="text-danger">, {parsed.invalid.length} invalid ({parsed.invalid.slice(0, 3).join(', ')}{parsed.invalid.length > 3 ? '…' : ''})</span>}
        </p>
      )}
      <div className="mt-3 flex items-center gap-3">
        <Button disabled={!parsed.valid.length || add.isPending} onClick={submit}>
          {add.isPending ? 'Adding…' : `Add ${parsed.valid.length || ''} creator${parsed.valid.length === 1 ? '' : 's'}`}
        </Button>
        {result && <span role="status" className="text-sm">{result}</span>}
      </div>
    </Card>
  )
}

function QueueBar() {
  const { data } = useQueueStatus()
  if (!data) return null
  const paused = data.paused_until ? `Paused by Meta's rate limit until ${formatIST(data.paused_until)} IST. It resumes by itself.` : null
  return (
    <div className="mb-4 space-y-1 text-xs text-muted" aria-label="Queue status">
      <p>
        Queue: <b>{data.waiting}</b> waiting · Meta calls this hour: <b>{data.calls_last_hour}</b> of about {data.budget_per_hour}
        {data.usage_percent !== null && <> · Meta usage {Math.round(data.usage_percent)}%</>}
        {data.last_tick_at ? <> · last run {formatIST(data.last_tick_at)}</> : <> · the scheduler has not run yet</>}
      </p>
      {paused && <p role="status" className="font-semibold text-amber-700">{paused}</p>}
      {data.token_status === 'error' && <p role="alert" className="font-semibold text-danger">Meta rejected the access token, so refreshing is paused. An Admin needs to update the token.</p>}
    </div>
  )
}

function RowRefresh({ id, retry }: { id: string; retry?: boolean }) {
  const r = useRefreshCreator()
  const [msg, setMsg] = useState<string | null>(null)
  return (
    <span className="inline-flex items-center gap-1">
      <Button variant="ghost" size="sm" aria-label={retry ? 'Retry this unreadable creator' : 'Refresh this creator'} disabled={r.isPending}
        onClick={async () => { setMsg(null); try { await r.mutateAsync(id); setMsg('Queued') } catch (e) { setMsg(friendlyQueueError(e)) } }}>
        <RefreshCw size={14} />{retry && <span className="ml-1 text-xs">Retry</span>}
      </Button>
      {msg && <span className="text-xs text-muted">{msg}</span>}
    </span>
  )
}

function RetryUnreadable({ count }: { count: number }) {
  const retry = useRetryUnreadable()
  const [msg, setMsg] = useState<string | null>(null)
  if (count === 0) return null
  return (
    <Card className="mb-3 flex flex-wrap items-center gap-3 p-3 text-sm">
      <p className="mr-auto"><b>{count}</b> account{count === 1 ? ' is' : 's are'} unreadable (private, renamed or not a Creator/Business account). If they have changed, re-check them and any that are now readable will start tracking.</p>
      <Button size="sm" variant="outline" disabled={retry.isPending}
        onClick={async () => { setMsg(null); try { const n = await retry.mutateAsync(); setMsg(`Queued ${n}. Results appear as Meta's quota allows.`) } catch (e) { setMsg(friendlyQueueError(e)) } }}>
        <RefreshCw size={14} className={retry.isPending ? 'animate-spin' : ''} /> Retry unreadable ({count})
      </Button>
      {msg && <span role="status" className="text-xs text-muted">{msg}</span>}
    </Card>
  )
}

export default function Creators() {
  const { current } = useWorkspace()
  const { data, isLoading, error } = useCreatorStats()
  const [panel, setPanel] = useState<'add' | 'import' | null>(null)
  const [q, setQ] = useState('')
  const writable = canWrite(current?.role)
  const stages = useCreatorStages(writable)
  const [manageErr, setManageErr] = useState<string | null>(null)
  const [view, setView] = useState<View>('active')
  const all = (data ?? []).map((c) => ({ c, g: groupOf(c, writable ? stages.data?.get(c.creator_id) : undefined) }))
  const summary = (g: Group) => { const m = all.filter((x) => x.g === g); return { n: m.length, videos: m.reduce((t, x) => t + (x.c.last_fetched_at ? x.c.posts : 0), 0) } }
  const groups: Group[] = ['active', 'inactive', ...(writable ? (['paused', 'dropped'] as Group[]) : []), 'unreadable', 'pending']
  const term = q.trim().toLowerCase().replace(/^@/, '')
  const rows = all.filter((x) => (view === 'all' || x.g === view) && x.c.ig_handle.includes(term)).map((x) => x.c)

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Creators</h1>
        {writable && (
          <div className="flex gap-2">
            <Button onClick={() => setPanel('add')}><UserPlus size={16} /> Add creator</Button>
            <Button variant="outline" onClick={() => setPanel('import')}><Upload size={16} /> Import handles</Button>
          </div>
        )}
      </div>
      <QueueBar />
      {manageErr && <p role="alert" className="mb-3 text-sm text-danger">{manageErr}</p>}
      {writable && <RetryUnreadable count={(data ?? []).filter((c) => c.account_status === 'unreadable').length} />}
      {panel && <AddPanel mode={panel} onClose={() => setPanel(null)} />}

      {isLoading && <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-line/60" />)}</div>}
      {error && <p role="alert" className="text-danger">Could not load creators: {(error as Error).message}</p>}

      {data && data.length === 0 && (
        <Card className="p-10 text-center">
          <h2 className="text-lg font-bold">No creators yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">Add a creator by Instagram handle, or import a list, to start tracking posts and views.</p>
          {writable && (
            <div className="mt-4 flex justify-center gap-2">
              <Button onClick={() => setPanel('add')}>Add Creator</Button>
              <Button variant="outline" onClick={() => setPanel('import')}>Import Handles</Button>
            </div>
          )}
        </Card>
      )}

      {data && data.length > 0 && (
        <>
          <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {groups.map((g) => {
              const t = summary(g)
              return (
                <button key={g} type="button" onClick={() => setView(g)} aria-pressed={view === g}
                  className={`rounded-2xl border p-3 text-left transition-colors ${view === g ? 'border-brand bg-brand-soft' : 'border-line bg-surface hover:bg-brand-soft/60'}`}>
                  <p className="text-xs uppercase tracking-wide text-muted">{GROUP_LABEL[g]}</p>
                  <p className="mt-0.5 text-2xl font-extrabold tabular-nums">{t.n}</p>
                  <p className="text-xs text-muted">{num(t.videos)} video{t.videos === 1 ? '' : 's'}</p>
                </button>
              )
            })}
          </div>
          <div className="sticky top-[57px] z-10 -mx-3 mb-3 bg-cream/95 px-3 py-2 backdrop-blur sm:-mx-6 sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              <Input className="max-w-xs" placeholder="Search creators" value={q} onChange={(e) => setQ(e.target.value)} />
              <select aria-label="Show creators" className="h-10 rounded-xl border border-line bg-surface px-3 text-sm" value={view} onChange={(e) => setView(e.target.value as View)}>
                <option value="all">All creators ({all.length})</option>
                {groups.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]} ({summary(g).n})</option>)}
              </select>
              <span className="text-xs text-muted">Paused and Dropped creators are still refreshed at least once a day, so their views keep counting.</span>
            </div>
          </div>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-sm">
              <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="p-3">Creator</th><th className="p-3 text-right">Followers</th><th className="p-3 text-right">Media</th>
                  <th className="p-3 text-right">Posts</th><th className="p-3 text-right">Total views</th><th className="p-3 text-right">Avg views</th>
                  <th className="p-3 text-right">Best reel</th><th className="p-3">Last post (IST)</th><th className="p-3">Status</th>{writable && <th className="p-3">Set status / remove</th>}
                  <th className="p-3">Last updated (IST)</th><th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.creator_id} className="border-b border-line/60 last:border-0">
                    <td className="p-3 font-semibold"><Link to={`/app/creators/${c.creator_id}`} className="text-brand hover:underline">@{c.ig_handle}</Link></td>
                    <td className="p-3 text-right tabular-nums">{num(c.followers_count)}</td>
                    <td className="p-3 text-right tabular-nums">{num(c.media_count)}</td>
                    <td className="p-3 text-right tabular-nums">{c.last_fetched_at ? num(c.posts) : '—'}</td>
                    <td className="p-3 text-right tabular-nums">{num(c.total_views)}</td>
                    <td className="p-3 text-right tabular-nums">{num(c.avg_views)}</td>
                    <td className="p-3 text-right tabular-nums">{num(c.best_views)} <ViewBadge views={c.best_views} /></td>
                    <td className="p-3 whitespace-nowrap">{formatIST(c.last_post_at)}</td>
                    <td className="p-3">
                      {writable && stages.data?.get(c.creator_id)
                        ? <span title="Set manually. Choose Auto to go back to the automatic status."><Pill tone={stages.data.get(c.creator_id) === 'active' ? 'brand' : 'warn'}>{STAGE_LABEL[stages.data.get(c.creator_id)!]}</Pill></span>
                        : <StatusPill c={c} />}
                      {c.account_status !== 'unreadable' && c.last_fetch_status && c.last_fetch_status !== 'ok' && (
                        <span className="ml-2 text-xs text-muted" title="The last refresh did not succeed. The account is not marked Unreadable for this.">retrying ({c.last_fetch_status.replace('_', ' ')})</span>
                      )}
                    </td>
                    {writable && <td className="p-3"><ManageCell c={c} stage={stages.data?.get(c.creator_id)} onError={setManageErr} /></td>}
                    <td className="p-3 text-muted">{formatIST(c.last_fetched_at)}</td>
                    <td className="p-3 text-right">{writable && <RowRefresh id={c.creator_id} retry={c.account_status === 'unreadable'} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <p className="p-6 text-center text-sm text-muted">{q ? `No creators match "${q}" here.` : `No ${view === 'all' ? '' : GROUP_LABEL[view].toLowerCase() + ' '}creators.`}</p>}
          </Card>
        </>
      )}
    </div>
  )
}
