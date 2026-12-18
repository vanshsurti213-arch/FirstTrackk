import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Pill } from '@/components/ui/pill'
import { useAccessRequests, useDecideAccess, useIsPlatformAdmin, type AccessRequest } from '@/hooks/useAccess'

const TABS: AccessRequest['status'][] = ['pending', 'approved', 'rejected']
const fmt = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) + ' IST'

export default function Access() {
  const admin = useIsPlatformAdmin()
  const list = useAccessRequests()
  const decide = useDecideAccess()
  const [tab, setTab] = useState<AccessRequest['status']>('pending')
  if (admin.isLoading) return <p className="text-muted">Loading…</p>
  if (!admin.data) return <p className="text-muted">You do not have access to this page.</p>
  const rows = (list.data ?? []).filter((r) => r.status === tab)
  const count = (s: string) => (list.data ?? []).filter((r) => r.status === s).length

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Access requests</h1>
        <p className="text-sm text-muted">FirstTrackk is invite-only. Only emails you approve can create an account, with email or Google. People you invite from Team are approved automatically.</p>
      </div>
      <div className="flex gap-2" role="tablist">
        {TABS.map((t) => (
          <Button key={t} role="tab" aria-selected={tab === t} size="sm" variant={tab === t ? 'primary' : 'outline'} onClick={() => setTab(t)}>
            {t[0].toUpperCase() + t.slice(1)} ({count(t)})
          </Button>
        ))}
      </div>
      {decide.error && <p role="alert" className="text-sm text-danger">{(decide.error as Error).message}</p>}
      <Card className="divide-y divide-line">
        {list.isLoading && <p className="p-4 text-muted">Loading…</p>}
        {!list.isLoading && rows.length === 0 && <p className="p-4 text-muted">Nobody here.</p>}
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{r.full_name || '—'} <span className="font-normal text-muted">· {r.email}</span></p>
              {r.note && <p className="text-sm text-muted">{r.note}</p>}
              <p className="text-xs text-muted">Requested {fmt(r.created_at)}{r.decided_at ? ` · decided ${fmt(r.decided_at)}` : ''}</p>
            </div>
            <Pill>{r.status}</Pill>
            {r.status !== 'approved' && <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, status: 'approved' })}>Approve</Button>}
            {r.status === 'pending' && <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, status: 'rejected' })}>Reject</Button>}
            {r.status === 'approved' && <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, status: 'rejected' })}>Revoke</Button>}
          </div>
        ))}
      </Card>
      <p className="text-xs text-muted">Revoking stops new sign-ups. It does not remove someone who already has an account.</p>
    </div>
  )
}
