import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pill } from '@/components/ui/pill'
import { useQueueStatus } from '@/hooks/useQueue'
import { useSaveSettings, useWorkspaceSettings } from '@/hooks/useAlerts'
import { useWorkspace } from '@/hooks/useWorkspace'
import { isAdmin } from '@/lib/roles'
import { formatIST, num } from '@/lib/format'
import { DEFAULT_IG_BUSINESS_ID } from '../../shared/meta'

const FREQ = [[15, 'Every 15 minutes'], [30, 'Every 30 minutes'], [60, 'Every hour'], [120, 'Every 2 hours'], [360, 'Every 6 hours'], [720, 'Every 12 hours'], [1440, 'Once a day']] as const

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 py-2.5 first:border-0"><span className="text-sm text-muted">{k}</span><span className="text-sm font-semibold">{children}</span></div>
}

function daysLeft(iso: string | null): number | null {
  return iso ? Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000) : null
}

function TokenCard() {
  const q = useQueueStatus()
  const s = q.data
  const t = daysLeft(s?.token_expires_at ?? null)
  const d = daysLeft(s?.data_access_expires_at ?? null)
  const worst = [t, d].filter((x): x is number => x !== null).sort((a, b) => a - b)[0] ?? null
  const tone = s?.token_status === 'error' || s?.token_valid === false || (worst !== null && worst <= 3) ? 'danger' : worst !== null && worst <= 14 ? 'warn' : 'brand'
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between"><h2 className="font-bold">Meta connection</h2>
        {s && <Pill tone={tone}>{s.token_status === 'error' || s.token_valid === false ? 'Token problem' : worst !== null && worst <= 14 ? 'Expiring soon' : s.token_checked_at ? 'Healthy' : 'Not checked yet'}</Pill>}
      </div>
      {q.isLoading && <div className="h-20 animate-pulse rounded-xl bg-line/60" />}
      {q.error && <p role="alert" className="text-sm text-danger">{(q.error as Error).message}</p>}
      {s && (<>
        <Row k="Instagram business account ID">{DEFAULT_IG_BUSINESS_ID}</Row>
        <Row k="Token expires">{s.token_checked_at ? (s.token_expires_at ? `${formatIST(s.token_expires_at)} IST (${t} days)` : 'Does not expire') : '—'}</Row>
        <Row k="Data access expires">{s.data_access_expires_at ? `${formatIST(s.data_access_expires_at)} IST (${d} days)` : '—'}</Row>
        <Row k="Last token check">{formatIST(s.token_checked_at)}{s.token_checked_at ? ' IST' : ''}</Row>
        <Row k="Last Meta response">{s.token_status === 'ok' ? 'Accepted' : s.token_status === 'error' ? 'Rejected the token' : '—'}</Row>
        <p className="mt-2 text-xs text-muted">We warn you at 14, 7, 3 and 1 days. To renew, make a new long-lived token and update the <b>META_ACCESS_TOKEN</b> secret in Supabase. The token itself is never shown here.</p>
      </>)}
    </Card>
  )
}

function HealthCard() {
  const s = useQueueStatus().data
  return (
    <Card className="p-4">
      <h2 className="mb-2 font-bold">API health and queue</h2>
      {s ? (<>
        <Row k="Meta usage">{s.usage_percent === null ? '—' : `${s.usage_percent}%`}</Row>
        <Row k="Calls in the last hour">{num(s.calls_last_hour)} of {num(s.budget_per_hour)} (our own limit)</Row>
        <Row k="Creators waiting to refresh">{num(s.waiting)}</Row>
        <Row k="Status">{s.paused_until ? <Pill tone="warn">Paused until {formatIST(s.paused_until)} IST</Pill> : <Pill tone="brand">Running</Pill>}</Row>
        <Row k="Last refresh run">{formatIST(s.last_tick_at)}{s.last_tick_at ? ' IST' : ''}</Row>
      </>) : <div className="h-20 animate-pulse rounded-xl bg-line/60" />}
    </Card>
  )
}

function Rules() {
  const { current } = useWorkspace()
  const admin = isAdmin(current?.role)
  const { data } = useWorkspaceSettings()
  const save = useSaveSettings()
  const [viral, setViral] = useState<string | null>(null)
  const [noPost, setNoPost] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  if (!data) return <Card className="p-4"><div className="h-24 animate-pulse rounded-xl bg-line/60" /></Card>
  const v = viral ?? String(data.viral_spike_views_per_hour)
  const n = noPost ?? String(data.no_post_days)
  const commit = (patch: Parameters<typeof save.mutate>[0]) => { setErr(null); save.mutate(patch, { onError: (e) => setErr((e as Error).message) }) }
  return (
    <Card className="space-y-3 p-4">
      <h2 className="font-bold">Refresh and alert rules</h2>
      {!admin && <p className="text-xs text-muted">Only Admins can change these.</p>}
      <label className="block text-sm">How often creators are refreshed
        <select disabled={!admin} className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm" value={data.refresh_frequency_minutes} onChange={(e) => commit({ refresh_frequency_minutes: Number(e.target.value) })}>
          {FREQ.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
        </select>
        <span className="text-xs text-muted">Applies to creators who posted recently or have an active campaign. Others refresh less often to save Meta's limit.</span>
      </label>
      <label className="block text-sm">Viral spike: views per hour
        <Input disabled={!admin} inputMode="numeric" value={v} onChange={(e) => setViral(e.target.value)}
          onBlur={() => { const x = Number(v); if (!Number.isInteger(x) || x < 1) return setErr('Viral threshold must be a whole number of views per hour.'); if (x !== data.viral_spike_views_per_hour) commit({ viral_spike_views_per_hour: x }); setViral(null) }} />
      </label>
      <label className="block text-sm">Alert when a creator in an active campaign has not posted for (days)
        <Input disabled={!admin} inputMode="numeric" value={n} onChange={(e) => setNoPost(e.target.value)}
          onBlur={() => { const x = Number(n); if (!Number.isInteger(x) || x < 1 || x > 60) return setErr('Days must be between 1 and 60.'); if (x !== data.no_post_days) commit({ no_post_days: x }); setNoPost(null) }} />
      </label>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {save.isSuccess && !err && <p className="text-xs text-brand">Saved.</p>}
    </Card>
  )
}

function Notifications() {
  return (
    <Card className="p-4">
      <h2 className="mb-1 font-bold">Notifications</h2>
      <p className="text-sm text-muted">Alerts appear in the app (the bell and the Alerts page) and refresh every minute.</p>
      <ul className="mt-2 space-y-1 text-sm">
        <li>Email: <Pill tone="neutral">Coming later</Pill> <span className="text-xs text-muted">needs an email service to be connected</span></li>
        <li>WhatsApp: <Pill tone="neutral">Placeholder</Pill></li>
        <li>Slack: <Pill tone="neutral">Placeholder</Pill></li>
      </ul>
    </Card>
  )
}

export default function SettingsPage() {
  const { current } = useWorkspace()
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Settings</h1>
      <Card className="p-4"><h2 className="font-bold">Workspace</h2><Row k="Name">{current?.name ?? '—'}</Row><Row k="Your role">{current?.role ?? '—'}</Row></Card>
      <div className="grid gap-4 lg:grid-cols-2"><TokenCard /><HealthCard /></div>
      <div className="grid gap-4 lg:grid-cols-2"><Rules /><Notifications /></div>
      <p className="text-xs text-muted">Reminder: Instagram does not give us reach, saves, shares, watch time or demographics. Views can include paid views and combined Instagram and Facebook views for crossposted videos.</p>
      <Button variant="ghost" size="sm" onClick={() => window.scrollTo({ top: 0 })}>Back to top</Button>
    </div>
  )
}
