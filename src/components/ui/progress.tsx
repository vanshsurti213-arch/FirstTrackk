import { progressPct } from '../../../shared/campaign'
import { num } from '@/lib/format'

/** Progress toward a target. Shows "—" when the value or target is unknown, never a fake 0%. */
export function Progress({ label, value, target }: { label: string; value: number | null; target: number | null }) {
  const pct = progressPct(value, target)
  return (
    <div>
      <div className="flex justify-between text-xs text-muted">
        <span>{label}</span>
        <span className="tabular-nums">{num(value)} / {num(target)}{pct !== null && ` · ${pct}%`}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-brand-soft" role="progressbar" aria-label={label} aria-valuenow={pct ?? undefined} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-brand" style={{ width: `${pct ?? 0}%` }} />
      </div>
    </div>
  )
}
