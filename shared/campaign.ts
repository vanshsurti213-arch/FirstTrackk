// Pure campaign logic shared by the UI, scripts and tests.

export interface ReelLite {
  id: string
  creator_id: string
  posted_at: string | null
  latest_views: number | null
}

/** Date-only campaign bounds are IST calendar days. */
export const istDayStart = (d: string) => new Date(`${d}T00:00:00+05:30`).getTime()
export const istDayEnd = (d: string) => new Date(`${d}T23:59:59.999+05:30`).getTime()

/**
 * Auto-suggest: reels by the campaign's creators, posted inside the campaign dates (IST),
 * that the user has not already assigned or excluded.
 */
export function suggestReels<T extends ReelLite>(
  reels: T[],
  opts: { creatorIds: Set<string>; startDate: string | null; endDate: string | null; decided: Set<string> },
): T[] {
  const lo = opts.startDate ? istDayStart(opts.startDate) : -Infinity
  const hi = opts.endDate ? istDayEnd(opts.endDate) : Infinity
  return reels.filter((r) => {
    if (!opts.creatorIds.has(r.creator_id) || opts.decided.has(r.id) || !r.posted_at) return false
    const t = new Date(r.posted_at).getTime()
    return t >= lo && t <= hi
  })
}

/** Sum of known views. Null values are skipped; if nothing is known the result is null, not 0. */
export function sumViews(reels: { latest_views: number | null }[]): number | null {
  let total: number | null = null
  for (const r of reels) if (r.latest_views !== null) total = (total ?? 0) + r.latest_views
  return total
}

export interface LeaderRow {
  creator_id: string
  posts: number
  views: number | null
  avgViews: number | null
}

export function leaderboard(reels: { creator_id: string; latest_views: number | null }[]): LeaderRow[] {
  const by = new Map<string, { posts: number; known: number; views: number | null }>()
  for (const r of reels) {
    const e = by.get(r.creator_id) ?? { posts: 0, known: 0, views: null }
    e.posts++
    if (r.latest_views !== null) { e.known++; e.views = (e.views ?? 0) + r.latest_views }
    by.set(r.creator_id, e)
  }
  return [...by.entries()]
    .map(([creator_id, e]) => ({ creator_id, posts: e.posts, views: e.views, avgViews: e.views === null ? null : Math.round(e.views / e.known) }))
    .sort((a, b) => (b.views ?? -1) - (a.views ?? -1))
}

/** Progress 0..100 for a progress bar. Null when there is no value or no usable target. */
export function progressPct(value: number | null, target: number | null): number | null {
  if (value === null || target === null || target <= 0) return null
  return Math.min(100, Math.round((value / target) * 100))
}
