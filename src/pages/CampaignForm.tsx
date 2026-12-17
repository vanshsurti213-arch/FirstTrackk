import { useState, type FormEvent } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useCampaignWithRules, useSaveCampaign, type BonusTier, type Campaign, type CampaignStatus, type PayoutModel, type PayoutRules } from '@/hooks/useCampaigns'
import { useWorkspace } from '@/hooks/useWorkspace'
import { canWrite } from '@/lib/roles'
import { normaliseHandle } from '../../shared/handles'
import { paiseToInput, parseRupeesToPaise } from '../../shared/money'

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

interface FormState {
  name: string; brand_name: string; brand_instagram: string; status: CampaignStatus
  start_date: string; end_date: string; target_views: string; target_posts: string
  model: PayoutModel; reaction: string; talking_head: string; trial: string; trial_threshold: string
  fixed: string; cpm: string; tiers: { views: string; bonus: string }[]
}

const EMPTY: FormState = {
  name: '', brand_name: '', brand_instagram: '', status: 'draft', start_date: '', end_date: '', target_views: '', target_posts: '',
  model: 'per_format', reaction: '300', talking_head: '500', trial: '300', trial_threshold: '1000', fixed: '', cpm: '', tiers: [],
}

const parseCount = (s: string): number | null => {
  const v = s.replace(/[,\s]/g, '')
  return /^\d{1,12}$/.test(v) ? Number(v) : null
}

function toFormState(d: { campaign: Campaign; rules: PayoutRules }): FormState {
  const { campaign: c, rules: r } = d
  return {
    name: c.name, brand_name: c.brand_name ?? '', brand_instagram: c.brand_instagram ?? '', status: c.status,
    start_date: c.start_date ?? '', end_date: c.end_date ?? '', target_views: c.target_views?.toString() ?? '', target_posts: c.target_posts?.toString() ?? '',
    model: r.model, reaction: paiseToInput(r.reaction_rate_paise), talking_head: paiseToInput(r.talking_head_rate_paise),
    trial: paiseToInput(r.trial_rate_paise), trial_threshold: String(r.trial_threshold_views),
    fixed: paiseToInput(r.fixed_rate_paise), cpm: paiseToInput(r.cpm_paise),
    tiers: r.bonus_tiers.map((t) => ({ views: String(t.views), bonus: paiseToInput(t.bonus_paise) })),
  }
}

export default function CampaignForm() {
  const { id } = useParams()
  const existing = useCampaignWithRules(id)
  if (id && existing.isLoading) return <div className="h-40 animate-pulse rounded-2xl bg-line/60" />
  if (id && !existing.data) return <p role="alert" className="text-danger">Could not load this campaign.</p>
  return <CampaignFormInner key={id ?? 'new'} id={id} initial={existing.data ? toFormState(existing.data) : EMPTY} />
}

function CampaignFormInner({ id, initial }: { id: string | undefined; initial: FormState }) {
  const nav = useNavigate()
  const { current } = useWorkspace()
  const save = useSaveCampaign(id)
  const [f, setF] = useState<FormState>(initial)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((p) => ({ ...p, [k]: v }))

  if (!canWrite(current?.role)) return <p className="text-sm text-muted">Only Admins and Managers can create or edit campaigns.</p>

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const fail = (m: string) => { setError(m) }
    if (!f.name.trim()) return fail('Give the campaign a name.')
    const brandIg = f.brand_instagram.trim() ? normaliseHandle(f.brand_instagram) : null
    if (f.brand_instagram.trim() && !brandIg) return fail('Brand Instagram is not a valid handle.')
    if (f.start_date && f.end_date && f.end_date < f.start_date) return fail('The end date is before the start date.')
    const tv = f.target_views.trim() ? parseCount(f.target_views) : null
    const tp = f.target_posts.trim() ? parseCount(f.target_posts) : null
    if (f.target_views.trim() && tv === null) return fail('Target views must be a whole number.')
    if (f.target_posts.trim() && tp === null) return fail('Target posts must be a whole number.')
    const money = (label: string, s: string, required: boolean): number | null | 'bad' => {
      if (!s.trim()) return required ? 'bad' : null
      const p = parseRupeesToPaise(s)
      if (p === null) { setError(`${label} must be an amount in rupees, like 300 or 300.50.`); return 'bad' }
      return p
    }
    const reaction = money('Reaction rate', f.reaction, true)
    const th = money('Talking Head rate', f.talking_head, true)
    const trial = money('Warm-up rate', f.trial, true)
    const fixed = money('Fixed rate', f.fixed, f.model === 'fixed')
    const cpm = money('CPM', f.cpm, f.model === 'cpm')
    if ([reaction, th, trial, fixed, cpm].includes('bad')) { setError((p) => p ?? 'Check the pay rates: each needs an amount in rupees.'); return }
    const threshold = parseCount(f.trial_threshold)
    if (threshold === null) return fail('Warm-up threshold must be a whole number of views.')
    const tiers: BonusTier[] = []
    for (const t of f.tiers) {
      const views = parseCount(t.views); const bonus = parseRupeesToPaise(t.bonus)
      if (views === null || bonus === null) return fail('Each bonus tier needs a view count and a bonus amount.')
      tiers.push({ views, bonus_paise: bonus })
    }
    tiers.sort((a, b) => a.views - b.views)
    try {
      const newId = await save.mutateAsync({
        campaign: { name: f.name.trim(), brand_name: f.brand_name.trim() || null, brand_instagram: brandIg, status: f.status,
          start_date: f.start_date || null, end_date: f.end_date || null, target_views: tv, target_posts: tp },
        rules: { model: f.model, reaction_rate_paise: reaction as number, talking_head_rate_paise: th as number, trial_rate_paise: trial as number,
          trial_threshold_views: threshold, fixed_rate_paise: fixed as number | null, cpm_paise: cpm as number | null, bonus_tiers: tiers },
      })
      nav(`/app/campaigns/${newId}`)
    } catch (err) { setError((err as Error).message) }
  }

  const mon = 'pl-7'
  // A plain function (not a component) so the input keeps focus while typing.
  const rupee = (k: 'reaction' | 'talking_head' | 'trial' | 'fixed' | 'cpm') => (
    <div className="relative mt-1"><span className="absolute left-3 top-2 text-sm text-muted">₹</span>
      <Input className={mon} inputMode="decimal" value={f[k]} onChange={(e) => set(k, e.target.value)} /></div>
  )

  return (
    <form onSubmit={onSubmit} className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">{id ? 'Edit campaign' : 'Create campaign'}</h1>
      <Card className="grid gap-4 p-5 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Campaign name"><Input className="mt-1" required value={f.name} onChange={(e) => set('name', e.target.value)} /></Field></div>
        <Field label="Brand"><Input className="mt-1" value={f.brand_name} onChange={(e) => set('brand_name', e.target.value)} /></Field>
        <Field label="Brand Instagram" hint="Handle or link"><Input className="mt-1" value={f.brand_instagram} onChange={(e) => set('brand_instagram', e.target.value)} /></Field>
        <Field label="Start date" hint="IST"><Input className="mt-1" type="date" value={f.start_date} onChange={(e) => set('start_date', e.target.value)} /></Field>
        <Field label="End date" hint="IST, inclusive"><Input className="mt-1" type="date" value={f.end_date} onChange={(e) => set('end_date', e.target.value)} /></Field>
        <Field label="Target views"><Input className="mt-1" inputMode="numeric" value={f.target_views} onChange={(e) => set('target_views', e.target.value)} /></Field>
        <Field label="Target posts"><Input className="mt-1" inputMode="numeric" value={f.target_posts} onChange={(e) => set('target_posts', e.target.value)} /></Field>
        <Field label="Status">
          <select className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm" value={f.status} onChange={(e) => set('status', e.target.value as CampaignStatus)}>
            <option value="draft">Draft</option><option value="active">Active</option><option value="paused">Paused</option><option value="ended">Ended</option>
          </select>
        </Field>
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="font-bold">Pay and format rules</h2>
        <Field label="Payout model">
          <select className="mt-1 h-10 w-full rounded-xl border border-line bg-surface px-3 text-sm sm:max-w-xs" value={f.model} onChange={(e) => set('model', e.target.value as PayoutModel)}>
            <option value="per_format">By format (Reaction / Talking Head, plus a warm-up rate)</option>
            <option value="fixed">Fixed per video</option>
            <option value="cpm">CPM (per 1,000 views)</option>
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Reaction">{rupee('reaction')}</Field>
          <Field label="Talking Head">{rupee('talking_head')}</Field>
          <Field label="Warm-up posts (first 2 per creator)" hint="rate">{rupee('trial')}</Field>
          <Field label="Warm-up posts need at least" hint="views"><Input className="mt-1" inputMode="numeric" value={f.trial_threshold} onChange={(e) => set('trial_threshold', e.target.value)} /></Field>
          {f.model === 'fixed' && <Field label="Fixed per video">{rupee('fixed')}</Field>}
          {f.model === 'cpm' && <Field label="CPM" hint="₹ per 1,000 views">{rupee('cpm')}</Field>}
        </div>
        <div>
          <p className="text-sm font-semibold">Bonus tiers <span className="font-normal text-muted">(only the highest tier a video reaches is paid; tiers do not stack)</span></p>
          {f.tiers.map((t, i) => (
            <div key={i} className="mt-2 flex items-center gap-2">
              <Input className="max-w-40" inputMode="numeric" placeholder="Views reached" value={t.views} onChange={(e) => set('tiers', f.tiers.map((x, j) => (j === i ? { ...x, views: e.target.value } : x)))} />
              <div className="relative"><span className="absolute left-3 top-2 text-sm text-muted">₹</span>
                <Input className="max-w-40 pl-7" inputMode="decimal" placeholder="Bonus" value={t.bonus} onChange={(e) => set('tiers', f.tiers.map((x, j) => (j === i ? { ...x, bonus: e.target.value } : x)))} /></div>
              <Button type="button" variant="ghost" size="sm" onClick={() => set('tiers', f.tiers.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => set('tiers', [...f.tiers, { views: '', bonus: '' }])}>Add tier</Button>
        </div>
      </Card>

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : id ? 'Save changes' : 'Create campaign'}</Button>
        <Button asChild variant="ghost"><Link to={id ? `/app/campaigns/${id}` : '/app/campaigns'}>Cancel</Link></Button>
      </div>
    </form>
  )
}
