import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pill } from '@/components/ui/pill'
import { useCampaignAccess, useCreateShareLink, useRevokeShareLink, useShareLinks, useTeam, useToggleAccess } from '@/hooks/useTeam'
import { useWorkspace } from '@/hooks/useWorkspace'
import { canWrite } from '@/lib/roles'
import { formatIST } from '@/lib/format'

function BrandViewers({ campaignId, writable }: { campaignId: string; writable: boolean }) {
  const team = useTeam()
  const access = useCampaignAccess(campaignId)
  const toggle = useToggleAccess(campaignId)
  const viewers = (team.data ?? []).filter((m) => m.role === 'brand_viewer')
  return (
    <Card className="p-4">
      <h3 className="font-bold">Brand viewers</h3>
      <p className="text-xs text-muted">A Brand Viewer logs in and sees only the campaigns you tick here: totals, creators and posts. No payouts, notes or other campaigns.</p>
      {viewers.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No Brand Viewers yet. <Link to="/app/team" className="text-brand hover:underline">Invite one on the Team page</Link>.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line/60 text-sm">
          {viewers.map((m) => (
            <li key={m.id} className="flex items-center justify-between py-2">
              <span>{m.full_name || m.email || 'Invited user'} <span className="text-muted">{m.full_name ? m.email : ''}</span></span>
              <label className="flex items-center gap-2"><input type="checkbox" disabled={!writable || toggle.isPending || access.isLoading} checked={access.data?.has(m.user_id) ?? false}
                onChange={(e) => toggle.mutate({ userId: m.user_id, on: e.target.checked })} /> Can see this campaign</label>
            </li>
          ))}
        </ul>
      )}
      {toggle.error && <p role="alert" className="mt-2 text-sm text-danger">{(toggle.error as Error).message}</p>}
    </Card>
  )
}

export function CampaignSharing({ campaignId }: { campaignId: string }) {
  const { current } = useWorkspace()
  const writable = canWrite(current?.role)
  const links = useShareLinks(campaignId)
  const create = useCreateShareLink(campaignId)
  const revoke = useRevokeShareLink(campaignId)
  const [days, setDays] = useState(7)
  const [label, setLabel] = useState('')
  const [fresh, setFresh] = useState<{ url: string; expires_at: string } | null>(null)
  const [copied, setCopied] = useState(false)

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <h3 className="font-bold">Share link</h3>
        <p className="text-xs text-muted">Anyone with the link can see this campaign's report without logging in. It shows totals, creators and posts only. It stops working on the date you choose, and you can switch it off any time.</p>
        {writable && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-sm">Lasts<select className="mt-1 block h-10 rounded-xl border border-line bg-surface px-3 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={1}>1 day</option><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></select></label>
            <label className="text-sm">Note (optional)<Input className="mt-1 w-56" maxLength={80} placeholder="For the Acme team" value={label} onChange={(e) => setLabel(e.target.value)} /></label>
            <Button disabled={create.isPending} onClick={() => create.mutate({ days, label }, { onSuccess: (r) => { setFresh({ url: `${window.location.origin}/share/${r.token}`, expires_at: r.expires_at }); setCopied(false); setLabel('') } })}>
              {create.isPending ? 'Creating…' : 'Create link'}</Button>
          </div>
        )}
        {create.error && <p role="alert" className="text-sm text-danger">{(create.error as Error).message}</p>}
        {fresh && (
          <div className="rounded-xl border border-brand/30 bg-brand-soft p-3 text-sm">
            <p className="font-semibold">Copy this link now. For safety it is shown only once.</p>
            <div className="mt-2 flex gap-2">
              <Input readOnly value={fresh.url} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" />
              <Button variant="outline" onClick={async () => { await navigator.clipboard.writeText(fresh.url); setCopied(true) }}><Copy size={14} /> {copied ? 'Copied' : 'Copy'}</Button>
            </div>
            <p className="mt-1 text-xs text-muted">Works until {formatIST(fresh.expires_at)} IST.</p>
          </div>
        )}
      </Card>

      <Card className="overflow-x-auto">
        <h3 className="p-4 pb-0 font-bold">Links for this campaign</h3>
        {links.isLoading && <div className="m-4 h-12 animate-pulse rounded-xl bg-line/60" />}
        {links.data && links.data.length === 0 && <p className="p-4 text-sm text-muted">No links yet.</p>}
        {links.data && links.data.length > 0 && (
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted"><tr><th className="p-3">Note</th><th className="p-3">Created (IST)</th><th className="p-3">Expires (IST)</th><th className="p-3 text-right">Views</th><th className="p-3">Last opened</th><th className="p-3">Status</th><th className="p-3" /></tr></thead>
            <tbody>{links.data.map((l) => {
              const live = !l.revoked_at && new Date(l.expires_at) > new Date()
              return (
                <tr key={l.id} className="border-t border-line/60">
                  <td className="p-3">{l.label || '—'}</td><td className="p-3 whitespace-nowrap">{formatIST(l.created_at)}</td><td className="p-3 whitespace-nowrap">{formatIST(l.expires_at)}</td>
                  <td className="p-3 text-right tabular-nums">{l.view_count}</td><td className="p-3 whitespace-nowrap">{formatIST(l.last_viewed_at)}</td>
                  <td className="p-3"><Pill tone={live ? 'brand' : 'neutral'}>{l.revoked_at ? 'Turned off' : live ? 'Active' : 'Expired'}</Pill></td>
                  <td className="p-3 text-right">{writable && live && <Button size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => { if (confirm('Turn this link off? Anyone using it loses access immediately.')) revoke.mutate(l.id) }}>Turn off</Button>}</td>
                </tr>
              )
            })}</tbody>
          </table>
        )}
        {revoke.error && <p role="alert" className="p-4 text-sm text-danger">{(revoke.error as Error).message}</p>}
      </Card>

      <BrandViewers campaignId={campaignId} writable={writable} />
    </div>
  )
}
