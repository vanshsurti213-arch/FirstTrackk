import { describe, expect, it } from 'vitest'
import { classifyError, fetchBusinessDiscovery, normaliseReel, parseUsage, redact, shouldSlowDown } from './meta'

const TOKEN = 'EAAB-secret-token-123'
const headers = (h: Record<string, string> = {}) => new Headers(h)
const json = (status: number, body: unknown, h: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: headers(h) })
const noSleep = async () => {}

describe('classifyError (hard rule: rate limit and token errors are never Unreadable)', () => {
  it('429 is rate_limited', () => expect(classifyError(429, null).kind).toBe('rate_limited'))
  it('code 4/17/613 are rate_limited', () => {
    for (const code of [4, 17, 613]) expect(classifyError(400, { error: { code } }).kind).toBe('rate_limited')
  })
  it('code 190 is token_error', () => expect(classifyError(400, { error: { code: 190 } }).kind).toBe('token_error'))
  it('code 110 is unreadable', () => expect(classifyError(400, { error: { code: 110 } }).kind).toBe('unreadable'))
  it('unknown errors are never unreadable', () => {
    expect(classifyError(400, { error: { code: 1, message: 'boom' } }).kind).toBe('unknown')
    expect(classifyError(400, { error: { code: 100, message: 'Unsupported field' } }).kind).toBe('unknown')
  })
})

describe('usage headers', () => {
  it('takes the highest percentage and flags >= 80', () => {
    const u = parseUsage(headers({ 'x-app-usage': '{"call_count":12,"total_cputime":85,"total_time":3}' }))
    expect(u.maxPercent).toBe(85)
    expect(shouldSlowDown(u)).toBe(true)
    expect(shouldSlowDown({ maxPercent: 40, raw: {} })).toBe(false)
    expect(shouldSlowDown({ maxPercent: null, raw: {} })).toBe(false)
  })
})

describe('normaliseReel', () => {
  it('maps missing values to null, never 0', () => {
    const r = normaliseReel({ id: '1', like_count: undefined, view_count: 0 })
    expect(r?.likeCount).toBeNull()
    expect(r?.commentsCount).toBeNull()
    expect(r?.viewCount).toBe(0) // a real zero from the API stays 0
  })
})

describe('fetchBusinessDiscovery', () => {
  it('parses a success response', async () => {
    const res = await fetchBusinessDiscovery('@abc', {
      token: TOKEN, sleep: noSleep,
      fetchImpl: async () => json(200, { business_discovery: { username: 'abc', followers_count: 10, media_count: 2, media: { data: [{ id: '9', view_count: 500, media_product_type: 'REELS' }] } } }, { 'x-app-usage': '{"call_count":5}' }),
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.reels[0].viewCount).toBe(500)
      expect(res.reels[0].likeCount).toBeNull()
      expect(res.usage.maxPercent).toBe(5)
    }
  })
  it('does not call Meta for a malformed handle', async () => {
    let called = false
    const res = await fetchBusinessDiscovery('bad handle!', { token: TOKEN, fetchImpl: async () => { called = true; return json(200, {}) } })
    expect(res.ok).toBe(false)
    expect(called).toBe(false)
  })
  it('a 429 returns rate_limited and is not retried', async () => {
    let calls = 0
    const res = await fetchBusinessDiscovery('abc', { token: TOKEN, sleep: noSleep, fetchImpl: async () => { calls++; return json(429, { error: { code: 4, message: 'limit' } }) } })
    expect(res.ok).toBe(false)
    if (!res.ok) { expect(res.kind).toBe('rate_limited'); expect(res.retryAfterSec).toBeGreaterThan(0) }
    expect(calls).toBe(1)
  })
  it('retries 5xx then gives up as transient, not unreadable', async () => {
    let calls = 0
    const res = await fetchBusinessDiscovery('abc', { token: TOKEN, sleep: noSleep, maxRetries: 2, fetchImpl: async () => { calls++; return json(503, {}) } })
    expect(calls).toBe(3)
    if (!res.ok) expect(res.kind).toBe('transient')
  })
  it('never leaks the token into error text', async () => {
    const res = await fetchBusinessDiscovery('abc', { token: TOKEN, sleep: noSleep, maxRetries: 0, fetchImpl: async () => { throw new Error(`failed with ${TOKEN}`) } })
    expect(JSON.stringify(res)).not.toContain(TOKEN)
  })
  it('redact strips query tokens and bearer tokens', () => {
    expect(redact('GET /x?access_token=abc&y=1', undefined)).not.toContain('abc')
    expect(redact('Bearer abc.def', undefined)).toBe('Bearer [redacted]')
  })
})

describe('pagination', () => {
  const page = (ids: string[], next?: string, h: Record<string, string> = {}) =>
    json(200, { business_discovery: { username: 'abc', followers_count: 1, media_count: 3, media: { data: ids.map((id, i) => ({ id, timestamp: `2026-12-0${i + 1}T00:00:00+0000`, view_count: 1 })), paging: next ? { cursors: { after: next } } : { cursors: {} } } } }, h)

  it('follows the cursor and reports complete', async () => {
    const urls: string[] = []
    const res = await fetchBusinessDiscovery('abc', { token: TOKEN, sleep: noSleep, fetchImpl: async (u) => { urls.push(decodeURIComponent(String(u))); return urls.length === 1 ? page(['1', '2'], 'CUR1') : page(['3']) } })
    expect(res.ok).toBe(true)
    if (res.ok) { expect(res.reels.map((r) => r.igMediaId)).toEqual(['1', '2', '3']); expect(res.pages).toBe(2); expect(res.complete).toBe(true) }
    expect(urls[1]).toContain('.after(CUR1)')
  })
  it('stops at maxPages and reports an incomplete window with the oldest post', async () => {
    const res = await fetchBusinessDiscovery('abc', { token: TOKEN, sleep: noSleep, maxPages: 1, fetchImpl: async () => page(['1', '2'], 'CUR1') })
    if (res.ok) { expect(res.complete).toBe(false); expect(res.pages).toBe(1); expect(res.oldestPostedAt).toBe('2026-12-01T00:00:00+0000') }
  })
  it('keeps page 1 when page 2 is rate limited, and says so', async () => {
    let n = 0
    const res = await fetchBusinessDiscovery('abc', { token: TOKEN, sleep: noSleep, fetchImpl: async () => (++n === 1 ? page(['1'], 'CUR1') : json(429, { error: { code: 4 } })) })
    expect(res.ok).toBe(true)
    if (res.ok) { expect(res.complete).toBe(false); expect(res.partialError?.kind).toBe('rate_limited'); expect(res.reels).toHaveLength(1) }
  })
  it('stops paging near the quota', async () => {
    let n = 0
    const res = await fetchBusinessDiscovery('abc', { token: TOKEN, sleep: noSleep, fetchImpl: async () => { n++; return page(['1'], 'CUR1', { 'x-app-usage': '{"call_count":90}' }) } })
    expect(n).toBe(1)
    if (res.ok) expect(res.complete).toBe(false)
  })
})
