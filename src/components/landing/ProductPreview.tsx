// A drawn illustration of the dashboard for the landing page. The numbers are examples, not real data, and it says so.
const POINTS = [12, 18, 16, 27, 33, 31, 44, 52, 49, 63, 71, 84]

function Spark() {
  const w = 300, h = 90
  const max = Math.max(...POINTS)
  const xy = POINTS.map((p, i) => [(i / (POINTS.length - 1)) * w, h - (p / max) * (h - 8) - 4] as const)
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-24 w-full" role="img" aria-label="Example views chart rising over time">
      <defs><linearGradient id="pv" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#0b3bb5" stopOpacity="0.22" /><stop offset="100%" stopColor="#0b3bb5" stopOpacity="0" /></linearGradient></defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill="url(#pv)" />
      <path d={line} fill="none" stroke="#0b3bb5" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

const ROWS = [
  ['@riya.reacts', '2.4L', 'Reaction', 'Approved'],
  ['@studywithmanu', '86K', 'Talking Head', 'Pending'],
  ['@thatnotesgirl', '12K', 'Reaction', 'Paid'],
]

export function ProductPreview() {
  return (
    <div className="relative">
      <div className="absolute -inset-4 -z-10 rounded-[2rem] bg-brand/10 blur-2xl" aria-hidden />
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_20px_60px_rgb(11_59_181/0.18)]">
        <div className="flex items-center gap-1.5 border-b border-line bg-cream px-4 py-2.5" aria-hidden>
          <span className="h-2.5 w-2.5 rounded-full bg-line" /><span className="h-2.5 w-2.5 rounded-full bg-line" /><span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="ml-3 rounded-md bg-surface px-3 py-0.5 text-[11px] text-muted">firsttrackk.app/dashboard</span>
        </div>
        <div className="grid gap-4 p-4 sm:grid-cols-[1fr_1.2fr] sm:p-5">
          <div className="grid grid-cols-2 gap-3">
            {[['Total views', '18.4L'], ['Posts', '312'], ['Creators', '48'], ['Warm-up pending', '3']].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-line p-3"><p className="text-[10px] uppercase tracking-wide text-muted">{k}</p><p className="text-xl font-extrabold tabular-nums">{v}</p></div>
            ))}
          </div>
          <div className="rounded-xl border border-line p-3">
            <p className="text-xs font-semibold">Views over time</p>
            <Spark />
          </div>
          <div className="sm:col-span-2">
            <div className="overflow-hidden rounded-xl border border-line text-xs">
              <div className="grid grid-cols-4 bg-cream px-3 py-2 font-semibold text-muted"><span>Creator</span><span className="text-right">Views</span><span>Format</span><span>Payout</span></div>
              {ROWS.map(([a, b, c, d]) => (
                <div key={a} className="grid grid-cols-4 items-center border-t border-line px-3 py-2"><span className="font-semibold">{a}</span><span className="text-right tabular-nums">{b}</span><span>{c}</span>
                  <span><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${d === 'Paid' ? 'bg-brand text-white' : 'bg-brand-soft text-brand'}`}>{d}</span></span></div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] text-muted">Illustration with example numbers</p>
    </div>
  )
}
