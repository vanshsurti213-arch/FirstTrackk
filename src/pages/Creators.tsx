import { useState } from 'react'
import { Upload, UserPlus } from 'lucide-react'
import { parseHandles, type ParsedHandles } from '../../shared/handles'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pill } from '@/components/ui/pill'
import { useAddCreators, useCreators, type CreatorRow } from '@/hooks/useCreators'
import { useWorkspace } from '@/hooks/useWorkspace'
import { canWrite } from '@/lib/roles'
import { formatIST, num } from '@/lib/format'

function StatusPill({ c }: { c: CreatorRow }) {
  if (c.account_status === 'unreadable') return <Pill tone="danger">Unreadable</Pill>
  if (c.account_status === 'pending') return <Pill tone="warn">Pending first fetch</Pill>
  return <Pill tone="brand">Readable</Pill>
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

export default function Creators() {
  const { current } = useWorkspace()
  const { data, isLoading, error } = useCreators()
  const [panel, setPanel] = useState<'add' | 'import' | null>(null)
  const writable = canWrite(current?.role)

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
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="p-3">Creator</th><th className="p-3 text-right">Followers</th><th className="p-3 text-right">Media</th>
                <th className="p-3 text-right">Posts tracked</th><th className="p-3">Status</th><th className="p-3">Last updated (IST)</th>
              </tr>
            </thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id} className="border-b border-line/60 last:border-0">
                  <td className="p-3 font-semibold">@{c.ig_handle}</td>
                  <td className="p-3 text-right tabular-nums">{num(c.followers_count)}</td>
                  <td className="p-3 text-right tabular-nums">{num(c.media_count)}</td>
                  <td className="p-3 text-right tabular-nums">{c.last_fetched_at ? num(c.reels[0]?.count ?? 0) : '—'}</td>
                  <td className="p-3">
                    <StatusPill c={c} />
                    {c.account_status !== 'unreadable' && c.last_fetch_status && !['ok'].includes(c.last_fetch_status) && (
                      <span className="ml-2 text-xs text-muted" title="Last refresh did not succeed. The account is not marked Unreadable for this.">retrying ({c.last_fetch_status.replace('_', ' ')})</span>
                    )}
                  </td>
                  <td className="p-3 text-muted">{formatIST(c.last_fetched_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
