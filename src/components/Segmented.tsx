import { cn } from '@/lib/utils'

export interface SegmentOption<T extends string> { value: T; label: string; title?: string }

/** One-click choice. Click the chosen option again to clear it. Much quicker than a dropdown for two or three options. */
export function Segmented<T extends string>({ value, options, onChange, disabled, label, className }: {
  value: T | null; options: SegmentOption<T>[]; onChange: (v: T | null) => void; disabled?: boolean; label: string; className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn('inline-flex overflow-hidden rounded-lg border border-line bg-surface text-xs font-semibold', disabled && 'opacity-60', className)}>
      {options.map((o, i) => {
        const on = value === o.value
        return (
          <button key={o.value} type="button" disabled={disabled} aria-pressed={on} title={o.title}
            onClick={() => onChange(on ? null : o.value)}
            className={cn('h-8 whitespace-nowrap px-2.5 transition-colors', i > 0 && 'border-l border-line',
              on ? 'bg-brand text-white' : value === null ? 'text-ink hover:bg-brand-soft' : 'text-muted hover:bg-brand-soft hover:text-ink')}>
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
