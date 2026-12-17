import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pill } from '@/components/ui/pill'
import { useWorkspace } from '@/hooks/useWorkspace'
import {
  usePaymentContacts, usePaymentDetails, usePayoutData, usePayoutEdit, useApprove, useSavePaymentDetails, useWithdraw,
  type PaymentDetails, type PayoutReel, type PayoutRow,
} from '@/hooks/usePayouts'
import { canWrite, isAdmin } from '@/lib/roles'
import { formatIST, num } from '@/lib/format'
import { toCsv } from '../../../shared/csv'
import { formatPaise, paiseToInput, parseRupeesToPaise } from '../../../shared/money'
import { calcPayout, payable, REASON_TEXT, summarizeByCreator } from '../../../shared/payout'

const STATUS_LABEL = { approved: 'Approved', paid: 'Paid', partly_paid: 'Partly paid' } as const

function TdsInput({ row, disabled }: { row: PayoutRow; disabled: boolean }) {
  const edit = usePayoutEdit()
  const [v, setV] = useState(paiseToInput(row.tds_paise))
  const [err, setErr] = useState<string | null>(null)
  return (
    <div>
      <Input disabled={disabled} className="h-8 w-24 text-right" inputMode="decimal" aria-label="TDS in rupees" value={v} onChange={(e) => { setV(e.target.value); setErr(null) }}
        onBlur={() => {
          const p = v.trim() === '' ? 0 : parseRupeesToPaise(v)
          if (p === null) return setErr('Enter a rupee amount')
          if (p > row.amount_paise + row.bonus_paise) return setErr('More than the payout')
          if (p !== row.tds_paise) edit.mutate({ ids: [row.id], patch: { tds_paise: p } }, { onError: (e) => setErr((e as Error).message) })
        }} />
      {err && <p role="alert" className="text-xs text-danger">{err}</p>}
    </div>
  )
}

function DetailsModal({ creatorId, handle, onClose }: { creatorId: string; handle: string; onClose: () => void }) {
  const q = usePaymentDetails(creatorId)
  const save = useSavePaymentDetails()
  const [d, setD] = useState<PaymentDetails | null>(null)
  const cur = d ?? q.data ?? null
  const f = (k: keyof PaymentDetails, label: string, ph: string) => (
    <label className="block text-sm">{label}<Input value={cur?.[k] ?? ''} placeholder={ph} autoComplete="off" onChange={(e) => setD({ ...(cur as PaymentDetails), [k]: e.target.value })} /></label>
  )
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/30 p-4" onClick={onClose}>
      <Card className="w-full max-w-md space-y-3 p-5" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold">Payment details: @{handle}</h3>
        <p className="text-xs text-muted">Only Admins can see this. PAN and bank details are stored encrypted.</p>
        {q.isLoading && <p className="text-sm text-muted">Loading…</p>}
        {q.error && <p role="alert" className="text-sm text-danger">{(q.error as Error).message}</p>}
        {cur && (<>
          {f('upi_id', 'UPI ID', 'name@bank')}{f('pan', 'PAN', 'ABCDE1234F')}{f('gst', 'GST number (if any)', '15 characters')}{f('bank', 'Bank account and IFSC', 'Account number, IFSC')}
        </>)}
        {save.error && <p role="alert" className="text-sm text-danger">{(save.error as Error).message}</p>}
        {save.isSuccess && !d && <p className="text-sm text-brand">Saved.</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button disabled={!d || save.isPending} onClick={() => save.mutate({ creatorId, d: d! }, { onSuccess: () => setD(null) })}>{save.isPending ? 'Saving…' : 'Save'}</Button>
        </div>
      </Card>
    </div>
  )
}

export function CampaignPayouts({ campaignId, campaignName }: { campaignId: string; campaignName: string }) {
  const { current } = useWorkspace()
  const writable = canWrite(current?.role)
  const admin = isAdmin(current?.role)
  const { data, isLoading, error } = usePayoutData(campaignId)
  const contacts = usePaymentContacts(admin)
  const approve = useApprove(campaignId)
  const edit = usePayoutEdit()
  const withdraw = useWithdraw()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [details, setDetails] = useState<{ id: string; handle: string } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const view = useMemo(() => {
    if (!data) return null
    const byReel = new Map(data.payouts.map((p) => [p.reel_id, p]))
    const rows = data.reels.map((r: PayoutReel) => {
      const p = byReel.get(r.id) ?? null
      return { r, p, calc: p ? null : calcPayout(r, data.rules, data.creatorRates.get(r.creator_id) ?? null) }
    })
    const handles = new Map(data.reels.map((r) => [r.creator_id, r.ig_handle]))
    return { rows, handles, totals: summarizeByCreator(data.payouts) }
  }, [data])

  if (isLoading) return <div className="h-32 animate-pulse rounded-xl bg-line/60" />
  if (error) return <p role="alert" className="text-danger">Could not load payouts: {(error as Error).message}</p>
  if (!view || !data) return null

  const pending = view.rows.filter((x) => !x.p && x.calc?.ok)
  const pendingTotal = pending.reduce((s, x) => s + (x.calc && x.calc.ok ? x.calc.amount_paise + x.calc.bonus_paise : 0), 0)
  const sum = (st: 'approved' | 'paid') => data.payouts.filter((p) => p.status === st).reduce((s, p) => s + payable(p.amount_paise, p.bonus_paise, p.tds_paise), 0)
  const busy = approve.isPending || edit.isPending || withdraw.isPending
  const fail = (e: unknown) => setMsg((e as Error).message)

  const approveRows = (xs: typeof pending) => {
    setMsg(null)
    approve.mutate(xs.map((x) => { const c = x.calc as Extract<typeof x.calc, { ok: true }>; return { reel_id: x.r.id, creator_id: x.r.creator_id, views: c.views, amount_paise: c.amount_paise, bonus_paise: c.bonus_paise } }),
      { onSuccess: () => setPicked(new Set()), onError: fail })
  }
  const pickedPending = pending.filter((x) => picked.has(x.r.id))
  const pickedPay = view.rows.filter((x) => x.p && picked.has(x.r.id)).map((x) => x.p!)
  const pickedApproved = pickedPay.filter((p) => p.status === 'approved')

  const exportCsv = () => {
    const head = ['Creator', 'Approved videos', 'Views', 'Earned (INR)', 'Bonus (INR)', 'TDS (INR)', 'Payable (INR)', 'Status', 'Invoice', ...(admin ? ['UPI', 'GST'] : [])]
    const inv = (id: string) => { const s = new Set(data.payouts.filter((p) => p.creator_id === id).map((p) => p.invoice_status)); return s.size === 1 ? [...s][0] : s.size ? 'mixed' : '' }
    const body = view.totals.map((t) => {
      const c = contacts.data?.get(t.creator_id)
      return [`@${view.handles.get(t.creator_id) ?? ''}`, t.videos, t.views, t.earned_paise / 100, t.bonus_paise / 100, t.tds_paise / 100, t.payable_paise / 100, STATUS_LABEL[t.status], inv(t.creator_id),
        ...(admin ? [c?.upi_id ?? '', c?.gst ?? ''] : [])]
    })
    const blob = new Blob(['\uFEFF' + toCsv([head, ...body])], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `payouts-${campaignName.replace(/[^\w-]+/g, '_')}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const st = (x: (typeof view.rows)[number]) => x.p
    ? <Pill tone={x.p.status === 'paid' ? 'brand' : 'warn'}>{x.p.status === 'paid' ? 'Paid' : 'Approved'}</Pill>
    : x.calc?.ok ? <Pill tone="neutral">Pending</Pill>
    : <span className="text-xs text-muted">{x.calc ? REASON_TEXT[x.calc.reason] : '—'}</span>

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[['Pending approval', formatPaise(pendingTotal), `${pending.length} posts`], ['Approved, to pay', formatPaise(sum('approved')), 'after TDS'], ['Paid', formatPaise(sum('paid')), 'after TDS'], ['Rule', data.rules.model === 'per_format' ? 'Per format' : data.rules.model === 'fixed' ? 'Fixed per video' : 'CPM', 'edit in the campaign form']].map(([k, v, s]) => (
          <Card key={k} className="p-4"><p className="text-xs uppercase tracking-wide text-muted">{k}</p><p className="mt-1 text-xl font-extrabold tabular-nums">{v}</p><p className="text-xs text-muted">{s}</p></Card>
        ))}
      </div>

      <Card className="overflow-x-auto">
        <div className="flex items-center justify-between p-4 pb-2">
          <h3 className="font-bold">Per creator (approved and paid posts only)</h3>
          <Button variant="outline" size="sm" disabled={view.totals.length === 0} onClick={exportCsv}><Download size={14} /> Export CSV</Button>
        </div>
        {view.totals.length === 0 ? <p className="p-4 pt-0 text-sm text-muted">Nothing approved yet. Approve posts below and they are counted here.</p> : (
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted"><tr><th className="p-3">Creator</th><th className="p-3 text-right">Videos</th><th className="p-3 text-right">Views</th><th className="p-3 text-right">Earned</th><th className="p-3 text-right">Bonus</th><th className="p-3 text-right">TDS</th><th className="p-3 text-right">Payable</th><th className="p-3">Status</th>{admin && <th className="p-3" />}</tr></thead>
            <tbody>
              {view.totals.map((t) => (
                <tr key={t.creator_id} className="border-t border-line/60">
                  <td className="p-3 font-semibold">@{view.handles.get(t.creator_id) ?? '—'}</td>
                  <td className="p-3 text-right tabular-nums">{t.videos}</td><td className="p-3 text-right tabular-nums">{num(t.views)}</td>
                  <td className="p-3 text-right tabular-nums">{formatPaise(t.earned_paise)}</td><td className="p-3 text-right tabular-nums">{formatPaise(t.bonus_paise)}</td>
                  <td className="p-3 text-right tabular-nums">{formatPaise(t.tds_paise)}</td><td className="p-3 text-right font-bold tabular-nums">{formatPaise(t.payable_paise)}</td>
                  <td className="p-3"><Pill tone={t.status === 'paid' ? 'brand' : 'warn'}>{STATUS_LABEL[t.status]}</Pill></td>
                  {admin && <td className="p-3"><Button size="sm" variant="ghost" onClick={() => setDetails({ id: t.creator_id, handle: view.handles.get(t.creator_id) ?? '' })}>Payment details</Button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card className="overflow-x-auto">
        <div className="flex flex-wrap items-center gap-2 p-4 pb-2">
          <h3 className="mr-auto font-bold">Posts</h3>
          {writable && <>
            <Button size="sm" disabled={busy || pending.length === 0} onClick={() => { if (confirm(`Approve ${pending.length} posts for ${formatPaise(pendingTotal)}? Views and amounts are frozen once approved.`)) approveRows(pending) }}>Approve all pending ({pending.length})</Button>
            <Button size="sm" variant="outline" disabled={busy || pickedPending.length === 0} onClick={() => approveRows(pickedPending)}>Approve selected</Button>
            <Button size="sm" variant="outline" disabled={busy || pickedApproved.length === 0} onClick={() => { if (confirm('Mark as paid? A paid payout cannot be changed.')) edit.mutate({ ids: pickedApproved.map((p) => p.id), patch: { status: 'paid' } }, { onSuccess: () => setPicked(new Set()), onError: fail }) }}>Mark paid</Button>
            <Button size="sm" variant="ghost" disabled={busy || pickedApproved.length === 0} onClick={() => withdraw.mutate(pickedApproved.map((p) => p.id), { onSuccess: () => setPicked(new Set()), onError: fail })}>Withdraw approval</Button>
          </>}
        </div>
        {msg && <p role="alert" className="px-4 pb-2 text-sm text-danger">{msg}</p>}
        {view.rows.length === 0 ? <p className="p-4 pt-0 text-sm text-muted">No posts are assigned to this campaign yet.</p> : (
          <table className="w-full min-w-[980px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted"><tr>{writable && <th className="p-3" />}<th className="p-3">Post</th><th className="p-3">Creator</th><th className="p-3">Posted (IST)</th><th className="p-3 text-right">Views</th><th className="p-3 text-right">Amount</th><th className="p-3 text-right">Bonus</th><th className="p-3 text-right">TDS</th><th className="p-3 text-right">Payable</th><th className="p-3">Invoice</th><th className="p-3">Status</th></tr></thead>
            <tbody>
              {view.rows.map((x) => {
                const amt = x.p ? x.p.amount_paise : x.calc?.ok ? x.calc.amount_paise : null
                const bon = x.p ? x.p.bonus_paise : x.calc?.ok ? x.calc.bonus_paise : null
                const selectable = Boolean(x.p) || Boolean(x.calc?.ok)
                return (
                  <tr key={x.r.id} className="border-t border-line/60">
                    {writable && <td className="p-3"><input type="checkbox" aria-label="Select post" disabled={!selectable || (x.p?.status === 'paid')} checked={picked.has(x.r.id)} onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(x.r.id)) n.delete(x.r.id); else n.add(x.r.id); return n })} /></td>}
                    <td className="max-w-xs truncate p-3">{x.r.permalink ? <a className="text-brand hover:underline" href={x.r.permalink} target="_blank" rel="noreferrer">{x.r.caption?.slice(0, 60) || 'Open'}</a> : x.r.caption?.slice(0, 60) || '—'}</td>
                    <td className="p-3">@{x.r.ig_handle}{x.r.warmup && <span className="ml-1" title="One of the creator's first 2 posts in this campaign. It must reach the view threshold before it can be approved."><Pill tone="brand">Warm-up {x.r.post_no}/2</Pill></span>}</td><td className="p-3 whitespace-nowrap">{formatIST(x.r.posted_at)}</td>
                    <td className="p-3 text-right tabular-nums" title={x.p ? 'Frozen at approval' : 'Live'}>{num(x.p ? x.p.views_frozen : x.r.latest_views)}</td>
                    <td className="p-3 text-right tabular-nums">{formatPaise(amt)}</td><td className="p-3 text-right tabular-nums">{formatPaise(bon)}</td>
                    <td className="p-3 text-right">{x.p ? <TdsInput key={x.p.tds_paise} row={x.p} disabled={!writable || x.p.status === 'paid'} /> : '—'}</td>
                    <td className="p-3 text-right font-semibold tabular-nums">{x.p ? formatPaise(payable(x.p.amount_paise, x.p.bonus_paise, x.p.tds_paise)) : amt === null ? '—' : formatPaise(amt + (bon ?? 0))}</td>
                    <td className="p-3">{x.p ? (
                      <select aria-label="Invoice status" disabled={!writable} className="h-8 rounded-lg border border-line bg-surface px-1 text-xs" value={x.p.invoice_status}
                        onChange={(e) => edit.mutate({ ids: [x.p!.id], patch: { invoice_status: e.target.value as PayoutRow['invoice_status'] } }, { onError: fail })}>
                        <option value="none">None</option><option value="requested">Requested</option><option value="received">Received</option>
                      </select>) : '—'}</td>
                    <td className="p-3">{st(x)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Card>
      {details && <DetailsModal creatorId={details.id} handle={details.handle} onClose={() => setDetails(null)} />}
    </div>
  )
}
