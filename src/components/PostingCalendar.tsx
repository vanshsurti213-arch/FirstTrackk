import { istDay } from '@/lib/format'

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTH = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', month: 'short' })

/** Day-by-day posting calendar in IST. Each tile shows its date; days with posts are filled and show how many. */
export function PostingCalendar({ postedDays, days = 35 }: { postedDays: string[]; days?: number }) {
  const counts = new Map<string, number>()
  for (const d of postedDays) if (d) counts.set(d, (counts.get(d) ?? 0) + 1)
  const today = istDay()
  const end = new Date(`${today}T00:00:00Z`).getTime()
  const list = Array.from({ length: days }, (_, i) => new Date(end - (days - 1 - i) * 86_400_000))
  const offset = (list[0].getUTCDay() + 6) % 7 // blank tiles so columns line up with Mon..Sun
  const total = [...counts.entries()].filter(([d]) => d >= istDay(list[0])).reduce((s, [, n]) => s + n, 0)

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase text-muted sm:gap-1.5" aria-hidden>
        {WEEK.map((w) => <span key={w}>{w}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1 sm:gap-1.5">
        {Array.from({ length: offset }, (_, i) => <span key={`b${i}`} />)}
        {list.map((d) => {
          const key = d.toISOString().slice(0, 10)
          const n = counts.get(key) ?? 0
          const first = d.getUTCDate() === 1
          return (
            <div key={key} title={`${d.getUTCDate()} ${MONTH.format(d)}${n ? `: ${n} post${n > 1 ? 's' : ''}` : ': no post'}`}
              className={`relative flex aspect-square min-h-9 flex-col items-center justify-center rounded-lg text-xs font-semibold leading-none ${n ? 'bg-brand text-white' : 'bg-line/50 text-muted'} ${key === today ? 'ring-2 ring-ink/70' : ''}`}>
              {(first || key === istDay(list[0])) && <span className="absolute left-1 top-0.5 text-[9px] font-medium uppercase opacity-80">{MONTH.format(d)}</span>}
              <span className="text-sm">{d.getUTCDate()}</span>
              {n > 1 && <span className="absolute bottom-0.5 right-1 text-[9px]">×{n}</span>}
            </div>
          )
        })}
      </div>
      <p className="mt-2 text-xs text-muted">Last {days} days, IST. Filled days have a post{total ? ` (${total} in this window)` : ''}.</p>
    </div>
  )
}
