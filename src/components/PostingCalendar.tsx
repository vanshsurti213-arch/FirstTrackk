import { useState } from 'react'
import { istDay, num } from '@/lib/format'

export interface CalendarPost { id: string; posted_at: string | null; caption: string | null; permalink: string | null; latest_views: number | null }

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const weekdayOf = (iso: string) => (new Date(`${istDay(iso)}T00:00:00Z`).getUTCDay() + 6) % 7 // Mon = 0, in IST
const dateFmt = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
const timeFmt = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true })

/**
 * Which days of the week this creator posts on. One tile per weekday; the darker the blue, the more posts landed on that
 * weekday over the period covered. Click a day to see the reels posted on it, with date and time (IST).
 */
export function PostingCalendar({ posts }: { posts: CalendarPost[] }) {
  const [sel, setSel] = useState<number | null>(null)
  const dated = posts.filter((p) => p.posted_at)
  const byDay: CalendarPost[][] = WEEK.map(() => [])
  for (const p of dated) byDay[weekdayOf(p.posted_at!)].push(p)
  const max = Math.max(1, ...byDay.map((d) => d.length))
  const times = dated.map((p) => new Date(p.posted_at!).getTime())
  const span = times.length ? `${dateFmt.format(Math.min(...times))} to ${dateFmt.format(Math.max(...times))}` : null
  const chosen = sel === null ? [] : [...byDay[sel]].sort((a, b) => b.posted_at!.localeCompare(a.posted_at!))

  if (dated.length === 0) return <p className="text-sm text-muted">No posts yet, so there is no pattern to show.</p>
  return (
    <div>
      <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Posts by day of week">
        {WEEK.map((w, i) => {
          const n = byDay[i].length
          const strength = n / max
          const dark = strength > 0.55
          return (
            <button key={w} type="button" aria-pressed={sel === i} aria-label={`${FULL[i]}: ${n} post${n === 1 ? '' : 's'}`}
              onClick={() => setSel(sel === i ? null : i)}
              style={{ backgroundColor: n ? `rgb(11 59 181 / ${(0.12 + 0.88 * strength).toFixed(2)})` : undefined }}
              className={`flex aspect-[3/4] min-h-16 flex-col items-center justify-center rounded-xl text-xs font-semibold outline-offset-2 transition ${n ? (dark ? 'text-white' : 'text-brand') : 'bg-line/50 text-muted'} ${sel === i ? 'ring-2 ring-ink' : 'hover:ring-2 hover:ring-brand/40'}`}>
              <span className="uppercase">{w}</span>
              <span className="mt-1 text-lg font-extrabold leading-none tabular-nums">{n}</span>
              <span className="text-[10px] font-medium opacity-80">{n === 1 ? 'post' : 'posts'}</span>
            </button>
          )
        })}
      </div>
      <p className="mt-2 text-xs text-muted">Darker means more posts on that day. Based on {dated.length} post{dated.length === 1 ? '' : 's'}{span ? `, ${span}` : ''}. Tap a day to see them.</p>

      {sel !== null && (
        <div className="mt-3 rounded-xl border border-line p-3">
          <p className="text-sm font-bold">{FULL[sel]}: {chosen.length} post{chosen.length === 1 ? '' : 's'}</p>
          {chosen.length === 0 ? <p className="mt-1 text-sm text-muted">Nothing was posted on a {FULL[sel]}.</p> : (
            <ul className="mt-2 max-h-72 divide-y divide-line/60 overflow-y-auto text-sm">
              {chosen.map((p) => (
                <li key={p.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
                  <span className="whitespace-nowrap font-semibold">{dateFmt.format(new Date(p.posted_at!))}</span>
                  <span className="whitespace-nowrap text-muted">{timeFmt.format(new Date(p.posted_at!))} IST</span>
                  <span className="min-w-0 flex-1 truncate">{p.permalink ? <a className="text-brand hover:underline" href={p.permalink} target="_blank" rel="noreferrer">{p.caption?.slice(0, 70) || 'Open reel'}</a> : p.caption?.slice(0, 70) || '—'}</span>
                  <span className="tabular-nums text-muted">{num(p.latest_views)} views</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
