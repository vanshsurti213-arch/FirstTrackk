import { describe, expect, it } from 'vitest'
import { leaderboard, progressPct, sumViews, suggestReels } from './campaign'
import { formatPaise, paiseToInput, parseRupeesToPaise } from './money'
import { escapeCell, toCsv } from './csv'

describe('money', () => {
  it('parses rupees to integer paise without float error', () => {
    expect(parseRupeesToPaise('300')).toBe(30000)
    expect(parseRupeesToPaise('₹1,250.75')).toBe(125075)
    expect(parseRupeesToPaise('0.1')).toBe(10)
    expect(parseRupeesToPaise('19.99')).toBe(1999)
  })
  it('rejects junk and negatives', () => {
    for (const bad of ['', 'abc', '-5', '1.234', '1e3', '=1+1']) expect(parseRupeesToPaise(bad)).toBeNull()
  })
  it('formats with Indian grouping and em dash for null', () => {
    expect(formatPaise(30000)).toBe('₹300')
    expect(formatPaise(125075)).toBe('₹1,250.75')
    expect(formatPaise(12345600)).toBe('₹1,23,456')
    expect(formatPaise(null)).toBe('—')
    expect(paiseToInput(30050)).toBe('300.50')
  })
})

describe('csv formula injection', () => {
  it('prefixes dangerous text cells', () => {
    for (const evil of ['=SUM(A1)', '+1', '-1+2', '@x', '\tcmd', '\rx']) expect(escapeCell(evil).startsWith("'") || escapeCell(evil).startsWith('"\'')).toBe(true)
  })
  it('leaves real numbers and normal text alone', () => {
    expect(escapeCell(-5)).toBe('-5')
    expect(escapeCell('hello')).toBe('hello')
    expect(escapeCell(null)).toBe('')
  })
  it('quotes commas, quotes and newlines', () => {
    expect(escapeCell('a,b')).toBe('"a,b"')
    expect(escapeCell('say "hi"')).toBe('"say ""hi"""')
    expect(toCsv([['a', 1], ['=x', null]])).toBe("a,1\r\n'=x,\r\n")
  })
})

const reels = [
  { id: '1', creator_id: 'a', posted_at: '2026-12-01T10:00:00Z', latest_views: 100 },
  { id: '2', creator_id: 'a', posted_at: '2026-12-10T10:00:00Z', latest_views: null },
  { id: '3', creator_id: 'b', posted_at: '2026-12-05T10:00:00Z', latest_views: 250 },
  { id: '4', creator_id: 'c', posted_at: '2026-12-05T10:00:00Z', latest_views: 999 },
]

describe('suggestReels', () => {
  it('limits to campaign creators, date range (IST), and undecided reels', () => {
    const s = suggestReels(reels, { creatorIds: new Set(['a', 'b']), startDate: '2026-12-02', endDate: '2026-12-31', decided: new Set() })
    expect(s.map((r) => r.id)).toEqual(['2', '3'])
    const s2 = suggestReels(reels, { creatorIds: new Set(['a', 'b']), startDate: null, endDate: null, decided: new Set(['1', '3']) })
    expect(s2.map((r) => r.id)).toEqual(['2'])
  })
  it('end date includes the whole IST day', () => {
    const r = [{ id: 'x', creator_id: 'a', posted_at: '2026-12-05T18:00:00Z', latest_views: 1 }] // 23:30 IST on 5 Dec
    expect(suggestReels(r, { creatorIds: new Set(['a']), startDate: null, endDate: '2026-12-05', decided: new Set() })).toHaveLength(1)
    expect(suggestReels(r, { creatorIds: new Set(['a']), startDate: null, endDate: '2026-12-04', decided: new Set() })).toHaveLength(0)
  })
})

describe('totals', () => {
  it('sums known views and gives null (not 0) when nothing is known', () => {
    expect(sumViews(reels.slice(0, 3))).toBe(350)
    expect(sumViews([{ latest_views: null }])).toBeNull()
    expect(sumViews([])).toBeNull()
  })
  it('leaderboard ranks by views and averages known views only', () => {
    const lb = leaderboard(reels.slice(0, 3))
    expect(lb.map((r) => r.creator_id)).toEqual(['b', 'a'])
    expect(lb[1]).toEqual({ creator_id: 'a', posts: 2, views: 100, avgViews: 100 })
  })
  it('progress clamps and handles missing targets', () => {
    expect(progressPct(50, 200)).toBe(25)
    expect(progressPct(500, 200)).toBe(100)
    expect(progressPct(null, 200)).toBeNull()
    expect(progressPct(5, null)).toBeNull()
    expect(progressPct(5, 0)).toBeNull()
  })
})
