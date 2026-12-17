import { cn } from '@/lib/utils'

const TONES = {
  neutral: 'bg-line/60 text-muted',
  brand: 'bg-brand-soft text-brand',
  warn: 'bg-amber-100 text-amber-800',
  danger: 'bg-red-100 text-danger',
} as const

export function Pill({ tone = 'neutral', children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold', TONES[tone])}>{children}</span>
}
