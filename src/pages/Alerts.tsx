import { Link } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Pill } from '@/components/ui/pill'
import { useAlerts, useMarkAlertsRead, type AlertRow } from '@/hooks/useAlerts'
import { useWorkspace } from '@/hooks/useWorkspace'
import { canWrite } from '@/lib/roles'
import { formatIST } from '@/lib/format'

const TONE = { info: 'neutral', warning: 'warn', critical: 'danger' } as const

/** Where clicking an alert should lead. */
export function alertLink(a: AlertRow): string | null {
  if (a.type === 'token_expiring' || a.type === 'token_error') return '/app/settings'
  if (a.creator_id) return `/app/creators/${a.creator_id}`
  return null
}

export function AlertItem({ a }: { a: AlertRow }) {
  const to = alertLink(a)
  return (
    <li className={`flex items-start gap-3 py-3 ${a.read_at ? 'opacity-60' : ''}`}>
      <Pill tone={TONE[a.severity]}>{a.severity === 'critical' ? 'Urgent' : a.severity === 'warning' ? 'Watch' : 'Info'}</Pill>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{to ? <Link to={to} className="hover:underline">{a.title}</Link> : a.title}</p>
        {a.body && <p className="text-sm text-muted">{a.body}</p>}
        <p className="text-xs text-muted">{formatIST(a.created_at)} IST</p>
      </div>
      {!a.read_at && <span aria-label="Unread" className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand" />}
    </li>
  )
}

export default function Alerts() {
  const { current } = useWorkspace()
  const { data, isLoading, error } = useAlerts(100)
  const mark = useMarkAlertsRead()
  const unread = (data ?? []).filter((a) => !a.read_at).length
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Alerts</h1>
        {canWrite(current?.role) && <Button variant="outline" size="sm" disabled={unread === 0 || mark.isPending} onClick={() => mark.mutate('all')}>Mark all read</Button>}
      </div>
      {isLoading && <div className="h-24 animate-pulse rounded-xl bg-line/60" />}
      {error && <p role="alert" className="text-danger">Could not load alerts: {(error as Error).message}</p>}
      {data && data.length === 0 && (
        <Card className="p-10 text-center">
          <Bell className="mx-auto text-muted" />
          <h2 className="mt-2 text-lg font-bold">No alerts yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">You are told about new posts, viral spikes, warm-up posts, creators who stop posting, unreadable accounts and the Meta token running out. Each alert appears once.</p>
        </Card>
      )}
      {data && data.length > 0 && <Card className="px-4"><ul className="divide-y divide-line/60">{data.map((a) => <AlertItem key={a.id} a={a} />)}</ul></Card>}
    </div>
  )
}
