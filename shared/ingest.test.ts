import { describe, expect, it } from 'vitest'
import { planMisses, type ExistingReel } from './ingest'

const reel = (id: string, posted: string | null, missed = 0, status: ExistingReel['status'] = 'active'): ExistingReel => ({
  id, ig_media_id: id, status, missed_fetches: missed, posted_at: posted, latest_views: 100, latest_likes: null, latest_comments: null,
})

describe('planMisses', () => {
  it('first miss only counts, second miss archives', () => {
    const r = reel('a', '2026-12-01T00:00:00Z')
    expect(planMisses([r], new Set(), true, '2026-11-01T00:00:00Z')).toEqual([{ id: 'a', missed_fetches: 1, status: 'active' }])
    const r2 = reel('a', '2026-12-01T00:00:00Z', 1)
    expect(planMisses([r2], new Set(), true, null)[0].status).toBe('archived_or_removed')
  })
  it('a reel seen this time is not a miss', () => {
    expect(planMisses([reel('a', '2026-12-01T00:00:00Z', 1)], new Set(['a']), true, null)).toEqual([])
  })
  it('ignores reels older than the fetched window when the fetch was incomplete', () => {
    const old = reel('old', '2026-01-01T00:00:00Z', 1)
    expect(planMisses([old], new Set(), false, '2026-10-01T00:00:00Z')).toEqual([])
  })
  it('counts reels inside the window of an incomplete fetch', () => {
    const inside = reel('in', '2026-11-01T00:00:00Z', 1)
    expect(planMisses([inside], new Set(), false, '2026-10-01T00:00:00Z')[0].status).toBe('archived_or_removed')
  })
  it('does not touch reels already archived', () => {
    expect(planMisses([reel('x', '2026-12-01T00:00:00Z', 2, 'archived_or_removed')], new Set(), true, null)).toEqual([])
  })
  it('skips unknown-date reels on incomplete fetches', () => {
    expect(planMisses([reel('n', null, 1)], new Set(), false, '2026-10-01T00:00:00Z')).toEqual([])
  })
})
